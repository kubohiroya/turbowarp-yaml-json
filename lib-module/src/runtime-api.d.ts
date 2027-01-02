export interface TurboWarpExtension {
    getInfo(): Record<string, unknown>;
}
export interface ScratchTranslate {
    /** The language the editor shows, when the host tells it. */
    readonly language?: string;
    (text: string): string;
    (message: {
        default: string;
        description?: string;
    }, placeholders?: Record<string, string | number>): string;
}
export interface ScratchApi {
    extensions: {
        unsandboxed: boolean;
        register(extension: TurboWarpExtension): void;
    };
    BlockType: Record<'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'HAT' | 'LOOP', string> & {
        readonly LABEL?: string;
        readonly BUTTON?: string;
    };
    ArgumentType: Record<'STRING' | 'NUMBER' | 'BOOLEAN', string>;
    Cast: {
        toString(value: unknown): string;
        toNumber(value: unknown): number;
        toBoolean(value: unknown): boolean;
    };
    translate: ScratchTranslate;
    /** Absent in a sandbox. */
    vm?: {
        runtime?: {
            on?(event: string, listener: () => void): void;
            off?(event: string, listener: () => void): void;
            targets?: readonly object[];
            sequencer?: {
                retireThread(thread: object): void;
            };
            /** Shows a value beside a block of the sprite being edited. */
            visualReport?(target: object, blockId: string, value: unknown): void;
        };
        extensionManager?: {
            refreshBlocks?(extensionId: string): Promise<unknown>;
        };
    };
    gui?: {
        getBlockly?(): Promise<unknown>;
        blockEditors?: {
            apiVersion?: number;
            registerFixedInputEditor?: unknown;
        };
    };
}
/** The part of the VM's block utility this extension reads. A sandbox passes none. */
export interface BlockUtility {
    target: object;
    thread: object;
}
/** The part a C-shaped block uses as well. */
export interface BranchUtility extends BlockUtility {
    /** What the block keeps between the runs of one use. */
    readonly stackFrame: Record<string, unknown>;
    /**
     * Run the blocks inside. `true` runs the block again afterwards, one frame later. Hosts that know
     * `'immediate'` run it again at once, and others treat it as `true`.
     */
    startBranch(branch: number, isLoop: boolean | 'immediate'): void;
}
export interface ExtensionModuleMetadata {
    readonly formatVersion: 1;
    readonly id: string;
    readonly unsandboxed: 'required' | 'optional' | 'not-needed';
}
