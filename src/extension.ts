import {createPalette, type PaletteHost} from '@kubohiroya/turbowarp-runtime-adapter/palette';
import {catchesErrors} from '@kubohiroya/turbowarp-runtime-adapter/ports';
import type {BlockUtility, BranchUtility, ScratchApi, TurboWarpExtension} from './runtime-api.js';
import {fixedInputRegistration} from './fixed-input-editors.js';
import {extensionConfig} from './config.js';
import {isJapanese, japaneseKinds, japaneseLabels} from './japanese-labels.js';
import {
  FAILURE_MENU,
  HIDE_DEFAULT_EXTENSION,
  addMissingFailureModes,
  failureJapanese,
  failureModeText,
  readNumber,
  registerHideDefault,
  type BlocklyLike,
  type FailureMode
} from './failure-mode.js';
import {PALETTE} from './palette.js';
import {DataTree, type DataKind} from './tree.js';
import {createFailureNotice, type FailureNotice} from './failure-notice.js';
import definitions from './block-definitions.json' with {type: 'json'};
import {
  booleanValue,
  concat,
  formatValidationResult,
  map,
  nullValue,
  numberValue,
  pair,
  parseData,
  renderJson,
  renderYaml,
  sequence,
  stringValue,
  validateWithJsonSchema,
  type DataFragment,
  type ParseDiagnostic,
  type ParseFormat,
  type ResolvedParseFormat
} from './yaml-json.js';

type BlockTypeName = 'REPORTER' | 'BOOLEAN' | 'COMMAND' | 'LOOP';
type ArgumentTypeName = 'STRING' | 'NUMBER' | 'BOOLEAN';

interface DefinitionArgument {
  type: ArgumentTypeName;
  defaultValue: string | number | boolean;
  menu?: string;
}

interface BlockDefinition {
  opcode: string;
  blockType: BlockTypeName;
  text: string;
  description: string;
  arguments: Record<string, DefinitionArgument>;
}

interface MenuDefinition {
  acceptReporters: boolean;
  items: string[];
}

interface LastParseState {
  success: boolean;
  format: ResolvedParseFormat | '';
  diagnostic: ParseDiagnostic | null;
}

const SERIALIZED_PREFIX = 'turbowarp-yaml-json:v1:';
/** Stands for data that could not be built. Blocks that receive it return it, never a value made of it. */
const ERROR_PREFIX = `${SERIALIZED_PREFIX}{"kind":"error",`;
const NUMBER_OPCODE = `${extensionConfig.id}_number`;
const blockDefinitions = definitions.blocks as readonly BlockDefinition[];
/** Blocks that build a tree follow the running script, which a sandboxed extension cannot see. */
const treeOpcodes: ReadonlySet<string> = new Set([
  'buildData',
  'nestEntry',
  'setEntry',
  'nestItem',
  'addItem',
  'builtData'
]);
const KIND_MENU = 'dataKind';
const menuDefinitions = definitions.menus as Record<string, MenuDefinition>;

export class YamlJsonExtension implements TurboWarpExtension {
  private readonly fixedInputs: ReturnType<typeof fixedInputRegistration>;
  private readonly palette = createPalette(extensionConfig.id, PALETTE);
  private buildError = '';
  private readonly trees = new WeakMap<object, DataTree>();
  /** What each script built. Scripts that answer requests at the same time use the same names. */
  private readonly builtByThread = new WeakMap<object, Map<string, string>>();
  private readonly built = new Map<string, string>();
  /** Set once the editor's Blockly is there; a player has none and shows no warnings. */
  private notice?: FailureNotice;
  private hidesDefaultFailureMode = false;
  private disposed = false;
  private readonly failureModesChecked = new WeakSet<object>();

  public constructor(private readonly scratch: ScratchApi) {
    this.fixedInputs = fixedInputRegistration(scratch, (text) => this.failureText(text));
    const runtime = scratch.vm?.runtime;
    runtime?.on?.('PROJECT_START', this.clearFailures);
    runtime?.on?.('PROJECT_LOADED', this.onProjectLoaded);
    runtime?.on?.('PROJECT_CHANGED', this.addMissingFailureModes);
    this.addMissingFailureModes();
    this.connectEditor();
  }

