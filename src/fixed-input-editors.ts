import {parseFixedNumberInput} from '@kubohiroya/turbowarp-extension-data-editor/schema';
import type {FixedInputBinding, FixedInputEditorOptions, JsonValue, LiteralValue} from '@kubohiroya/turbowarp-extension-data-editor';
import {FAILURE_MODES, failureModeText, type FailureMode} from './failure-mode.js';
import {fixedInputBundle} from './fixed-input-schema.js';
const extensionId = "kubohiroyayamljson";
const repository = "turbowarp-yaml-json";
interface Field {opcode: string; argument: string; control: 'number' | 'enum'; choices: readonly string[];
  normalization: string; shape: string; maxBytes: boolean}
const fields: readonly Field[] = [
  {
    "opcode": "number",
    "argument": "VALUE",
    "control": "number",
    "choices": [],
    "normalization": "identity",
    "shape": "math_number.NUM",
    "maxBytes": false
  },
  {
    "opcode": "number",
    "argument": "ON_ERROR",
    "control": "enum",
    "choices": FAILURE_MODES,
    "normalization": "identity",
    "shape": "direct-field-dropdown",
    "maxBytes": false
  },
  {
    "opcode": "parseText",
    "argument": "FORMAT",
    "control": "enum",
    "choices": [
      "auto",
      "YAML",
      "JSON"
    ],
    "normalization": "parse-format",
    "shape": "direct-field-dropdown",
    "maxBytes": false
  }
];
function literalString(value: JsonValue | LiteralValue): string {
  if (typeof value !== 'string') throw new TypeError('Expected a string literal.');
  return value;
}
/** Legacy nonempty finite aliases are projections; opening never creates a write. */
export function existingFixedNumber(value: JsonValue | LiteralValue): number {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      (typeof value === 'string' && value.trim() === '')) throw new TypeError('Unavailable numeric projection.');
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError('Unavailable numeric projection.');
  return number;
}
function normalizeChoice(field: Field, raw: string): string {
  if (field.normalization === 'lowercase') return raw.toLowerCase();
  if (field.normalization === 'method') return raw.trim().toUpperCase();
  if (field.normalization === 'trim') return raw.trim();
  if (field.normalization === 'parse-format') {
    const lower = raw.trim().toLowerCase();
    return lower === 'json' ? 'JSON' : lower === 'yaml' ? 'YAML' : lower === 'auto' ? 'auto' : raw;
  }
  return raw;
}
type Translate = (text: string) => string;
/** Labels follow the editor's language; the saved values do not. */
function failureControl(translate: Translate): NonNullable<FixedInputBinding['control']> {
  return {kind: 'enum', label: translate('When it fails'),
    choices: FAILURE_MODES.map((value: FailureMode) => ({value, label: translate(failureModeText[value])}))};
}
function binding(field: Field, translate: Translate): FixedInputBinding {
  return {argument: field.argument, schemaBundle: fixedInputBundle(field.opcode, field.argument),
    control: field.argument === 'ON_ERROR' ? failureControl(translate) : {kind: field.control, ...(field.control === 'enum' ? {choices: field.choices.map(value => ({value}))} : {})},
    read(value) {return field.control === 'number' ? existingFixedNumber(value) : normalizeChoice(field, literalString(value));},
    encode(value) {
      if (field.control === 'number') {
        const parsed = parseFixedNumberInput(value);
        if (parsed.kind !== 'valid') throw new TypeError('Invalid new numeric input.');
        return parsed.token;
      }
      const raw = literalString(value), normalized = normalizeChoice(field, raw);
      if (!field.choices.includes(normalized)) throw new TypeError('Unsupported fixed choice.');
      return field.shape === 'menu-shadow' || field.shape === 'direct-field-dropdown' ? normalized : raw;
    },
    validateCandidate(value) {
      try {
        if (field.control === 'number') {
          const number = existingFixedNumber(value);
          if (field.maxBytes && (!Number.isSafeInteger(Math.trunc(number)) || Math.trunc(number) < 1)) return [{message: 'Invalid named body size.'}];
          return [];
        }
        return field.choices.includes(normalizeChoice(field, literalString(value))) ? [] : [{message: 'Unsupported fixed choice.'}];
      } catch {return [{message: 'Invalid fixed input.'}];}
    }
  };
}
export const createFixedInputEditors = (translate: Translate = text => text): readonly FixedInputEditorOptions[] => [...new Set(fields.map(f => f.opcode))].map(opcode => ({
  apiVersion: 1, extensionId, editorId: `${opcode}-fixed-inputs`, opcodes: [`${extensionId}_${opcode}`],
  contractId: `${repository}/${opcode}`, contractRevision: opcode === 'number' ? 'fixed-inputs-v2' : 'fixed-inputs-v1',
  bindings: fields.filter(field => field.opcode === opcode).map(field => binding(field, translate)),
  validationContext: () => ({consumerId: repository, nowMs: 0, settings: null})
}));
export const fixedInputEditors = createFixedInputEditors();

