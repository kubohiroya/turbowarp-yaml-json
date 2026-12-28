import {readFileSync} from 'node:fs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {YamlJsonExtension} from '../src/extension.js';

beforeEach(() => {
  vi.stubGlobal('Scratch', {
    BlockType: {REPORTER: 'reporter', BOOLEAN: 'boolean'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'boolean'},
    Cast: {
      toString: (value: unknown) => String(value),
      toNumber: (value: unknown) => Number(value),
      toBoolean: (value: unknown) => Boolean(value)
    },
    translate: (
      message: string | {default: string},
      placeholders: Record<string, string | number> = {}
    ) => {
      const value = typeof message === 'string' ? message : message.default;
      return Object.entries(placeholders).reduce(
        (result, [name, replacement]) => result.replace(`{${name}}`, String(replacement)),
        value
      );
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Japanese labels', () => {
  type Info = {
    blocks: Array<{opcode: string; text: string; arguments: Record<string, unknown>}>;
    menus: unknown;
  };
  const infoIn = (language: string) => {
    const setup = vi.fn();
    const translate = Object.assign((text: string) => text, {language, setup});
    const host = {...Scratch, translate: translate as unknown as typeof Scratch.translate};
    const info = new YamlJsonExtension(host).getInfo() as Info;
    // Bundled extensions share the registered messages, so this one must leave them alone.
    expect(setup).not.toHaveBeenCalled();
    return info;
  };

  it('labels every block, keeps each argument once and lists the labels in the README', () => {
    const readme = readFileSync(new URL('../README.ja.md', import.meta.url), 'utf8');
    for (const block of infoIn('ja').blocks) {
      expect(block.text).toMatch(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
      expect([...block.text.matchAll(/\[(\w+)\]/gu)].map((match) => match[1]).sort()).toEqual(
        Object.keys(block.arguments).sort()
      );
      expect(readme).toContain('`' + block.text + '`');
    }
  });

  it('keeps English elsewhere, and the menu values saved in projects', () => {
    expect(infoIn('en').blocks.map((block) => block.text)).toContain('render YAML [FRAGMENT]');
    const menus = (language: string) =>
      infoIn(language).menus as Record<string, {items: Array<string | {value: string}>}>;
    for (const [id, {items}] of Object.entries(menus('ja'))) {
      const values = (list: typeof items) =>
        list.map((item) => (typeof item === 'string' ? item : item.value));
      expect(values(items)).toEqual(values(menus('en')[id]!.items));
    }
    expect(menus('ja').failureMode!.items).toEqual([
      {text: '失敗しても続行する', value: 'continue'},
      {text: '失敗したら止める', value: 'stop'}
    ]);
  });
});

describe('YamlJsonExtension', () => {
  it('publishes block metadata', () => {
    const info = new YamlJsonExtension(Scratch).getInfo() as {
      name: string;
      blocks: Array<{opcode: string}>;
    };
    expect(info.name).toBe('TurboWarp YAML/JSON');
    expect(info.blocks.map((block) => block.opcode)).toContain('renderYaml');
    expect(info.blocks.map((block) => block.opcode)).toContain('renderJson');
    expect(info.blocks.map((block) => block.opcode)).toContain('validateSchema');
    expect(info.blocks.map((block) => block.opcode)).toContain('parseText');
  });

  it('builds and renders YAML/JSON through reporter values', () => {
    const extension = new YamlJsonExtension(Scratch);
    const readings = extension.sequence({
      ITEMS: extension.concat({
        LEFT: extension.number({VALUE: 21}),
        RIGHT: extension.number({VALUE: 22})
      })
    });
    const document = extension.map({
      ENTRIES: extension.concat({
        LEFT: extension.pair({
          KEY: 'name',
          VALUE: extension.string({VALUE: 'sensor'})
        }),
        RIGHT: extension.pair({KEY: 'readings', VALUE: readings})
      })
    });

    expect(extension.renderYaml({FRAGMENT: document})).toBe(
      'name: "sensor"\nreadings:\n  - 21\n  - 22'
    );
    expect(extension.renderJson({FRAGMENT: document})).toContain('"readings"');
  });

  it('validates reporter values with JSON Schema', () => {
    const extension = new YamlJsonExtension(Scratch);
    const schema = JSON.stringify({
      type: 'object',
      required: ['temperature'],
      properties: {temperature: {type: 'number'}}
    });
    const document = extension.map({
      ENTRIES: extension.pair({
        KEY: 'temperature',
        VALUE: extension.number({VALUE: 21})
      })
    });

    expect(extension.isValidSchema({SCHEMA: schema, FRAGMENT: document})).toBe(true);
    expect(extension.validateSchema({SCHEMA: schema, FRAGMENT: document})).toBe('valid');
  });

  it('treats empty container defaults as empty fragments', () => {
    const extension = new YamlJsonExtension(Scratch);
    expect(extension.renderYaml({FRAGMENT: extension.map({ENTRIES: ''})})).toBe('{}');
    expect(extension.renderYaml({FRAGMENT: extension.sequence({ITEMS: ''})})).toBe('[]');
    expect(
      extension.renderYaml({
        FRAGMENT: extension.concat({LEFT: '', RIGHT: ''})
      })
    ).toBe('null');
  });

  it('parses external text and exposes the most recent result state', () => {
    const extension = new YamlJsonExtension(Scratch);
    const fragment = extension.parseText({
      TEXT: 'name: sensor',
      FORMAT: 'YAML'
    });

    expect(extension.lastParseSucceeded()).toBe(true);
    expect(extension.lastParseFormat()).toBe('yaml');
    expect(extension.lastParseDiagnostic()).toBe('');
    expect(extension.renderJson({FRAGMENT: fragment})).toContain('"name": "sensor"');
  });

  it('returns an empty reporter value and diagnostics after a failed parse', () => {
    const extension = new YamlJsonExtension(Scratch);
    expect(extension.parseText({TEXT: '{', FORMAT: 'JSON'})).toBe('');
    expect(extension.lastParseSucceeded()).toBe(false);
    expect(extension.lastParseFormat()).toBe('json');
    expect(extension.lastParseDiagnostic()).toContain('[INVALID_JSON]');
    expect(extension.lastParseLine()).toBeGreaterThan(0);
    expect(extension.lastParseColumn()).toBeGreaterThan(0);
  });
});