  private lastParse: LastParseState = {
    success: false,
    format: '',
    diagnostic: null
  };

  public dispose(): void {
    this.disposed = true;
    this.fixedInputs.dispose();
    const runtime = this.scratch.vm?.runtime;
    runtime?.off?.('PROJECT_START', this.clearFailures);
    runtime?.off?.('PROJECT_LOADED', this.onProjectLoaded);
    runtime?.off?.('PROJECT_CHANGED', this.addMissingFailureModes);
    this.clearFailures();
  }

  public getInfo(): Record<string, unknown> {
    const visible = blockDefinitions.filter(
      (block) => this.scratch.extensions?.unsandboxed || !treeOpcodes.has(block.opcode)
    );
    this.fixedInputs.ensure(visible.map((block) => `${extensionConfig.id}_${block.opcode}`));
    return {
      id: extensionConfig.id,
      name: this.scratch.translate(definitions.extensionName),
      docsURI: extensionConfig.docsURI,
      blockIconURI: extensionConfig.blockIconURI,
      blocks: this.palette.arrange(
        this.paletteHost(),
        visible.map((block) => this.toScratchBlock(block))
      ),
      menus: Object.fromEntries(
        Object.entries(menuDefinitions)
          .filter(([id]) => this.scratch.extensions?.unsandboxed || id !== KIND_MENU)
          .map(([id, menu]) => [
            id,
            {
              acceptReporters: menu.acceptReporters,
              items:
                id === FAILURE_MENU
                  ? menu.items.map((value) => ({
                      text: this.failureText(failureModeText[value as FailureMode]),
                      value
                    }))
                  : id === KIND_MENU && isJapanese(this.scratch.translate)
                    ? menu.items.map((value) => ({text: japaneseKinds[value] ?? value, value}))
                    : menu.items.map((item) => this.scratch.translate(item))
            }
          ])
      )
    };
  }

  /** The button under the blocks. */
  public toggleMoreBlocks(): void {
    this.palette.toggleMore(this.scratch.vm?.extensionManager);
  }

  public buildData(args: {KIND: unknown; NAME: unknown}, util: BranchUtility): void {
    this.nest(
      util,
      (tree) => tree.openRoot(this.kind(args.KIND)),
      (tree) => {
        const data = tree.closeRoot();
        this.keep(util, args.NAME, typeof data === 'string' ? data : encode(data));
      }
    );
  }

  public nestEntry(args: {KEY: unknown; KIND: unknown}, util: BranchUtility): void {
    this.nest(
      util,
      (tree) => tree.openEntry(this.scratch.Cast.toString(args.KEY), this.kind(args.KIND)),
      (tree, depth) => tree.closeTo(depth)
    );
  }

  public nestItem(args: {KIND: unknown}, util: BranchUtility): void {
    this.nest(
      util,
      (tree) => tree.openItem(this.kind(args.KIND)),
      (tree, depth) => tree.closeTo(depth)
    );
  }

  public setEntry(args: {KEY: unknown; VALUE: unknown}, util: BlockUtility): void {
    this.build(
      [args.KEY, args.VALUE],
      util,
      () =>
        this.treeOf(util).setEntry(
          this.scratch.Cast.toString(args.KEY),
          decodeOrString(this.scratch, args.VALUE)
        ),
      (error) => this.treeOf(util).fail(error, 'map')
    );
  }

  public addItem(args: {VALUE: unknown}, util: BlockUtility): void {
    this.build(
      [args.VALUE],
      util,
      () => this.treeOf(util).addItem(decodeOrString(this.scratch, args.VALUE)),
      (error) => this.treeOf(util).fail(error, 'sequence')
    );
  }

  public builtData(args: {NAME: unknown}, util: BlockUtility): string {
    const name = this.scratch.Cast.toString(args.NAME);
    return (
      this.builtByThread.get(util.thread)?.get(name) ??
      this.built.get(name) ??
      encodeError(`DATA_NOT_BUILT: No data named ${JSON.stringify(name)} has been built.`)
    );
  }

