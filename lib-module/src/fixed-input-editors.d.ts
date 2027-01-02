import type { FixedInputEditorOptions } from '@kubohiroya/turbowarp-extension-data-editor';
type Translate = (text: string) => string;
/** Labels follow the editor's language; the saved values do not. */
export declare const createFixedInputEditors: (translate?: Translate) => readonly FixedInputEditorOptions[];
export declare const fixedInputEditors: readonly FixedInputEditorOptions<null>[];
export declare const fixedInputRegistration: (scratch: unknown, translate?: Translate) => import("@kubohiroya/turbowarp-extension-data-editor").FixedInputRegistration;
export {};
