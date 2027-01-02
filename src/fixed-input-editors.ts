import {createFixedInputRegistration, fixedChoiceBinding, fixedNumberBinding} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedInputBinding, FixedInputEditorOptions} from '@kubohiroya/turbowarp-extension-data-editor';
import {FAILURE_MODES, failureModeText} from './failure-mode.js';
import {fixedInputBundle} from './fixed-input-schema.js';

const extensionId = 'kubohiroyayamljson';
const repository = 'turbowarp-yaml-json';
const number = (opcode: string, argument: string): FixedInputBinding =>
  fixedNumberBinding({argument, schemaBundle: fixedInputBundle(opcode, argument)});
type Translate = (text: string) => string;
const editor = (opcode: string, bindings: readonly FixedInputBinding[]): FixedInputEditorOptions => ({
  apiVersion: 1, extensionId, editorId: `${opcode}-fixed-inputs`, opcodes: [`${extensionId}_${opcode}`],
  contractId: `${repository}/${opcode}`, contractRevision: opcode === 'number' ? 'fixed-inputs-v2' : 'fixed-inputs-v1', bindings,
  validationContext: () => ({consumerId: repository, nowMs: 0, settings: null})
});
const formats = ['auto', 'YAML', 'JSON'];
const format = (value: string) => formats.find(name => name.toLowerCase() === value.trim().toLowerCase()) ?? value;

/** Labels follow the editor's language; the saved values do not. */
export const createFixedInputEditors = (translate: Translate = text => text): readonly FixedInputEditorOptions[] => [
  editor('number', [
    number('number', 'VALUE'),
    fixedChoiceBinding({argument: 'ON_ERROR', schemaBundle: fixedInputBundle('number', 'ON_ERROR'), label: translate('When it fails'),
      choices: FAILURE_MODES.map(value => ({value, label: translate(failureModeText[value])}))})
  ]),
  editor('parseText', [
    fixedChoiceBinding({argument: 'FORMAT', schemaBundle: fixedInputBundle('parseText', 'FORMAT'),
      choices: formats.map(value => ({value})), normalize: format})
  ])
];

export const fixedInputEditors = createFixedInputEditors();

export const fixedInputRegistration = (scratch: unknown, translate?: Translate) =>
  createFixedInputRegistration(scratch, () => createFixedInputEditors(translate), {waitForProject: true});
