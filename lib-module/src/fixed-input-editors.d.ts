import type { FixedInputEditorOptions, JsonValue, LiteralValue } from '@kubohiroya/turbowarp-extension-data-editor';
/** Legacy nonempty finite aliases are projections; opening never creates a write. */
export declare function existingFixedNumber(value: JsonValue | LiteralValue): number;
type Translate = (text: string) => string;
export declare const createFixedInputEditors: (translate?: Translate) => readonly FixedInputEditorOptions[];
export declare const fixedInputEditors: readonly FixedInputEditorOptions<null>[];
export declare const fixedInputRegistration: (scratch: unknown, translate?: Translate) => import("@kubohiroya/turbowarp-extension-data-editor").FixedInputRegistration;
export {};
