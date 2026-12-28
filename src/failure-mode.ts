import {extensionConfig} from './config.js';

/** The argument that chooses what a failing `number` does. Projects save the name and the values. */
export const FAILURE_ARGUMENT = 'ON_ERROR';
export const FAILURE_MENU = 'failureMode';
export const FAILURE_MODES = ['continue', 'stop'] as const;
export type FailureMode = (typeof FAILURE_MODES)[number];

export const failureModeText: Readonly<Record<FailureMode, string>> = {
  continue: 'if it fails, continue',
  stop: 'if it fails, stop this script'
};
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
export const failureJapanese: Readonly<Record<string, string>> = {
  [failureModeText.continue]: '失敗しても続行する',
  [failureModeText.stop]: '失敗したら止める',
  'When it fails': '失敗したとき',
  'YAML/JSON: a block failed': 'YAML/JSON：ブロックが失敗しました',
  Close: '閉じる'
};

export interface Failure {
  readonly code: 'INVALID_NUMBER';
  /** The code, the reason and the received value. */
  readonly text: string;
}

/**
 * Accepts finite numbers and the text of one. `Cast.toNumber` turns everything else into 0, which
 * would be saved or sent as if it had been the input.
 */
export function readNumber(value: unknown): number | Failure {
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  const text = String(value);
  const brief = text.length > 80 ? `${text.slice(0, 80)}…` : text;
  const received = typeof value === 'string' ? JSON.stringify(brief) : brief;
  return {
    code: 'INVALID_NUMBER',
    text: `INVALID_NUMBER: Expected a finite number but received ${received}.`
  };
}

interface StoredTarget {
  isOriginal?: boolean;
  blocks?: {_blocks?: Record<string, {opcode: string; fields?: Record<string, unknown>}>};
}

/**
 * Gives blocks saved before the setting existed the value the palette would, because an editor form
 * opens only when the block and the VM hold the same fields. Each sprite is checked once.
 */
export function addMissingFailureModes(
  targets: readonly object[],
  opcode: string,
  checked: WeakSet<object>
): void {
  for (const target of targets) {
    const {isOriginal, blocks} = target as StoredTarget;
    if (isOriginal === false || checked.has(target)) continue;
    checked.add(target);
    for (const block of Object.values(blocks?._blocks ?? {})) {
      if (block.opcode !== opcode || block.fields?.[FAILURE_ARGUMENT]) continue;
      block.fields = {
        ...block.fields,
        [FAILURE_ARGUMENT]: {name: FAILURE_ARGUMENT, value: 'continue'}
      };
    }
  }
}

interface BlocklyField {
  getValue(): string;
  setVisible(visible: boolean): void;
}
interface BlocklyBlock {
  getField(name: string): BlocklyField | null;
  render?: (...args: unknown[]) => unknown;
}
export interface BlocklyLike {
  Extensions?: {ALL_?: Record<string, unknown>; register?(name: string, init: (this: BlocklyBlock) => void): void};
}

export const HIDE_DEFAULT_EXTENSION = `${extensionConfig.id}_hide_default_failure_mode`;

/**
 * Keeps the setting off a block while it has its default, since the block's form edits it, and shows
 * it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
 */
export function registerHideDefault(blockly: BlocklyLike | undefined): boolean {
  const extensions = blockly?.Extensions;
  if (typeof extensions?.register !== 'function') return false;
  if (extensions.ALL_ && HIDE_DEFAULT_EXTENSION in extensions.ALL_) return true;
  extensions.register(HIDE_DEFAULT_EXTENSION, function (this: BlocklyBlock) {
    const update = () => {
      const field = this.getField(FAILURE_ARGUMENT);
      field?.setVisible(field.getValue() !== 'continue');
    };
    update();
    const render = this.render;
    if (typeof render !== 'function') return;
    // Every way of changing a field, including undo and loading, renders its block afterwards.
    this.render = (...args) => {
      update();
      return render.apply(this, args);
    };
  });
  return true;
}
