/**
 * The Japanese labels, by opcode. They are chosen here rather than registered with
 * `Scratch.translate.setup`, which replaces every registered message: extensions bundled into one
 * share that function, and would erase each other's labels.
 */
export const japaneseLabels: Readonly<Record<string, string>> = {
  buildData: '[KIND] [NAME] を組み立てる',
  nestEntry: 'キー [KEY] に [KIND] を入れる',
  setEntry: 'キー [KEY] を [VALUE] にする',
  nestItem: '[KIND] を加える',
  addItem: '値 [VALUE] を加える',
  builtData: 'データ [NAME]',
  string: '文字列 [VALUE]',
  number: '数値 [VALUE] [ON_ERROR]',
  boolean: '真偽値 [VALUE]',
  nullValue: '空の値（null）',
  pair: 'キー [KEY] と値 [VALUE] の組',
  map: 'マップ [ENTRIES]',
  sequence: '配列 [ITEMS]',
  concat: '[LEFT] に続けて [RIGHT]',
  renderYaml: '[FRAGMENT] の YAML 表記',
  renderJson: '[FRAGMENT] の JSON 表記',
  validateSchema: 'JSON Schema [SCHEMA] でデータ [FRAGMENT] を検証した結果',
  isValidSchema: 'JSON Schema [SCHEMA] にデータ [FRAGMENT] が合う',
  parseText: '[TEXT] を読み込んだデータ（形式 [FORMAT]）',
  lastParseSucceeded: '最後の読み込みに成功した',
  lastParseFormat: '最後の読み込みの形式',
  lastParseDiagnostic: '最後の読み込みの診断',
  lastParseLine: '最後の読み込みのエラーの行',
  lastParseColumn: '最後の読み込みのエラーの列',
  lastError: '直前の YAML/JSON 作成のエラー'
};

/** The kinds of data in the menu, by the value that projects save. */
export const japaneseKinds: Readonly<Record<string, string>> = {map: 'マップ', sequence: '配列'};

/** Whether the editor shows Japanese. Read on every call, because the language can change. */
export function isJapanese(translate: {readonly language?: string}): boolean {
  return /^ja(?:-|$)/iu.test(translate.language ?? '');
}
