/** One line per block and error, so a loop that keeps failing does not fill the screen. */
export interface FailureNotice {
    /** Returns whether the failure was new since the last clear. */
    show(key: string, text: string): boolean;
    clear(): void;
}
/**
 * A small notice over the editor. It holds plain text only, never takes the focus, and lets clicks
 * outside it through.
 */
export declare function createFailureNotice(document: Document, labels: {
    title: string;
    close: string;
}): FailureNotice;
