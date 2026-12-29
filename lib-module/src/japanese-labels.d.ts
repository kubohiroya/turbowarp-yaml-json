/**
 * The Japanese labels, by opcode. They are chosen here rather than registered with
 * `Scratch.translate.setup`, which replaces every registered message: extensions bundled into one
 * share that function, and would erase each other's labels.
 */
export declare const japaneseLabels: Readonly<Record<string, string>>;
/** The kinds of data in the menu, by the value that projects save. */
export declare const japaneseKinds: Readonly<Record<string, string>>;
/** Whether the editor shows Japanese. Read on every call, because the language can change. */
export declare function isJapanese(translate: {
    readonly language?: string;
}): boolean;
