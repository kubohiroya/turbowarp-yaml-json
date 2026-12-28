// Runs `number` on a real headless VM, with and without the compiler.
// Set SCRATCH_VM_PATH to a scratch-vm checkout with its dependencies installed. Skipped otherwise.
import {createRequire} from 'node:module';
import {afterEach, describe, expect, it} from 'vitest';
import {YamlJsonExtension} from '../src/extension.js';
import type {ScratchApi} from '../src/runtime-api.js';

const vmPath = process.env.SCRATCH_VM_PATH;
const ID = 'kubohiroyayamljson';
type Json = Record<string, unknown>;
interface VM {
  runtime: {greenFlag(): void; _step(): void; threads: unknown[]; targets: {lookupVariableById(id: string): {value: unknown}}[]};
  extensionManager: {_registerInternalExtension(extension: unknown): string; _loadedExtensions: Map<string, string>};
  setCompilerOptions(options: {enabled: boolean}): void;
  loadProject(project: unknown): Promise<void>;
  toJSON(): string;
  quit(): void;
}

/** when flag clicked: out = JSON of {n: number(value)}, error = last error, after = reached */
function project(value: unknown[], mode?: string, extra: Json = {}) {
  const block = (opcode: string, parent: string | null, next: string | null, inputs: Json = {}, fields: Json = {}) =>
    ({opcode, parent, next, inputs, fields, shadow: false, topLevel: parent === null, x: 0, y: 0});
  const set = (name: string, parent: string, next: string | null, input: unknown[]) =>
    block('data_setvariableto', parent, next, {VALUE: input}, {VARIABLE: [name, name]});
  const reporter = (id: string) => [3, id, [10, '']];
  const names = ['out', 'error', 'after', 'empty', 'word'];
  return {targets: [{isStage: true, name: 'Stage', lists: {}, broadcasts: {}, comments: {}, currentCostume: 0, sounds: [],
    volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'off', textToSpeechLanguage: null,
    variables: Object.fromEntries(names.map(name => [name, [name, name === 'empty' ? '' : name === 'word' ? 'abc' : 'unset']])),
    costumes: [{name: 'c', assetId: 'cd21514d0531fdffb22204e0ec5ed84a', md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
      dataFormat: 'svg', rotationCenterX: 0, rotationCenterY: 0}],
    blocks: {
      hat: block('event_whenflagclicked', null, 'a'),
      a: set('out', 'hat', 'b', reporter('render')),
      render: block(`${ID}_renderJson`, 'a', null, {FRAGMENT: reporter('map')}),
      map: block(`${ID}_map`, 'render', null, {ENTRIES: reporter('pair')}),
      pair: block(`${ID}_pair`, 'map', null, {KEY: [1, [10, 'n']], VALUE: reporter('number')}),
      number: block(`${ID}_number`, 'pair', null, {VALUE: value}, mode ? {ON_ERROR: [mode, null]} : {}),
      b: set('error', 'a', 'c', reporter('last')),
      last: block(`${ID}_lastError`, 'b', null),
      c: set('after', 'b', null, [1, [10, 'reached']]),
      ...extra
    }}],
  monitors: [], extensions: [ID], meta: {semver: '3.0.0', vm: '0.2.0', agent: 'test'}};
}

describe.skipIf(!vmPath).each([true, false])('on a real VM, compiler=%s', enabled => {
  let vm: VM | undefined;
  afterEach(() => {vm?.quit(); vm = undefined;});
  async function run(data: unknown) {
    vm?.quit();
    vm = new (createRequire(import.meta.url)(vmPath!) as new () => VM)();
    vm.setCompilerOptions({enabled});
    const scratch = {BlockType: {REPORTER: 'reporter', BOOLEAN: 'Boolean'}, translate: (text: string) => text, vm,
      ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
      Cast: {toString: String, toNumber: (value: unknown) => Number(value) || 0, toBoolean: Boolean}};
    vm.extensionManager._loadedExtensions.set(ID,
      vm.extensionManager._registerInternalExtension(new YamlJsonExtension(scratch as unknown as ScratchApi)));
    await vm.loadProject(data);
    vm.runtime.greenFlag();
    for (let step = 0; step < 10; step++) vm.runtime._step();
    return ['out', 'error', 'after'].map(name => vm!.runtime.targets[0]!.lookupVariableById(name).value);
  }
  const typed = (text: string) => [1, [4, text]];
  const variable = (name: string) => [3, [12, name, name], [4, '']];
  const nested = (inner: Json) => ({value: [3, 'inner', [4, '']], extra: {inner: {parent: 'number', next: null, inputs: {}, fields: {},
    shadow: false, topLevel: false, ...inner}}});
  const boolean = nested({opcode: 'operator_not'});
  const infinite = nested({opcode: 'operator_divide', inputs: {NUM1: typed('1'), NUM2: typed('0')}});

  it.each(['21', '0', '1e3', '-1.5'])('builds the number %s', async text => {
    expect(await run(project(typed(text)))).toEqual([`{\n  "n": ${Number(text)}\n}\n`, '', 'reached']);
  });
  it.each([
    ['text in a variable', variable('word'), {}, '"abc"'], ['an empty variable', variable('empty'), {}, '""'],
    ['an empty input', typed(''), {}, '""'], ['a Boolean', boolean.value, boolean.extra, 'true'],
    ['infinity', infinite.value, infinite.extra, 'Infinity']
  ])('%s: builds nothing, and stops only when asked', async (_name, value, extra, received) => {
    const error = `INVALID_NUMBER: Expected a finite number but received ${received}.`;
    expect(await run(project(value, undefined, extra))).toEqual(['', error, 'reached']);
    expect(await run(project(value, 'stop', extra))).toEqual(['unset', 'unset', 'unset']);
    expect(vm!.runtime.threads).toEqual([]);
  });
  it('keeps the setting through saving and loading', async () => {
    await run(project(variable('word'), 'stop'));
    const saved = JSON.parse(vm!.toJSON());
    expect((await run(saved))[2]).toBe('unset');
  });
});