  public string(args: {VALUE: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.VALUE],
      util,
      () => encode(stringValue(this.scratch.Cast.toString(args.VALUE))),
      (error) => error
    );
  }

  public number(args: {VALUE: unknown; ON_ERROR?: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.VALUE],
      util,
      () => {
        const number = readNumber(args.VALUE);
        if (typeof number === 'number') return encode(numberValue(number));
        this.reportFailure(number.code, number.text, args.ON_ERROR === 'stop', util);
        return encodeError(number.text);
      },
      (error) => error
    );
  }

  public boolean(args: {VALUE: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.VALUE],
      util,
      () => encode(booleanValue(this.scratch.Cast.toBoolean(args.VALUE))),
      (error) => error
    );
  }

  public nullValue(_args?: unknown, util?: BlockUtility): string {
    return this.build(
      [],
      util,
      () => encode(nullValue()),
      (error) => error
    );
  }

  public pair(args: {KEY: unknown; VALUE: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.KEY, args.VALUE],
      util,
      () =>
        encode(
          pair(this.scratch.Cast.toString(args.KEY), decodeOrString(this.scratch, args.VALUE))
        ),
      (error) => error
    );
  }

  public map(args: {ENTRIES: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.ENTRIES],
      util,
      () => encode(map(decodeOrString(this.scratch, args.ENTRIES, true))),
      (error) => error
    );
  }

  public sequence(args: {ITEMS: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.ITEMS],
      util,
      () => encode(sequence(decodeOrString(this.scratch, args.ITEMS, true))),
      (error) => error
    );
  }

  public concat(args: {LEFT: unknown; RIGHT: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.LEFT, args.RIGHT],
      util,
      () =>
        encode(
          concat(
            decodeOrString(this.scratch, args.LEFT, true),
            decodeOrString(this.scratch, args.RIGHT, true)
          )
        ),
      (error) => error
    );
  }

  public renderYaml(args: {FRAGMENT: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.FRAGMENT],
      util,
      () => renderYaml(decodeOrString(this.scratch, args.FRAGMENT, true)),
      () => ''
    );
  }

  public renderJson(args: {FRAGMENT: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.FRAGMENT],
      util,
      () => renderJson(decodeOrString(this.scratch, args.FRAGMENT, true)),
      () => ''
    );
  }

  public validateSchema(args: {SCHEMA: unknown; FRAGMENT: unknown}, util?: BlockUtility): string {
    return this.build(
      [args.FRAGMENT],
      util,
      () =>
        formatValidationResult(
          validateWithJsonSchema(
            this.scratch.Cast.toString(args.SCHEMA),
            decodeOrString(this.scratch, args.FRAGMENT, true)
          )
        ),
      errorText
    );
  }

  public isValidSchema(args: {SCHEMA: unknown; FRAGMENT: unknown}, util?: BlockUtility): boolean {
    return this.build(
      [args.FRAGMENT],
      util,
      () =>
        validateWithJsonSchema(
          this.scratch.Cast.toString(args.SCHEMA),
          decodeOrString(this.scratch, args.FRAGMENT, true)
        ).valid,
      () => false
    );
  }

  public parseText(args: {TEXT: unknown; FORMAT: unknown}): string {
    const result = parseData(
      this.scratch.Cast.toString(args.TEXT),
      normalizeParseFormat(this.scratch.Cast.toString(args.FORMAT))
    );
    this.lastParse = {
      success: result.success,
      format: result.format,
      diagnostic: result.diagnostic
    };
    return result.success ? encode(result.fragment) : '';
  }

  public lastParseSucceeded(): boolean {
    return this.lastParse.success;
  }

  public lastParseFormat(): string {
    return this.lastParse.format;
  }

  public lastParseDiagnostic(): string {
    const diagnostic = this.lastParse.diagnostic;
    if (diagnostic === null) return '';
    const location =
      diagnostic.line > 0 ? ` at line ${diagnostic.line}, column ${diagnostic.column}` : '';
    return `[${diagnostic.code}]${location}: ${diagnostic.message}`;
  }

  public lastParseLine(): number {
    return this.lastParse.diagnostic?.line ?? 0;
  }

  public lastParseColumn(): number {
    return this.lastParse.diagnostic?.column ?? 0;
  }

  public lastError(): string {
    return this.buildError;
  }

  /** Runs twice for each use of a C-shaped block: before the blocks inside, and after them. */
  private nest(
    util: BranchUtility,
    open: (tree: DataTree) => void,
    close: (tree: DataTree, depth: number) => void
  ): void {
    const tree = this.treeOf(util);
    const depth = util.stackFrame.dataDepth;
    if (typeof depth === 'number') {
      delete util.stackFrame.dataDepth;
      close(tree, depth);
      return;
    }
    const before = tree.depth;
    open(tree);
    util.stackFrame.dataDepth = before;
    util.startBranch(1, 'immediate');
  }

  private treeOf(util: BlockUtility): DataTree {
    const tree = this.trees.get(util.thread) ?? new DataTree();
    this.trees.set(util.thread, tree);
    return tree;
  }

  private keep(util: BlockUtility, name: unknown, data: string): void {
    const key = this.scratch.Cast.toString(name);
    const own = this.builtByThread.get(util.thread) ?? new Map<string, string>();
    this.builtByThread.set(util.thread, own.set(key, data));
    this.built.set(key, data);
  }

  private kind(value: unknown): DataKind {
    const kind = this.scratch.Cast.toString(value);
    if (kind === 'map' || kind === 'sequence') return kind;
    throw new TypeError(`Data must be a map or a sequence, not ${kind}.`);
  }

  /**
   * Runs a block unless an input already stands for an error, which then stays the reported cause.
   * A stage monitor reads its block all the time, so it neither reports nor clears errors.
   */
  private build<T>(
    inputs: readonly unknown[],
    util: BlockUtility | undefined,
    run: () => T,
    failed: (error: string) => T
  ): T {
    const error = inputs.map((input) => this.scratch.Cast.toString(input)).find(isError);
    if (!isMonitor(util)) this.buildError = error === undefined ? '' : errorText(error);
    return error === undefined ? run() : failed(error);
  }

  private reportFailure(code: string, text: string, stop: boolean, util?: BlockUtility): void {
    if (isMonitor(util)) return;
    const runtime = this.scratch.vm?.runtime;
    // In the `try` of Named Functions a failure that would stop the script goes there instead.
    if (stop && catchesErrors(runtime, util?.thread)) throw Object.assign(new Error(text), {code});
    this.buildError = text;
    if (!util?.thread) return;
    // Read before stopping, which empties the thread's stack.
    const blockId = runningBlockId(util.thread);
    if (stop) runtime?.sequencer?.retireThread(util.thread);
    if (!this.notice) return;
    const sprite = (util.target as {getName?(): string}).getName?.();
    const isNew = this.notice.show(
      `${blockId ?? ''}/${code}`,
      sprite ? `${sprite}: ${text}` : text
    );
    if (!blockId || !(isNew || (util.thread as {stackClick?: boolean}).stackClick)) return;
    try {
      runtime?.visualReport?.(util.target, blockId, text);
    } catch {
      // The block may be gone from the workspace. A warning must not break the running script.
    }
  }

  private readonly clearFailures = (): void => {
    this.buildError = '';
    this.notice?.clear();
  };

  private readonly addMissingFailureModes = (): void => {
    addMissingFailureModes(
      this.scratch.vm?.runtime?.targets ?? [],
      NUMBER_OPCODE,
      this.failureModesChecked
    );
  };

  private readonly onProjectLoaded = (): void => {
    this.clearFailures();
    this.addMissingFailureModes();
  };

  private failureText(text: string): string {
    const {translate} = this.scratch;
    return (isJapanese(translate) ? failureJapanese[text] : undefined) ?? translate(text);
  }

  /** Runs once the editor has its Blockly. Nothing here is needed to run a project. */
  private connectEditor(): void {
    this.scratch.gui
      ?.getBlockly?.()
      .then((blockly) => {
        if (this.disposed) return;
        if (typeof document !== 'undefined') {
          this.notice = createFailureNotice(document, {
            title: this.failureText('YAML/JSON: a block failed'),
            close: this.failureText('Close')
          });
        }
        // Without the form, the setting on the block is the only place to choose it.
        const editors = this.scratch.gui?.blockEditors;
        if (editors?.apiVersion !== 1 || typeof editors.registerFixedInputEditor !== 'function')
          return;
        this.hidesDefaultFailureMode = registerHideDefault(blockly as BlocklyLike);
        if (!this.hidesDefaultFailureMode) return;
        // Rejected when the extension is not registered yet; getInfo() then runs after this anyway.
        this.scratch.vm?.extensionManager
          ?.refreshBlocks?.(extensionConfig.id)
          ?.catch(() => undefined);
      })
      .catch(() => undefined);
  }

  /** A sandboxed extension cannot refresh its palette, so it has no button and shows every block. */
  private paletteHost(): PaletteHost {
    const {BlockType, translate, extensions} = this.scratch;
    if (extensions?.unsandboxed) return {BlockType, translate};
    const {LABEL} = BlockType;
    return {BlockType: LABEL === undefined ? {} : {LABEL}, translate};
  }

  private toScratchBlock(block: BlockDefinition): Record<string, unknown> {
    return {
      opcode: block.opcode,
      ...(block.opcode === 'number' && this.hidesDefaultFailureMode
        ? {extensions: [HIDE_DEFAULT_EXTENSION]}
        : {}),
      blockType: this.scratch.BlockType[block.blockType],
      text:
        (isJapanese(this.scratch.translate) ? japaneseLabels[block.opcode] : undefined) ??
        this.scratch.translate(block.text),
      // These blocks run once, so they do not show the arrow of a loop.
      ...(block.blockType === 'LOOP' ? {branchIconURI: null} : {}),
      arguments: Object.fromEntries(
        Object.entries(block.arguments).map(([name, argument]) => [
          name,
          {
            type: this.scratch.ArgumentType[argument.type],
            defaultValue: argument.defaultValue,
            ...(argument.menu === undefined ? {} : {menu: argument.menu})
          }
        ])
      )
    };
  }
}

