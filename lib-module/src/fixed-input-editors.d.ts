import type { FixedInputEditorOptions, JsonValue, LiteralValue } from '@kubohiroya/turbowarp-extension-data-editor';
/** Legacy nonempty finite aliases are projections; opening never creates a write. */
export declare function existingFixedNumber(value: JsonValue | LiteralValue): number;
type Translate = (text: string) => string;
export declare const createFixedInputEditors: (translate?: Translate) => readonly FixedInputEditorOptions[];
export declare const fixedInputEditors: readonly FixedInputEditorOptions<null>[];
/**
 * Registration follows the advertised opcode membership and the optional host capability.
 * Loading a project disposes the runtime, which releases the registrations, but the extension
 * stays loaded for the next project: they are registered again once that project has loaded.
 * Only the owner's dispose is final.
 */
export declare function fixedInputRegistration(scratch: unknown, translate?: Translate): {
    ensure(visibleOpcodes: readonly string[]): void;
    dispose: () => void;
};
export {};
