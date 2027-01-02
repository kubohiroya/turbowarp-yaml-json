import {readFileSync} from 'node:fs';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import definitions from '../src/block-definitions.json' with {type: 'json'};
import {YamlJsonExtension} from '../src/extension.js';
import {japaneseLabels} from '../src/japanese-labels.js';
import type {ScratchApi} from '../src/runtime-api.js';

const host = (unsandboxed: boolean, language = 'en') =>
  ({
    extensions: {unsandboxed},
    BlockType: {REPORTER: 'reporter', BOOLEAN: 'boolean', COMMAND: 'command', LOOP: 'loop'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'boolean'},
    Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
    translate: Object.assign((text: string) => text, {language})
  }) as unknown as ScratchApi;

type Step = (thread: object) => void;
let extension: YamlJsonExtension;
beforeEach(() => {extension = new YamlJsonExtension(host(true));});

const utility = (thread: object) => ({target: {}, thread, stackFrame: {} as Record<string, unknown>, startBranch: vi.fn()});
/** Run a C-shaped block as the VM does: once before the blocks inside, and once after them. */
const surround = (run: (util: ReturnType<typeof utility>) => void, steps: Step[]): Step => (thread) => {
  const util = utility(thread);
  run(util);
  expect(util.startBranch.mock.calls).toEqual([[1, 'immediate']]);
  steps.forEach((step) => step(thread));
  run(util);
  expect(util.startBranch).toHaveBeenCalledTimes(1);
};
const build = (KIND: string, NAME: string, ...steps: Step[]) => surround((util) => extension.buildData({KIND, NAME}, util), steps);
const entry = (KEY: string, KIND: string, ...steps: Step[]) => surround((util) => extension.nestEntry({KEY, KIND}, util), steps);
const item = (KIND: string, ...steps: Step[]) => surround((util) => extension.nestItem({KIND}, util), steps);
const set = (KEY: string, VALUE: unknown): Step => (thread) => extension.setEntry({KEY, VALUE}, utility(thread));
const add = (VALUE: unknown): Step => (thread) => extension.addItem({VALUE}, utility(thread));
const data = (NAME: string, thread: object = {}) => extension.builtData({NAME}, utility(thread));
const json = (NAME: string, thread?: object): unknown => JSON.parse(extension.renderJson({FRAGMENT: data(NAME, thread)}));