function encodeError(text: string): string {
  return `${ERROR_PREFIX}"text":${JSON.stringify(text)}}`;
}

const isError = (value: string): boolean => value.startsWith(ERROR_PREFIX);

function errorText(error: string): string {
  try {
    return String((JSON.parse(error.slice(SERIALIZED_PREFIX.length)) as {text: unknown}).text);
  } catch {
    // Text joined onto the value by the project.
    return 'INVALID_NUMBER: Expected a finite number.';
  }
}

const isMonitor = (util?: BlockUtility): boolean =>
  (util?.thread as {updateMonitor?: boolean} | undefined)?.updateMonitor === true;

/** In the interpreter peekStack() names the enclosing command, and frame.op the reporter being run. */
function runningBlockId(running: object): string | undefined {
  const thread = running as {
    isCompiled?: boolean;
    peekStack?(): string;
    peekStackFrame?(): {op?: {id?: string}} | null;
  };
  const activeId = thread.isCompiled ? undefined : thread.peekStackFrame?.()?.op?.id;
  return activeId || thread.peekStack?.();
}

function normalizeParseFormat(value: string): ParseFormat {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'json' || normalized === 'yaml') return normalized;
  return 'auto';
}

function encode(fragment: DataFragment): string {
  return `${SERIALIZED_PREFIX}${JSON.stringify(fragment)}`;
}

