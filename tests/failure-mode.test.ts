import {expect, it, vi} from 'vitest';
import {YamlJsonExtension} from '../src/extension.js';
import type {ScratchApi} from '../src/runtime-api.js';

function setup({sandboxed = false, targets = [] as object[], blockly = undefined as unknown} = {}) {
  const listeners = new Map<string, () => void>();
  const retireThread = vi.fn();
  const visualReport = vi.fn();
  const scratch = {
    BlockType: {REPORTER: 'reporter', BOOLEAN: 'boolean'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'boolean'},
    Cast: {toString: String, toNumber: (value: unknown) => Number(value) || 0, toBoolean: Boolean},
    translate: (text: string) => text,
    ...(blockly ? {gui: {getBlockly: async () => blockly, blockEditors: {apiVersion: 1, registerFixedInputEditor: () => () => {}}}} : {}),
    ...(sandboxed ? {} : {vm: {runtime: {targets, sequencer: {retireThread}, visualReport,
      on: (event: string, listener: () => void) => {listeners.set(event, listener);}, off() {}}}})
  };
  const e = new YamlJsonExtension(scratch as unknown as ScratchApi);
  const util = {target: {}, thread: {peekStack: () => 'b'} as object};
  return {e, util, listeners, retireThread, scratch};
}
const json = (e: YamlJsonExtension, value: unknown) =>
  e.renderJson({FRAGMENT: e.map({ENTRIES: e.pair({KEY: 'n', VALUE: e.number({VALUE: value})})})});

it.each([[21, 21], ['21', 21], [' 1.5 ', 1.5], ['1e3', 1000], [0, 0], ['0', 0], [-2, -2]])('accepts %j', (value, expected) => {
  const {e} = setup();
  expect(JSON.parse(json(e, value))).toEqual({n: expected});
  expect(e.lastError()).toBe('');
});

it.each([['abc', '"abc"'], ['12px', '"12px"'], ['', '""'], ['  ', '"  "'], [Infinity, 'Infinity'], ['Infinity', '"Infinity"'],
  [NaN, 'NaN'], [true, 'true'], [false, 'false'], [null, 'null'], [undefined, 'undefined']])(
  'reports %j instead of building 0', (value, received) => {
    const {e} = setup();
    expect(json(e, value)).toBe('');
    expect(e.lastError()).toBe(`INVALID_NUMBER: Expected a finite number but received ${received}.`);
  });

it('passes the first cause through every builder and never builds a value from it', () => {
  const {e} = setup();
  const bad = e.number({VALUE: 'first'});
  const other = e.number({VALUE: 'second'});
  const good = e.number({VALUE: 1});
  expect(e.lastError()).toBe('');
  for (const built of [e.string({VALUE: bad}), e.number({VALUE: bad}), e.boolean({VALUE: bad}), e.pair({KEY: bad, VALUE: good}),
    e.pair({KEY: 'k', VALUE: bad}), e.map({ENTRIES: bad}), e.sequence({ITEMS: bad}),
    e.concat({LEFT: bad, RIGHT: other}), e.concat({LEFT: good, RIGHT: bad})]) {
    expect(built).toBe(bad);
    expect(e.renderYaml({FRAGMENT: built})).toBe('');
    expect(e.renderJson({FRAGMENT: built})).toBe('');
    expect(e.isValidSchema({SCHEMA: 'true', FRAGMENT: built})).toBe(false);
    expect(e.validateSchema({SCHEMA: 'true', FRAGMENT: built})).toBe(e.lastError());
    expect(e.lastError()).toContain('"first"');
  }
  expect(e.renderJson({FRAGMENT: good})).toBe('1\n');
  expect(e.lastError()).toBe('');
});

it('stops only when asked to, and leaves monitors out', () => {
  const {e, util, retireThread, listeners} = setup();
  e.number({VALUE: 'x'}, util);
  e.number({VALUE: 'x', ON_ERROR: 'continue'}, util);
  expect(retireThread).not.toHaveBeenCalled();
  e.number({VALUE: 'x', ON_ERROR: 'stop'}, util);
  expect(retireThread.mock.calls).toEqual([[util.thread]]);
  e.number({VALUE: 1}, {...util, thread: {updateMonitor: true}});
  expect(e.lastError()).not.toBe('');
  listeners.get('PROJECT_START')!();
  e.number({VALUE: 'x', ON_ERROR: 'stop'}, {...util, thread: {updateMonitor: true}});
  expect(e.lastError()).toBe('');
  expect(retireThread).toHaveBeenCalledTimes(1);
});

it('continues in a sandbox, which offers neither the VM nor the running thread', () => {
  const {e} = setup({sandboxed: true});
  expect(e.renderJson({FRAGMENT: e.number({VALUE: 'x', ON_ERROR: 'stop'})})).toBe('');
  expect(e.lastError()).toContain('INVALID_NUMBER');
});

it('gives stored number blocks the default setting once', () => {
  const block = (opcode: string) => ({opcode, fields: {} as Record<string, unknown>});
  const blocks = {n: block('kubohiroyayamljson_number'), s: block('kubohiroyayamljson_string')};
  const targets: object[] = [];
  const {listeners} = setup({targets});
  targets.push({blocks: {_blocks: blocks}});
  listeners.get('PROJECT_LOADED')!();
  expect(blocks.n.fields).toEqual({ON_ERROR: {name: 'ON_ERROR', value: 'continue'}});
  expect(blocks.s.fields).toEqual({});
});

it('hides the default on the block once the editor can edit it in a form', async () => {
  const register = vi.fn();
  const {e} = setup({blockly: {Extensions: {ALL_: {}, register}}});
  const hidden = () => (e.getInfo().blocks as {opcode: string; extensions?: string[]}[])
    .filter(({extensions}) => extensions).map(({opcode}) => opcode);
  expect(hidden()).toEqual([]);
  await new Promise(resolve => setTimeout(resolve));
  expect(register).toHaveBeenCalledOnce();
  expect(hidden()).toEqual(['number']);
});

it('leaves a failure that would stop the script to the try of Named Functions', () => {
  const {e, util, retireThread, scratch} = setup();
  Object.assign((scratch as unknown as {vm: {runtime: object}}).vm.runtime, {[Symbol.for('@kubohiroya/turbowarp-named-functions/errors/v1')]: {catches: () => true}});
  expect(() => e.number({VALUE: 'x', ON_ERROR: 'stop'}, util)).toThrow(expect.objectContaining({code: 'INVALID_NUMBER'}));
  expect(e.lastError()).toBe('');
  e.number({VALUE: 'x', ON_ERROR: 'continue'}, util);
  expect(e.lastError()).toContain('INVALID_NUMBER');
  expect(retireThread).not.toHaveBeenCalled();
});
