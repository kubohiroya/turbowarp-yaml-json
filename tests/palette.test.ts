import {describe, expect, it, vi} from 'vitest';
import definitions from '../src/block-definitions.json' with {type: 'json'};
import {YamlJsonExtension} from '../src/extension.js';
import {PALETTE} from '../src/palette.js';
import type {ScratchApi} from '../src/runtime-api.js';

interface Shown {
  opcode?: string;
  blockType: string;
  text: string;
  hideFromPalette?: boolean;
}
const all = definitions.blocks.map(({opcode}) => opcode).sort();
const refreshBlocks = vi.fn(() => Promise.resolve());
const host = (language: string, unsandboxed = true) =>
  ({
    extensions: {unsandboxed, register: vi.fn()},
    BlockType: {
      COMMAND: 'command',
      REPORTER: 'reporter',
      BOOLEAN: 'Boolean',
      HAT: 'hat',
      LOOP: 'loop',
      LABEL: 'label',
      BUTTON: 'button'
    },
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
    Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
    translate: Object.assign((text: string) => text, {language}),
    ...(unsandboxed ? {vm: {extensionManager: {refreshBlocks}}} : {})
  }) as unknown as ScratchApi;
const read = (extension: YamlJsonExtension) => extension.getInfo().blocks as Shown[];
const shown = (blocks: Shown[]) =>
  blocks.flatMap(({opcode, hideFromPalette}) => (opcode && !hideFromPalette ? [opcode] : []));
const declared = (blocks: Shown[]) => blocks.flatMap(({opcode}) => (opcode ? [opcode] : [])).sort();
const ofType = (blocks: Shown[], type: string) =>
  blocks.filter(({blockType}) => blockType === type).map(({text}) => text);

describe('palette', () => {
  it('puts every block in exactly one section', () => {
    expect(PALETTE.flatMap(({opcodes}) => opcodes).sort()).toEqual(all);
  });

  it('shows the common blocks first and still declares the others for saved projects', () => {
    const blocks = read(new YamlJsonExtension(host('ja')));
    expect(shown(blocks)).toHaveLength(16);
    expect(declared(blocks)).toEqual(all);
    expect(ofType(blocks, 'label')).toEqual([
      'データを作る',
      '値の種類',
      '書き出す',
      '読み込む',
      'うまくいかないとき'
    ]);
  });

  it('shows all of them after the button is pressed, and hides them again', () => {
    const extension = new YamlJsonExtension(host('en'));
    extension.toggleMoreBlocks();
    expect(refreshBlocks).toHaveBeenCalledWith('kubohiroyayamljson');
    expect(shown(read(extension)).sort()).toEqual(all);
    expect(ofType(read(extension), 'label')).toHaveLength(PALETTE.length);
    extension.toggleMoreBlocks();
    expect(shown(read(extension))).toHaveLength(16);
  });

  it('shows everything it has in a sandbox, where the button could not work', () => {
    const blocks = read(new YamlJsonExtension(host('ja', false)));
    expect(ofType(blocks, 'button')).toEqual([]);
    // The six blocks that build a tree need the running script.
    expect(shown(blocks)).toHaveLength(all.length - 6);
    expect(ofType(blocks, 'label')).not.toContain('データを作る');
  });
});