interface OptionalFixedHost {
  gui?: {blockEditors?: {apiVersion?: number; registerFixedInputEditor?: (definition: FixedInputEditorOptions) => () => void}};
  vm?: {runtime?: {on?: (event: string, listener: () => void) => void; off?: (event: string, listener: () => void) => void}};
}
/**
 * Registration follows the advertised opcode membership and the optional host capability.
 * Loading a project disposes the runtime, which releases the registrations, but the extension
 * stays loaded for the next project: they are registered again once that project has loaded.
 * Only the owner's dispose is final.
 */
export function fixedInputRegistration(scratch: unknown, translate?: Translate) {
  const host = (scratch ?? {}) as OptionalFixedHost;
  let active: unknown;
  let membership = '';
  const removers: (() => void)[] = [];
  let stopped = false;
  let released = false;
  let requested: readonly string[] = [];
  const clear = () => {
    host.vm?.runtime?.off?.('RUNTIME_DISPOSED', release);
    host.vm?.runtime?.off?.('PROJECT_LOADED', restore);
    for (const remove of removers.splice(0).reverse()) remove();
    active = undefined;
    membership = '';
  };
  const register = (visibleOpcodes: readonly string[]) => {
    const api = host.gui?.blockEditors;
    const definitions = createFixedInputEditors(translate).filter(definition => definition.opcodes.every(opcode => visibleOpcodes.includes(opcode)));
    const key = definitions.map(definition => definition.editorId).join(',');
    if (api === active && membership === key) return;
    clear();
    if (api?.apiVersion !== 1 || typeof api.registerFixedInputEditor !== 'function' || !definitions.length) return;
    try {
      for (const definition of definitions) {
        const remove = api.registerFixedInputEditor.call(api, definition);
        if (typeof remove !== 'function') throw new TypeError('Invalid fixed input cleanup.');
        removers.push(remove);
      }
      active = api;
      membership = key;
      host.vm?.runtime?.on?.('RUNTIME_DISPOSED', release);
    } catch (error) {clear(); throw error;}
  };
  /** The runtime of this project is gone; wait for the next project before registering again. */
  const release = () => {
    clear();
    released = true;
    host.vm?.runtime?.on?.('PROJECT_LOADED', restore);
  };
  const restore = () => {
    if (stopped || !released) return;
    released = false;
    // A refusal here must not break the VM's event dispatch; the next getInfo() retries.
    try {register(requested);} catch {/* retried by the next ensure() */}
  };
  const shutdown = () => {stopped = true; released = false; clear();};
  return {
    ensure(visibleOpcodes: readonly string[]) {
      requested = visibleOpcodes;
      if (stopped || released) return;
      register(visibleOpcodes);
    },
    dispose: shutdown
  };
}
