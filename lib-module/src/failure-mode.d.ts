/** The argument that chooses what a failing `number` does. Projects save the name and the values. */
export declare const FAILURE_ARGUMENT = "ON_ERROR";
export declare const FAILURE_MENU = "failureMode";
export declare const FAILURE_MODES: readonly ["continue", "stop"];
export type FailureMode = (typeof FAILURE_MODES)[number];
export declare const failureModeText: Readonly<Record<FailureMode, string>>;
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
export declare const failureJapanese: Readonly<Record<string, string>>;
export interface Failure {
    readonly code: 'INVALID_NUMBER';
    /** The code, the reason and the received value. */
    readonly text: string;
}
/**
 * Accepts finite numbers and the text of one. `Cast.toNumber` turns everything else into 0, which
 * would be saved or sent as if it had been the input.
 */
export declare function readNumber(value: unknown): number | Failure;
/**
 * Gives blocks saved before the setting existed the value the palette would, because an editor form
 * opens only when the block and the VM hold the same fields. Each sprite is checked once.
 */
export declare function addMissingFailureModes(targets: readonly object[], opcode: string, checked: WeakSet<object>): void;
interface BlocklyField {
    getValue(): string;
    setVisible(visible: boolean): void;
}
interface BlocklyBlock {
    getField(name: string): BlocklyField | null;
    render?: (...args: unknown[]) => unknown;
}
export interface BlocklyLike {
    Extensions?: {
        ALL_?: Record<string, unknown>;
        register?(name: string, init: (this: BlocklyBlock) => void): void;
    };
}
export declare const HIDE_DEFAULT_EXTENSION: string;
/**
 * Keeps the setting off a block while it has its default, since the block's form edits it, and shows
 * it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
 */
export declare function registerHideDefault(blockly: BlocklyLike | undefined): boolean;
export {};
