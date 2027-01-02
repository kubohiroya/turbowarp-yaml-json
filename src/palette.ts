import type {PaletteSection} from '@kubohiroya/turbowarp-runtime-adapter/palette';

/** What the palette shows, in order. */
export const PALETTE = [
  {
    label: 'Build data',
    labelJa: 'データを作る',
    opcodes: ['buildData', 'nestEntry', 'setEntry', 'nestItem', 'addItem', 'builtData']
  },
  {
    label: 'Kinds of values',
    labelJa: '値の種類',
    opcodes: ['string', 'number', 'boolean', 'nullValue']
  },
  {
    label: 'Write',
    labelJa: '書き出す',
    opcodes: ['renderYaml', 'renderJson']
  },
  {
    label: 'Read',
    labelJa: '読み込む',
    opcodes: ['parseText', 'lastParseSucceeded', 'lastParseDiagnostic']
  },
  {
    label: 'When something goes wrong',
    labelJa: 'うまくいかないとき',
    opcodes: ['lastError']
  },
  {
    label: 'Build data in one expression',
    labelJa: '式でデータを組み立てる',
    more: true,
    opcodes: ['pair', 'map', 'sequence', 'concat']
  },
  {
    label: 'Check with JSON Schema',
    labelJa: 'JSON Schemaで確かめる',
    more: true,
    opcodes: ['validateSchema', 'isValidSchema']
  },
  {
    label: 'Details of the last read',
    labelJa: '読み込みの詳しい情報',
    more: true,
    opcodes: ['lastParseFormat', 'lastParseLine', 'lastParseColumn']
  }
] satisfies readonly PaletteSection[];