function decodeOrString(scratch: ScratchApi, value: unknown, blankAsEmpty = false): DataFragment {
  const raw = scratch.Cast.toString(value);
  if (blankAsEmpty && raw.length === 0) return {kind: 'empty'};
  if (!raw.startsWith(SERIALIZED_PREFIX)) return stringValue(raw);
  return parseFragment(raw.slice(SERIALIZED_PREFIX.length));
}

function parseFragment(json: string): DataFragment {
  const parsed = JSON.parse(json) as DataFragment;
  if (!isFragment(parsed)) throw new TypeError('Invalid serialized YAML/JSON fragment.');
  return parsed;
}

function isFragment(value: unknown): value is DataFragment {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === 'empty') return true;
  if (record.kind === 'scalar') return isScalarValue(record.value);
  if (record.kind === 'pair') {
    return typeof record.key === 'string' && isFragment(record.value);
  }
  if (record.kind === 'map') {
    return Array.isArray(record.entries) && record.entries.every(isPairFragment);
  }
  if (record.kind === 'sequence') {
    return Array.isArray(record.items) && record.items.every(isFragment);
  }
  if (record.kind === 'concat')
    return Array.isArray(record.children) && record.children.every(isFragment);
  return false;
}

function isPairFragment(value: unknown): value is DataFragment {
  return isFragment(value) && value.kind === 'pair';
}

function isScalarValue(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}