describe('C-shaped blocks', () => {
  it('nests maps and sequences in the order in which the blocks run', () => {
    build('map', 'a',
      set('name', '久保 "x"'), set('count', extension.number({VALUE: '21'})),
      entry('tags', 'sequence', add('007'), item('map', set('ok', extension.boolean({VALUE: true}))), item('sequence')),
      entry('none', 'map'), set('last', extension.nullValue())
    )({});
    expect(extension.renderJson({FRAGMENT: data('a')})).toBe(`${JSON.stringify(
      {name: '久保 "x"', count: 21, tags: ['007', {ok: true}, []], none: {}, last: null}, null, 2)}\n`);
    expect(extension.renderYaml({FRAGMENT: data('a')})).toContain('tags:\n  - "007"\n  -\n    ok: true');
  });

  it('keeps one item or one key in its sequence or map', () => {
    build('sequence', 'a', item('sequence', add('x')))({});
    build('map', 'b', set('k', 'v'))({});
    expect([json('a'), json('b')]).toEqual([[['x']], {k: 'v'}]);
  });

  it('accepts what the reporter blocks and other builds return', () => {
    const thread = {};
    build('map', 'inner', set('x', '1'))(thread);
    build('sequence', 'a', add(data('inner', thread)), add(extension.concat({LEFT: 'p', RIGHT: 'q'})), add(''))(thread);
    expect(json('a')).toEqual([{x: '1'}, 'p', 'q', '']);
  });

  it('lets the last value of a key win, as the reporter blocks do', () => {
    build('map', 'a', set('k', '1'), set('k', '2'))({});
    expect(json('a')).toEqual({k: '2'});
  });

  it('starts again each time a block in a loop runs, and copes with many items', () => {
    const thread = {};
    const many = build('sequence', 'a', ...Array.from({length: 20_000}, (_, index) => add(String(index))));
    many(thread);
    many(thread);
    expect(json('a')).toHaveLength(20_000);
  });

  it('keeps scripts that build the same name apart', () => {
    const [one, two] = [{}, {}];
    const other = build('map', 'a', set('from', 'two'));
    build('map', 'a', set('from', 'one'), () => other(two))(one);
    other(two);
    expect([json('a', one), json('a', two), json('a')]).toEqual([{from: 'one'}, {from: 'two'}, {from: 'two'}]);
  });

  it('closes blocks left open by a custom block that stopped early', () => {
    build('map', 'a', entry('k', 'sequence', (thread) => extension.nestItem({KIND: 'map'}, utility(thread))), set('after', 'x'))({});
    expect(json('a')).toEqual({k: [{}], after: 'x'});
  });

  it('fails as a whole when a value failed, and recovers when built again', () => {
    const thread = {};
    const broken = extension.number({VALUE: 'abc'});
    build('map', 'a', set('ok', 'x'), entry('list', 'sequence', add(broken)), set('later', 'y'))(thread);
    expect(extension.renderJson({FRAGMENT: data('a')})).toBe('');
    expect(extension.lastError()).toContain('INVALID_NUMBER');
    build('map', 'a', set('ok', 'x'))(thread);
    expect(json('a')).toEqual({ok: 'x'});
  });

  it('reports data that was not built', () => {
    expect(extension.renderYaml({FRAGMENT: data('none')})).toBe('');
    expect(extension.lastError()).toBe('DATA_NOT_BUILT: No data named "none" has been built.');
  });

  it.each<[string, Step, string]>([
    ['outside a build block', set('k', 'v'), 'inside a block that builds data'],
    ['a key in a sequence', build('sequence', 'a', set('k', 'v')), 'directly inside a map'],
    ['an item in a map', build('map', 'a', add('v')), 'directly inside a sequence'],
    ['a build in a build', build('map', 'a', build('map', 'b')), 'inside other data'],
    ['another kind', build('text', 'a'), 'not text']
  ])('rejects %s', (_name, step, message) => {
    expect(() => step({})).toThrow(message);
  });
});

describe('block list', () => {
  type Info = {blocks: {opcode: string; branchIconURI?: null}[]; menus: Record<string, {items: unknown[]}>};
  const info = (unsandboxed: boolean, language?: string) => new YamlJsonExtension(host(unsandboxed, language)).getInfo() as Info;
  const opcodes = ({blocks}: Info) => blocks.map(({opcode}) => opcode);

  it('offers the C-shaped blocks first, and only outside the sandbox', () => {
    expect([...opcodes(info(true))].sort()).toEqual(definitions.blocks.map(({opcode}) => opcode).sort());
    expect(opcodes(info(true)).slice(0, 6)).toEqual(definitions.blocks.slice(0, 6).map(({opcode}) => opcode));
    expect(opcodes(info(false))).toEqual(opcodes(info(true)).slice(6));
    expect(info(false).menus).not.toHaveProperty('dataKind');
  });

  it('has a Japanese label for every block, listed in the README', () => {
    const readme = readFileSync(new URL('../README.ja.md', import.meta.url), 'utf8');
    for (const {opcode, text} of definitions.blocks) {
      const label = japaneseLabels[opcode] ?? '';
      const inputs = (value: string) => [...value.matchAll(/\[(\w+)\]/gu)].map(([, name]) => name).sort();
      expect(inputs(label)).toEqual(inputs(text));
      expect(readme).toContain(`| \`${text}\` | \`${label}\` |`);
    }
  });

  it('shows no loop arrow, and Japanese kinds with the saved values', () => {
    expect(info(true).blocks.filter((block) => block.branchIconURI === null).map(({opcode}) => opcode)).toEqual(['buildData', 'nestEntry', 'nestItem']);
    expect(info(true, 'ja').menus.dataKind!.items).toEqual([{text: 'マップ', value: 'map'}, {text: '配列', value: 'sequence'}]);
  });
});
