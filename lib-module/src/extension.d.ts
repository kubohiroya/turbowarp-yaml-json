import type { BlockUtility, BranchUtility, ScratchApi, TurboWarpExtension } from './runtime-api.js';
export declare class YamlJsonExtension implements TurboWarpExtension {
    private readonly scratch;
    private readonly fixedInputs;
    private readonly palette;
    private buildError;
    private readonly trees;
    /** What each script built. Scripts that answer requests at the same time use the same names. */
    private readonly builtByThread;
    private readonly built;
    /** Set once the editor's Blockly is there; a player has none and shows no warnings. */
    private notice?;
    private hidesDefaultFailureMode;
    private disposed;
    private readonly failureModesChecked;
    constructor(scratch: ScratchApi);
    private lastParse;
    dispose(): void;
    getInfo(): Record<string, unknown>;
    /** The button under the blocks. */
    toggleMoreBlocks(): void;
    buildData(args: {
        KIND: unknown;
        NAME: unknown;
    }, util: BranchUtility): void;
    nestEntry(args: {
        KEY: unknown;
        KIND: unknown;
    }, util: BranchUtility): void;
    nestItem(args: {
        KIND: unknown;
    }, util: BranchUtility): void;
    setEntry(args: {
        KEY: unknown;
        VALUE: unknown;
    }, util: BlockUtility): void;
    addItem(args: {
        VALUE: unknown;
    }, util: BlockUtility): void;
    builtData(args: {
        NAME: unknown;
    }, util: BlockUtility): string;
    string(args: {
        VALUE: unknown;
    }, util?: BlockUtility): string;
    number(args: {
        VALUE: unknown;
        ON_ERROR?: unknown;
    }, util?: BlockUtility): string;
    boolean(args: {
        VALUE: unknown;
    }, util?: BlockUtility): string;
    nullValue(_args?: unknown, util?: BlockUtility): string;
    pair(args: {
        KEY: unknown;
        VALUE: unknown;
    }, util?: BlockUtility): string;
    map(args: {
        ENTRIES: unknown;
    }, util?: BlockUtility): string;
    sequence(args: {
        ITEMS: unknown;
    }, util?: BlockUtility): string;
    concat(args: {
        LEFT: unknown;
        RIGHT: unknown;
    }, util?: BlockUtility): string;
    renderYaml(args: {
        FRAGMENT: unknown;
    }, util?: BlockUtility): string;
    renderJson(args: {
        FRAGMENT: unknown;
    }, util?: BlockUtility): string;
    validateSchema(args: {
        SCHEMA: unknown;
        FRAGMENT: unknown;
    }, util?: BlockUtility): string;
    isValidSchema(args: {
        SCHEMA: unknown;
        FRAGMENT: unknown;
    }, util?: BlockUtility): boolean;
    parseText(args: {
        TEXT: unknown;
        FORMAT: unknown;
    }): string;
    lastParseSucceeded(): boolean;
    lastParseFormat(): string;
    lastParseDiagnostic(): string;
    lastParseLine(): number;
    lastParseColumn(): number;
    lastError(): string;
    /** Runs twice for each use of a C-shaped block: before the blocks inside, and after them. */
    private nest;
    private treeOf;
    private keep;
    private kind;
    /**
     * Runs a block unless an input already stands for an error, which then stays the reported cause.
     * A stage monitor reads its block all the time, so it neither reports nor clears errors.
     */
    private build;
    private reportFailure;
    private readonly clearFailures;
    private readonly addMissingFailureModes;
    private readonly onProjectLoaded;
    private failureText;
    /** Runs once the editor has its Blockly. Nothing here is needed to run a project. */
    private connectEditor;
    /** A sandboxed extension cannot refresh its palette, so it has no button and shows every block. */
    private paletteHost;
    private toScratchBlock;
}
