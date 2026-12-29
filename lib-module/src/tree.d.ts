import { type DataFragment } from './yaml-json.js';
export type DataKind = 'map' | 'sequence';
/** Builds data from the order in which C-shaped blocks open and close, one tree for each script. */
export declare class DataTree {
    private readonly open;
    private failure;
    get depth(): number;
    openRoot(kind: DataKind): void;
    openEntry(key: string, kind: DataKind): void;
    openItem(kind: DataKind): void;
    setEntry(key: string, value: DataFragment): void;
    addItem(value: DataFragment): void;
    /** Data made of an input that failed must not look complete. The first failure is the cause. */
    fail(error: string, kind: DataKind): void;
    /** Close everything opened after `depth`. */
    closeTo(depth: number): void;
    /** Close the root, and return the data or what made it fail. */
    closeRoot(): DataFragment | string;
    private require;
}
