import { createPalette } from "@kubohiroya/turbowarp-runtime-adapter/palette";
import { catchesErrors } from "@kubohiroya/turbowarp-runtime-adapter/ports";
import Ajv from "ajv";
import { parse, printParseErrorCode } from "jsonc-parser";
import { LineCounter, isAlias, isMap, isScalar, isSeq, parseDocument } from "yaml";
var extensionConfig = {
	id: "kubohiroyayamljson",
	slug: "turbowarp-yaml-json",
	name: "TurboWarp YAML/JSON",
	description: "Safely parse or build YAML and JSON data with immutable reporter blocks.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: "optional",
	docsURI: "https://kubohiroya.github.io/turbowarp-yaml-json/",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3QgeD0iNiIgeT0iOCIgd2lkdGg9IjM2IiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iI0E0NTUyQiIvPjxwYXRoIGQ9Ik0xOSAxN2MtMy44NSAwLTIuNzUgMy41LTUuNSA3YzIuNzUgMy41IDIuNzUgMy41IDUuNSA3IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PGNpcmNsZSBjeD0iMjMuNSIgY3k9IjIxIiByPSIxLjciIGZpbGw9IiNmZmZmZmYiLz48cGF0aCBkPSJNMjggMjFoOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjIuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PGNpcmNsZSBjeD0iMjMuNSIgY3k9IjI3IiByPSIxLjciIGZpbGw9IiNmZmZmZmYiLz48cGF0aCBkPSJNMjggMjdoNS41IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmZmZmYiIHN0cm9rZS13aWR0aD0iMi44IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48L3N2Zz4="
};
var numberToken = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/u;
var invalidNumber = Object.freeze({
	kind: "invalid",
	code: "fixed-number-input-invalid"
});
/**
* Parse a NEW numeric draft according to NP-finite-new-input-v1.
* Never apply this to opening/no-op raw values or use it as an owner validator.
* Keep the validated token so negative zero, precision and exponent spelling survive.
*/
function parseFixedNumberInput(input) {
	if (typeof input === "number") {
		if (!Number.isFinite(input)) return invalidNumber;
		return Object.freeze({
			kind: "valid",
			token: Object.is(input, -0) ? "-0" : String(input),
			value: input
		});
	}
	if (typeof input !== "string") return invalidNumber;
	const token = input.trim();
	if (!numberToken.test(token)) return invalidNumber;
	const value = Number(token);
	return Number.isFinite(value) ? Object.freeze({
		kind: "valid",
		token,
		value
	}) : invalidNumber;
}
/** Reads a saved number. Spellings such as `001` are projections only; blank and nonfinite text throws. */
function readFixedNumber(value) {
	if (typeof value !== "string" && typeof value !== "number" || typeof value === "string" && value.trim() === "") throw new TypeError("Invalid numeric projection.");
	const number = Number(value);
	if (!Number.isFinite(number)) throw new TypeError("Invalid numeric projection.");
	return number;
}
var validateCandidate = ({ argument, validate }, accepts) => (candidate, _context, snapshot) => {
	try {
		if (accepts(candidate) && (!validate || validate(candidate, snapshot))) return [];
	} catch (_a) {}
	return [{
		path: argument,
		message: "Check this value before saving."
	}];
};
var labelled = ({ label, help }) => ({
	...label === void 0 ? {} : { label },
	...help === void 0 ? {} : { help }
});
/** A number input: old spellings are shown, and only a strict new number is written. */
function fixedNumberBinding(options) {
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "number",
			...labelled(options)
		},
		read: readFixedNumber,
		encode(value) {
			const parsed = parseFixedNumberInput(value);
			if (parsed.kind !== "valid") throw new TypeError("Invalid new number.");
			return parsed.token;
		},
		validateCandidate: validateCandidate(options, (candidate) => {
			readFixedNumber(candidate);
			return true;
		})
	};
}
/** A closed list of values. An unknown saved value is shown as it is until a choice replaces it. */
function fixedChoiceBinding(options) {
	const { choices, normalize = (value) => value } = options;
	const known = (value) => choices.some((choice) => choice.value === value);
	return {
		argument: options.argument,
		schemaBundle: options.schemaBundle,
		control: {
			kind: "enum",
			...labelled(options),
			choices
		},
		read(value) {
			if (typeof value !== "string") throw new TypeError("Invalid string projection.");
			const choice = normalize(value);
			return known(choice) ? choice : value;
		},
		encode(value) {
			if (typeof value !== "string" || !known(value)) throw new TypeError("Invalid new enum value.");
			return value;
		},
		validateCandidate: validateCandidate(options, known)
	};
}
var methods = {
	fixedInputs: "registerFixedInputEditor",
	schemaBundles: "registerSchemaBundle",
	sourceEditors: "registerSourceEditor"
};
/** Registers at once, and again for each project until disposed. Kinds that the GUI lacks are left out. */
function startRegistration(scratch, runtime, definitions) {
	const { gui = {} } = scratch || {};
	const api = gui.blockEditors;
	if (!api || api.apiVersion !== 1) return void 0;
	const kinds = Object.keys(methods).filter((kind) => definitions[kind] && typeof api[methods[kind]] === "function");
	if (!kinds.length) return void 0;
	const events = runtime || {};
	const removers = [];
	let registered = false;
	let disposed = false;
	let between = false;
	const release = () => {
		registered = false;
		for (const remove of removers.splice(0).reverse()) remove();
	};
	const read = () => kinds.map((kind) => [methods[kind], definitions[kind]()]);
	const add = (groups) => {
		registered = true;
		try {
			for (const [method, group] of groups) for (const definition of group) {
				const remove = api[method](definition);
				if (typeof remove !== "function") throw new TypeError("Invalid block editor registration disposer.");
				removers.push(remove);
			}
		} catch (error) {
			release();
			throw error;
		}
	};
	const register = () => {
		if (!disposed && !registered) add(read());
	};
	const refresh = () => {
		if (disposed || between) return;
		const groups = read();
		release();
		add(groups);
	};
	const restore = () => {
		between = false;
		try {
			register();
		} catch (error) {
			console.error("Block editors were not registered again:", error);
		}
	};
	const suspend = () => {
		between = true;
		release();
	};
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		if (events.off) {
			events.off("RUNTIME_DISPOSED", suspend);
			events.off("PROJECT_LOADED", restore);
		}
		release();
	};
	try {
		register();
		if (events.on) {
			events.on("RUNTIME_DISPOSED", suspend);
			events.on("PROJECT_LOADED", restore);
		}
	} catch (error) {
		dispose();
		throw error;
	}
	return {
		register,
		refresh,
		betweenProjects: () => between,
		dispose
	};
}
/**
* For an extension whose blocks change: call `ensure` from each `getInfo`. It registers again only
* when the blocks or the GUI changed, or when the editors are not registered now.
*/
function createFixedInputRegistration(scratch, definitions, { waitForProject = false } = {}) {
	const host = scratch || {};
	let current;
	let activeApi;
	let activeEditors = "";
	let disposed = false;
	const stop = () => {
		const previous = current;
		current = void 0;
		if (previous) previous.dispose();
	};
	return {
		ensure(opcodes) {
			if (disposed) return;
			const visible = definitions().filter((definition) => definition.opcodes.every((opcode) => opcodes.includes(opcode)));
			const { gui = {}, vm = {} } = host;
			const editors = visible.map(({ editorId }) => editorId).join("\n");
			if (current && gui.blockEditors === activeApi && editors === activeEditors) {
				if (!waitForProject || !current.betweenProjects()) current.register();
				return;
			}
			stop();
			if (!visible.length) return;
			activeApi = gui.blockEditors;
			activeEditors = editors;
			current = startRegistration(scratch, vm.runtime, { fixedInputs: () => visible });
		},
		dispose() {
			disposed = true;
			stop();
		}
	};
}
/** The argument that chooses what a failing `number` does. Projects save the name and the values. */
var FAILURE_ARGUMENT = "ON_ERROR";
var FAILURE_MODES = ["continue", "stop"];
var failureModeText = {
	continue: "if it fails, continue",
	stop: "if it fails, stop this script"
};
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
var failureJapanese = {
	[failureModeText.continue]: "失敗しても続行する",
	[failureModeText.stop]: "失敗したら止める",
	"When it fails": "失敗したとき",
	"YAML/JSON: a block failed": "YAML/JSON：ブロックが失敗しました",
	Close: "閉じる"
};
/**
* Accepts finite numbers and the text of one. `Cast.toNumber` turns everything else into 0, which
* would be saved or sent as if it had been the input.
*/
function readNumber(value) {
	if (typeof value === "number" || typeof value === "string" && value.trim() !== "") {
		const number = Number(value);
		if (Number.isFinite(number)) return number;
	}
	const text = String(value);
	const brief = text.length > 80 ? `${text.slice(0, 80)}…` : text;
	return {
		code: "INVALID_NUMBER",
		text: `INVALID_NUMBER: Expected a finite number but received ${typeof value === "string" ? JSON.stringify(brief) : brief}.`
	};
}
/**
* Gives blocks saved before the setting existed the value the palette would, because an editor form
* opens only when the block and the VM hold the same fields. Each sprite is checked once.
*/
function addMissingFailureModes(targets, opcode, checked) {
	for (const target of targets) {
		const { isOriginal, blocks } = target;
		if (isOriginal === false || checked.has(target)) continue;
		checked.add(target);
		for (const block of Object.values(blocks?._blocks ?? {})) {
			if (block.opcode !== opcode || block.fields?.["ON_ERROR"]) continue;
			block.fields = {
				...block.fields,
				[FAILURE_ARGUMENT]: {
					name: FAILURE_ARGUMENT,
					value: "continue"
				}
			};
		}
	}
}
var HIDE_DEFAULT_EXTENSION = `${extensionConfig.id}_hide_default_failure_mode`;
/**
* Keeps the setting off a block while it has its default, since the block's form edits it, and shows
* it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
*/
function registerHideDefault(blockly) {
	const extensions = blockly?.Extensions;
	if (typeof extensions?.register !== "function") return false;
	if (extensions.ALL_ && HIDE_DEFAULT_EXTENSION in extensions.ALL_) return true;
	extensions.register(HIDE_DEFAULT_EXTENSION, function() {
		const update = () => {
			const field = this.getField(FAILURE_ARGUMENT);
			field?.setVisible(field.getValue() !== "continue");
		};
		update();
		const render = this.render;
		if (typeof render !== "function") return;
		this.render = (...args) => {
			update();
			return render.apply(this, args);
		};
	});
	return true;
}
var block_editor_fixed_inputs_schema_default = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: "https://kubohiroya.github.io/turbowarp-yaml-json/schemas/block-editor-fixed-inputs.schema.json",
	$defs: {
		"number": {
			"type": "object",
			"properties": {
				"VALUE": { "type": "number" },
				"ON_ERROR": {
					"type": "string",
					"enum": ["continue", "stop"]
				}
			},
			"required": ["VALUE"],
			"additionalProperties": true
		},
		"parseText": {
			"type": "object",
			"properties": { "FORMAT": {
				"type": "string",
				"enum": [
					"auto",
					"YAML",
					"JSON"
				]
			} },
			"required": ["FORMAT"],
			"additionalProperties": true
		}
	}
};
var repository$1 = "turbowarp-yaml-json";
/** The owner JSON document is canonical; this selects a primitive field fragment. */
function fixedInputBundle(opcode, argument) {
	const source = {
		repository: repository$1,
		path: "schemas/block-editor-fixed-inputs.schema.json",
		symbol: `#/$defs/${opcode}/properties/${argument}`
	};
	const blocks = block_editor_fixed_inputs_schema_default.$defs;
	return {
		identity: {
			ownerId: repository$1,
			contractId: opcode,
			revision: "fixed-inputs-v1",
			variantId: argument
		},
		dialect: "2020-12",
		root: {
			retrievalUri: block_editor_fixed_inputs_schema_default.$id,
			document: blocks[opcode].properties[argument],
			artifact: {
				role: "canonical-schema",
				source
			}
		},
		resources: [],
		provenance: {
			canonicalSources: [source, {
				repository: repository$1,
				path: "src/extension.ts",
				symbol: opcode
			}],
			generatedFiles: [],
			referenceSchemas: [],
			generationSources: []
		}
	};
}
var extensionId = "kubohiroyayamljson";
var repository = "turbowarp-yaml-json";
var number = (opcode, argument) => fixedNumberBinding({
	argument,
	schemaBundle: fixedInputBundle(opcode, argument)
});
var editor = (opcode, bindings) => ({
	apiVersion: 1,
	extensionId,
	editorId: `${opcode}-fixed-inputs`,
	opcodes: [`${extensionId}_${opcode}`],
	contractId: `${repository}/${opcode}`,
	contractRevision: opcode === "number" ? "fixed-inputs-v2" : "fixed-inputs-v1",
	bindings,
	validationContext: () => ({
		consumerId: repository,
		nowMs: 0,
		settings: null
	})
});
var formats = [
	"auto",
	"YAML",
	"JSON"
];
var format = (value) => formats.find((name) => name.toLowerCase() === value.trim().toLowerCase()) ?? value;
/** Labels follow the editor's language; the saved values do not. */
var createFixedInputEditors = (translate = (text) => text) => [editor("number", [number("number", "VALUE"), fixedChoiceBinding({
	argument: "ON_ERROR",
	schemaBundle: fixedInputBundle("number", "ON_ERROR"),
	label: translate("When it fails"),
	choices: FAILURE_MODES.map((value) => ({
		value,
		label: translate(failureModeText[value])
	}))
})]), editor("parseText", [fixedChoiceBinding({
	argument: "FORMAT",
	schemaBundle: fixedInputBundle("parseText", "FORMAT"),
	choices: formats.map((value) => ({ value })),
	normalize: format
})])];
createFixedInputEditors();
var fixedInputRegistration = (scratch, translate) => createFixedInputRegistration(scratch, () => createFixedInputEditors(translate), { waitForProject: true });
/**
* The Japanese labels, by opcode. They are chosen here rather than registered with
* `Scratch.translate.setup`, which replaces every registered message: extensions bundled into one
* share that function, and would erase each other's labels.
*/
var japaneseLabels = {
	buildData: "[KIND] [NAME] を組み立てる",
	nestEntry: "キー [KEY] に [KIND] を入れる",
	setEntry: "キー [KEY] を [VALUE] にする",
	nestItem: "[KIND] を加える",
	addItem: "値 [VALUE] を加える",
	builtData: "データ [NAME]",
	string: "文字列 [VALUE]",
	number: "数値 [VALUE] [ON_ERROR]",
	boolean: "真偽値 [VALUE]",
	nullValue: "空の値（null）",
	pair: "キー [KEY] と値 [VALUE] の組",
	map: "マップ [ENTRIES]",
	sequence: "配列 [ITEMS]",
	concat: "[LEFT] に続けて [RIGHT]",
	renderYaml: "[FRAGMENT] の YAML 表記",
	renderJson: "[FRAGMENT] の JSON 表記",
	validateSchema: "JSON Schema [SCHEMA] でデータ [FRAGMENT] を検証した結果",
	isValidSchema: "JSON Schema [SCHEMA] にデータ [FRAGMENT] が合う",
	parseText: "[TEXT] を読み込んだデータ（形式 [FORMAT]）",
	lastParseSucceeded: "最後の読み込みに成功した",
	lastParseFormat: "最後の読み込みの形式",
	lastParseDiagnostic: "最後の読み込みの診断",
	lastParseLine: "最後の読み込みのエラーの行",
	lastParseColumn: "最後の読み込みのエラーの列",
	lastError: "直前の YAML/JSON 作成のエラー"
};
/** The kinds of data in the menu, by the value that projects save. */
var japaneseKinds = {
	map: "マップ",
	sequence: "配列"
};
/** Whether the editor shows Japanese. Read on every call, because the language can change. */
function isJapanese(translate) {
	return /^ja(?:-|$)/iu.test(translate.language ?? "");
}
/** What the palette shows, in order. */
var PALETTE = [
	{
		label: "Build data",
		labelJa: "データを作る",
		opcodes: [
			"buildData",
			"nestEntry",
			"setEntry",
			"nestItem",
			"addItem",
			"builtData"
		]
	},
	{
		label: "Kinds of values",
		labelJa: "値の種類",
		opcodes: [
			"string",
			"number",
			"boolean",
			"nullValue"
		]
	},
	{
		label: "Write",
		labelJa: "書き出す",
		opcodes: ["renderYaml", "renderJson"]
	},
	{
		label: "Read",
		labelJa: "読み込む",
		opcodes: [
			"parseText",
			"lastParseSucceeded",
			"lastParseDiagnostic"
		]
	},
	{
		label: "When something goes wrong",
		labelJa: "うまくいかないとき",
		opcodes: ["lastError"]
	},
	{
		label: "Build data in one expression",
		labelJa: "式でデータを組み立てる",
		more: true,
		opcodes: [
			"pair",
			"map",
			"sequence",
			"concat"
		]
	},
	{
		label: "Check with JSON Schema",
		labelJa: "JSON Schemaで確かめる",
		more: true,
		opcodes: ["validateSchema", "isValidSchema"]
	},
	{
		label: "Details of the last read",
		labelJa: "読み込みの詳しい情報",
		more: true,
		opcodes: [
			"lastParseFormat",
			"lastParseLine",
			"lastParseColumn"
		]
	}
];
var PARSE_LIMITS = {
	maxInputBytes: 262144,
	maxDepth: 64,
	maxNodes: 5e4,
	maxAliases: 0
};
var empty = { kind: "empty" };
var SIMPLE_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/u;
var ajv;
function stringValue(value) {
	return {
		kind: "scalar",
		value
	};
}
function numberValue(value) {
	if (!Number.isFinite(value)) throw new TypeError("A number value must be finite.");
	return {
		kind: "scalar",
		value
	};
}
function booleanValue(value) {
	return {
		kind: "scalar",
		value
	};
}
function nullValue() {
	return {
		kind: "scalar",
		value: null
	};
}
function pair(key, value) {
	return {
		kind: "pair",
		key,
		value: normalizeContent(value)
	};
}
function map(entries) {
	return {
		kind: "map",
		entries: normalizeEntries(entries)
	};
}
function sequence(items) {
	return {
		kind: "sequence",
		items: normalizeItems(items)
	};
}
function concat(left, right) {
	const children = [...flattenConcat(left), ...flattenConcat(right)].filter((child) => child.kind !== "empty");
	if (children.length === 0) return empty;
	if (children.length === 1) return children[0] ?? empty;
	return {
		kind: "concat",
		children
	};
}
function renderYaml(fragment, keyOrder = "preserve") {
	return renderYamlValue(toValue(fragment), 0, keyOrder);
}
function renderJson(fragment) {
	return `${JSON.stringify(toValue(fragment), null, 2)}\n`;
}
function toValue(fragment) {
	switch (fragment.kind) {
		case "empty": return null;
		case "scalar": return fragment.value;
		case "pair": return { [fragment.key]: toValue(fragment.value) };
		case "map": return Object.fromEntries(fragment.entries.map((entry) => [entry.key, toValue(entry.value)]));
		case "sequence": return fragment.items.map(toValue);
		case "concat": return mergeTopLevelValues(fragment.children);
	}
}
function validateWithJsonSchema(schemaJson, fragment) {
	let schema;
	try {
		schema = JSON.parse(schemaJson);
	} catch (error) {
		return {
			valid: false,
			errors: [`Invalid JSON Schema: ${formatErrorMessage(error)}`]
		};
	}
	try {
		ajv ?? (ajv = new Ajv({
			allErrors: true,
			strict: false
		}));
		const validate = ajv.compile(schema);
		if (validate(toValue(fragment))) return {
			valid: true,
			errors: []
		};
		return {
			valid: false,
			errors: formatAjvErrors(validate.errors ?? [])
		};
	} catch (error) {
		return {
			valid: false,
			errors: [`Invalid JSON Schema: ${formatErrorMessage(error)}`]
		};
	}
}
function parseData(source, format = "auto", { jsonObjects = "legacy-fragment" } = {}) {
	const selectedFormat = resolveFormat(source, format);
	const inputDiagnostic = validateInputSize(source);
	if (inputDiagnostic !== null) return failure(selectedFormat, inputDiagnostic);
	return selectedFormat === "json" ? parseJson(source, jsonObjects === "json") : parseYaml(source);
}
function formatValidationResult(result) {
	return result.valid ? "valid" : result.errors.join("\n");
}
function normalizeContent(content) {
	return typeof content === "string" ? stringValue(content) : content;
}
function normalizeEntries(entries) {
	const fragment = normalizeContent(entries);
	if (fragment.kind === "empty") return [];
	if (fragment.kind === "map") return fragment.entries;
	const children = flattenConcat(fragment);
	if (children.every((child) => child.kind === "pair")) return children;
	throw new TypeError("Map entries must be pair fragments.");
}
function normalizeItems(items) {
	const fragment = normalizeContent(items);
	if (fragment.kind === "empty") return [];
	if (fragment.kind === "concat") return fragment.children;
	return [fragment];
}
function flattenConcat(fragment) {
	if (fragment.kind === "concat") return fragment.children.flatMap(flattenConcat);
	return [fragment];
}
function mergeTopLevelValues(children) {
	const values = children.filter((child) => child.kind !== "empty").map(toValue);
	if (values.length === 0) return null;
	if (values.every(isPlainObject)) return Object.assign({}, ...values);
	return values;
}
function renderYamlValue(value, indent, keyOrder) {
	if (isPlainObject(value)) {
		const entries = Object.entries(value);
		if (keyOrder === "unicode") entries.sort(([a], [b]) => compareKeyCodePoints(a, b));
		if (entries.length === 0) return `${spaces(indent)}{}`;
		return entries.map(([key, entryValue]) => renderValuePair(key, entryValue, indent, keyOrder)).join("\n");
	}
	if (isDataArray(value)) {
		if (value.length === 0) return `${spaces(indent)}[]`;
		return value.map((item) => renderSequenceItem(item, indent, keyOrder)).join("\n");
	}
	return `${spaces(indent)}${renderScalar(value)}`;
}
function renderValuePair(key, value, indent, keyOrder) {
	const prefix = `${spaces(indent)}${renderKey(key)}:`;
	if (!isPlainObject(value) && !isDataArray(value)) return `${prefix} ${renderScalar(value)}`;
	return `${prefix}\n${renderYamlValue(value, indent + 2, keyOrder)}`;
}
function renderSequenceItem(item, indent, keyOrder) {
	const prefix = `${spaces(indent)}-`;
	if (!isPlainObject(item) && !isDataArray(item)) return `${prefix} ${renderScalar(item)}`;
	return `${prefix}\n${renderYamlValue(item, indent + 2, keyOrder)}`;
}
function renderKey(key) {
	return SIMPLE_KEY_PATTERN.test(key) ? key : JSON.stringify(key);
}
function renderScalar(value) {
	if (value === null) return "null";
	if (typeof value === "boolean") return value ? "true" : "false";
	if (typeof value === "number") return String(value);
	return JSON.stringify(value);
}
function formatAjvErrors(errors) {
	if (errors.length === 0) return ["JSON Schema validation failed."];
	return errors.map((error) => {
		return `${error.instancePath.length > 0 ? error.instancePath : "$"} ${error.message ?? "is invalid"}`;
	});
}
function formatErrorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}
function parseJson(source, nativeJsonObjects = false) {
	const errors = [];
	const value = parse(source, errors, {
		allowEmptyContent: false,
		allowTrailingComma: false,
		disallowComments: true
	});
	const syntaxError = errors[0];
	if (syntaxError !== void 0) return failure("json", {
		code: "INVALID_JSON",
		message: printParseErrorCode(syntaxError.error),
		...positionAt(source, syntaxError.offset)
	});
	try {
		return {
			success: true,
			format: "json",
			fragment: fragmentFromUnknown(nativeJsonObjects ? JSON.parse(source) : value, { nodes: 0 }, 0),
			diagnostic: null
		};
	} catch (error) {
		if (error instanceof ParseLimitError) return failure("json", error.diagnostic);
		return failure("json", {
			code: nativeJsonObjects && error instanceof SyntaxError ? "INVALID_JSON" : "INVALID_JSON_VALUE",
			message: formatErrorMessage(error),
			line: 0,
			column: 0
		});
	}
}
function parseYaml(source) {
	const lineCounter = new LineCounter();
	const document = parseDocument(source, {
		lineCounter,
		prettyErrors: false,
		schema: "core",
		uniqueKeys: true
	});
	const error = document.errors[0];
	if (error !== void 0) {
		const offset = error.pos[0];
		return failure("yaml", {
			code: error.code,
			message: error.message,
			...yamlPosition(lineCounter, offset)
		});
	}
	const warning = document.warnings[0];
	if (warning !== void 0) return failure("yaml", {
		code: warning.code,
		message: warning.message,
		...yamlPosition(lineCounter, warning.pos[0])
	});
	try {
		return {
			success: true,
			format: "yaml",
			fragment: fragmentFromYamlNode(document.contents, { nodes: 0 }, 0, lineCounter),
			diagnostic: null
		};
	} catch (caught) {
		if (caught instanceof ParseLimitError) return failure("yaml", caught.diagnostic);
		return failure("yaml", {
			code: "INVALID_YAML_VALUE",
			message: formatErrorMessage(caught),
			line: 0,
			column: 0
		});
	}
}
function fragmentFromUnknown(value, budget, depth) {
	consumeBudget(budget, depth);
	if (value === null || typeof value === "string" || typeof value === "boolean") return {
		kind: "scalar",
		value
	};
	if (typeof value === "number" && Number.isFinite(value)) return {
		kind: "scalar",
		value
	};
	if (Array.isArray(value)) return {
		kind: "sequence",
		items: value.map((item) => fragmentFromUnknown(item, budget, depth + 1))
	};
	if (typeof value === "object") return {
		kind: "map",
		entries: Object.entries(value).map(([key, item]) => ({
			kind: "pair",
			key,
			value: fragmentFromUnknown(item, budget, depth + 1)
		}))
	};
	throw new TypeError("Parsed data contains an unsupported value.");
}
function fragmentFromYamlNode(node, budget, depth, lineCounter) {
	consumeBudget(budget, depth, nodePosition(node, lineCounter));
	if (node === null) return nullValue();
	if (isAlias(node)) throw new ParseLimitError({
		code: "YAML_ALIAS_NOT_ALLOWED",
		message: `YAML aliases are disabled (maximum ${PARSE_LIMITS.maxAliases}).`,
		...nodePosition(node, lineCounter)
	});
	if (isScalar(node)) {
		const value = node.value;
		if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) return {
			kind: "scalar",
			value
		};
		throw new TypeError("Parsed YAML contains an unsupported scalar value.");
	}
	if (isSeq(node)) return {
		kind: "sequence",
		items: node.items.map((item) => fragmentFromYamlNode(item, budget, depth + 1, lineCounter))
	};
	if (isMap(node)) return {
		kind: "map",
		entries: node.items.map((item) => yamlPairToFragment(item, budget, depth, lineCounter))
	};
	throw new TypeError("Parsed YAML contains an unsupported node type.");
}
function yamlPairToFragment(item, budget, depth, lineCounter) {
	if (!isScalar(item.key) || typeof item.key.value !== "string") throw new ParseLimitError({
		code: "YAML_NON_STRING_KEY",
		message: "YAML map keys must be strings.",
		...nodePosition(item.key, lineCounter)
	});
	return {
		kind: "pair",
		key: item.key.value,
		value: fragmentFromYamlNode(item.value, budget, depth + 1, lineCounter)
	};
}
function consumeBudget(budget, depth, position = {
	line: 0,
	column: 0
}) {
	if (budget.limited !== false && depth > PARSE_LIMITS.maxDepth) throw new ParseLimitError({
		code: "MAX_DEPTH_EXCEEDED",
		message: `Parsed data exceeds the maximum nesting depth of ${PARSE_LIMITS.maxDepth}.`,
		...position
	});
	budget.nodes += 1;
	if (budget.limited !== false && budget.nodes > PARSE_LIMITS.maxNodes) throw new ParseLimitError({
		code: "MAX_NODES_EXCEEDED",
		message: `Parsed data exceeds the maximum node count of ${PARSE_LIMITS.maxNodes}.`,
		...position
	});
}
function validateInputSize(source) {
	const bytes = new TextEncoder().encode(source).byteLength;
	if (bytes <= PARSE_LIMITS.maxInputBytes) return null;
	return {
		code: "MAX_INPUT_BYTES_EXCEEDED",
		message: `Input is ${bytes} bytes; the maximum is ${PARSE_LIMITS.maxInputBytes} bytes.`,
		line: 0,
		column: 0
	};
}
function resolveFormat(source, format) {
	if (format === "json" || format === "yaml") return format;
	const errors = [];
	parse(source, errors, {
		allowEmptyContent: false,
		allowTrailingComma: false,
		disallowComments: true
	});
	return errors.length === 0 ? "json" : "yaml";
}
function failure(format, diagnostic) {
	return {
		success: false,
		format,
		fragment: null,
		diagnostic
	};
}
function positionAt(source, offset) {
	const lines = source.slice(0, Math.max(0, offset)).split("\n");
	return {
		line: lines.length,
		column: (lines.at(-1)?.length ?? 0) + 1
	};
}
function nodePosition(node, lineCounter) {
	if (typeof node !== "object" || node === null || !("range" in node)) return {
		line: 0,
		column: 0
	};
	const range = node.range;
	const offset = Array.isArray(range) && typeof range[0] === "number" ? range[0] : void 0;
	return offset === void 0 ? {
		line: 0,
		column: 0
	} : yamlPosition(lineCounter, offset);
}
function yamlPosition(lineCounter, offset) {
	const { line, col } = lineCounter.linePos(offset);
	return {
		line,
		column: col
	};
}
var ParseLimitError = class extends Error {
	constructor(diagnostic) {
		super(diagnostic.message);
		this.diagnostic = diagnostic;
		this.name = "ParseLimitError";
	}
};
function isPlainObject(value) {
	return typeof value === "object" && value !== null && !isDataArray(value);
}
function isDataArray(value) {
	return Array.isArray(value);
}
function spaces(count) {
	return " ".repeat(count);
}
function compareKeyCodePoints(left, right) {
	const a = Array.from(left), b = Array.from(right);
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const difference = a[i].codePointAt(0) - b[i].codePointAt(0);
		if (difference) return difference;
	}
	return a.length - b.length;
}
/** Builds data from the order in which C-shaped blocks open and close, one tree for each script. */
var DataTree = class {
	constructor() {
		this.open = [];
	}
	get depth() {
		return this.open.length;
	}
	openRoot(kind) {
		if (this.open.length > 0) throw new TypeError("Data cannot be built inside other data.");
		this.failure = void 0;
		this.open.push({
			kind,
			key: void 0,
			children: []
		});
	}
	openEntry(key, kind) {
		this.require("map");
		this.open.push({
			kind,
			key,
			children: []
		});
	}
	openItem(kind) {
		this.require("sequence");
		this.open.push({
			kind,
			key: void 0,
			children: []
		});
	}
	setEntry(key, value) {
		this.require("map").children.push(pair(key, value));
	}
	addItem(value) {
		this.require("sequence").children.push(value);
	}
	/** Data made of an input that failed must not look complete. The first failure is the cause. */
	fail(error, kind) {
		this.require(kind);
		this.failure ?? (this.failure = error);
	}
	/** Close everything opened after `depth`. */
	closeTo(depth) {
		while (this.open.length > Math.max(depth, 1)) {
			const node = this.open.pop();
			const parent = this.open.at(-1);
			const value = settle(node);
			parent.children.push(node.key === void 0 ? value : pair(node.key, value));
		}
	}
	/** Close the root, and return the data or what made it fail. */
	closeRoot() {
		this.closeTo(1);
		const root = this.open.pop();
		return this.failure ?? (root ? settle(root) : nullValue());
	}
	require(kind) {
		const node = this.open.at(-1);
		if (!node) throw new TypeError("This block must be inside a block that builds data.");
		if (node.kind !== kind) throw new TypeError(kind === "map" ? "A key can only be set directly inside a map." : "An item can only be added directly inside a sequence.");
		return node;
	}
};
function settle({ kind, children }) {
	if (kind === "map") return map({
		kind: "concat",
		children
	});
	return {
		kind: "sequence",
		items: children.flatMap((child) => child.kind === "concat" ? child.children : [child]).filter((item) => item.kind !== "empty")
	};
}
var MAX_LINES = 5;
var STACK = "turbowarp-plus-failure-notices";
/** Extensions share this element by its ID, so that notices shown together do not cover each other. */
function noticeStack(document) {
	const existing = document.getElementById(STACK);
	if (existing) return existing;
	const stack = document.createElement("div");
	stack.id = STACK;
	stack.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:10000;display:flex;flex-direction:column;gap:8px;pointer-events:none";
	document.body.append(stack);
	return stack;
}
/**
* A small notice over the editor. It holds plain text only, never takes the focus, and lets clicks
* outside it through.
*/
function createFailureNotice(document, labels) {
	const seen = /* @__PURE__ */ new Set();
	let root = null;
	let list = null;
	const hide = () => {
		root?.remove();
		root = list = null;
	};
	const open = () => {
		root = document.createElement("div");
		root.setAttribute("role", "status");
		root.dataset.yamlJsonFailures = "";
		root.style.cssText = "position:relative;pointer-events:auto;box-sizing:border-box;max-width:min(480px,calc(100vw - 32px));padding:10px 40px 10px 14px;border-radius:8px;border:1px solid #d9822b;background:#fff8ee;color:#3d2a12;font:13px/1.5 sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.25);overflow-wrap:anywhere";
		const title = document.createElement("strong");
		title.textContent = labels.title;
		list = document.createElement("ul");
		list.style.cssText = "margin:4px 0 0;padding-left:18px";
		const close = document.createElement("button");
		close.type = "button";
		close.title = labels.close;
		close.setAttribute("aria-label", labels.close);
		close.style.cssText = "position:absolute;top:6px;right:6px;width:28px;height:28px;padding:6px;border:0;background:none;color:inherit;cursor:pointer";
		const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		icon.setAttribute("viewBox", "0 0 16 16");
		icon.setAttribute("aria-hidden", "true");
		const cross = document.createElementNS("http://www.w3.org/2000/svg", "path");
		cross.setAttribute("d", "M3 3l10 10M13 3L3 13");
		cross.setAttribute("stroke", "currentColor");
		cross.setAttribute("stroke-width", "2");
		cross.setAttribute("stroke-linecap", "round");
		icon.append(cross);
		close.append(icon);
		close.addEventListener("click", hide);
		root.append(title, list, close);
		noticeStack(document).append(root);
		return list;
	};
	return {
		show(key, text) {
			if (seen.has(key)) return false;
			seen.add(key);
			const lines = list ?? open();
			const line = document.createElement("li");
			line.textContent = text;
			lines.append(line);
			while (lines.children.length > MAX_LINES) lines.firstElementChild?.remove();
			return true;
		},
		clear() {
			seen.clear();
			hide();
		}
	};
}
var block_definitions_default = {
	extensionName: "TurboWarp YAML/JSON",
	menus: {
		"parseFormat": {
			"acceptReporters": false,
			"items": [
				"auto",
				"YAML",
				"JSON"
			]
		},
		"failureMode": {
			"acceptReporters": false,
			"items": ["continue", "stop"]
		},
		"dataKind": {
			"acceptReporters": false,
			"items": ["map", "sequence"]
		}
	},
	blocks: [
		{
			"opcode": "buildData",
			"blockType": "LOOP",
			"text": "build [KIND] [NAME]",
			"description": "Builds a map or a sequence from the blocks inside.",
			"arguments": {
				"KIND": {
					"type": "STRING",
					"defaultValue": "map",
					"menu": "dataKind"
				},
				"NAME": {
					"type": "STRING",
					"defaultValue": "data"
				}
			}
		},
		{
			"opcode": "nestEntry",
			"blockType": "LOOP",
			"text": "key [KEY] holds a [KIND]",
			"description": "Sets a key of the surrounding map to a map or a sequence built from the blocks inside.",
			"arguments": {
				"KEY": {
					"type": "STRING",
					"defaultValue": "readings"
				},
				"KIND": {
					"type": "STRING",
					"defaultValue": "sequence",
					"menu": "dataKind"
				}
			}
		},
		{
			"opcode": "setEntry",
			"blockType": "COMMAND",
			"text": "set key [KEY] to [VALUE]",
			"description": "Sets a key of the surrounding map to a string, or to the value of a reporter block.",
			"arguments": {
				"KEY": {
					"type": "STRING",
					"defaultValue": "name"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "sensor"
				}
			}
		},
		{
			"opcode": "nestItem",
			"blockType": "LOOP",
			"text": "add a [KIND]",
			"description": "Adds a map or a sequence built from the blocks inside to the surrounding sequence.",
			"arguments": { "KIND": {
				"type": "STRING",
				"defaultValue": "map",
				"menu": "dataKind"
			} }
		},
		{
			"opcode": "addItem",
			"blockType": "COMMAND",
			"text": "add item [VALUE]",
			"description": "Adds a string, or the value of a reporter block, to the surrounding sequence.",
			"arguments": { "VALUE": {
				"type": "STRING",
				"defaultValue": "apple"
			} }
		},
		{
			"opcode": "builtData",
			"blockType": "REPORTER",
			"text": "data [NAME]",
			"description": "Returns data that was built before, to render, to validate, or to place in other data.",
			"arguments": { "NAME": {
				"type": "STRING",
				"defaultValue": "data"
			} }
		},
		{
			"opcode": "string",
			"blockType": "REPORTER",
			"text": "string [VALUE]",
			"description": "Creates a string value.",
			"arguments": { "VALUE": {
				"type": "STRING",
				"defaultValue": "sensor"
			} }
		},
		{
			"opcode": "number",
			"blockType": "REPORTER",
			"text": "number [VALUE] [ON_ERROR]",
			"description": "Creates a finite number value. Any other input, including an empty one, is an error.",
			"arguments": {
				"VALUE": {
					"type": "NUMBER",
					"defaultValue": 21
				},
				"ON_ERROR": {
					"type": "STRING",
					"defaultValue": "continue",
					"menu": "failureMode"
				}
			}
		},
		{
			"opcode": "boolean",
			"blockType": "REPORTER",
			"text": "boolean [VALUE]",
			"description": "Creates a boolean value.",
			"arguments": { "VALUE": {
				"type": "BOOLEAN",
				"defaultValue": true
			} }
		},
		{
			"opcode": "nullValue",
			"blockType": "REPORTER",
			"text": "null",
			"description": "Creates a null value.",
			"arguments": {}
		},
		{
			"opcode": "pair",
			"blockType": "REPORTER",
			"text": "pair key [KEY] value [VALUE]",
			"description": "Creates a map key/value pair.",
			"arguments": {
				"KEY": {
					"type": "STRING",
					"defaultValue": "temperature"
				},
				"VALUE": {
					"type": "STRING",
					"defaultValue": "21"
				}
			}
		},
		{
			"opcode": "map",
			"blockType": "REPORTER",
			"text": "map [ENTRIES]",
			"description": "Creates an object/map from pair fragments.",
			"arguments": { "ENTRIES": {
				"type": "STRING",
				"defaultValue": ""
			} }
		},
		{
			"opcode": "sequence",
			"blockType": "REPORTER",
			"text": "sequence [ITEMS]",
			"description": "Creates an array/sequence from item fragments.",
			"arguments": { "ITEMS": {
				"type": "STRING",
				"defaultValue": ""
			} }
		},
		{
			"opcode": "concat",
			"blockType": "REPORTER",
			"text": "[LEFT] followed by [RIGHT]",
			"description": "Combines fragments without mutating either input.",
			"arguments": {
				"LEFT": {
					"type": "STRING",
					"defaultValue": ""
				},
				"RIGHT": {
					"type": "STRING",
					"defaultValue": ""
				}
			}
		},
		{
			"opcode": "renderYaml",
			"blockType": "REPORTER",
			"text": "render YAML [FRAGMENT]",
			"description": "Renders a fragment to YAML text.",
			"arguments": { "FRAGMENT": {
				"type": "STRING",
				"defaultValue": ""
			} }
		},
		{
			"opcode": "renderJson",
			"blockType": "REPORTER",
			"text": "render JSON [FRAGMENT]",
			"description": "Renders a fragment to formatted JSON text.",
			"arguments": { "FRAGMENT": {
				"type": "STRING",
				"defaultValue": ""
			} }
		},
		{
			"opcode": "validateSchema",
			"blockType": "REPORTER",
			"text": "validate JSON Schema [SCHEMA] data [FRAGMENT]",
			"description": "Returns JSON Schema validation details for the built data.",
			"arguments": {
				"SCHEMA": {
					"type": "STRING",
					"defaultValue": "{\"type\":\"object\",\"required\":[\"temperature\"]}"
				},
				"FRAGMENT": {
					"type": "STRING",
					"defaultValue": ""
				}
			}
		},
		{
			"opcode": "isValidSchema",
			"blockType": "BOOLEAN",
			"text": "JSON Schema [SCHEMA] accepts data [FRAGMENT]?",
			"description": "Reports whether the built data passes JSON Schema validation.",
			"arguments": {
				"SCHEMA": {
					"type": "STRING",
					"defaultValue": "{\"type\":\"object\",\"required\":[\"temperature\"]}"
				},
				"FRAGMENT": {
					"type": "STRING",
					"defaultValue": ""
				}
			}
		},
		{
			"opcode": "parseText",
			"blockType": "REPORTER",
			"text": "parse [TEXT] as [FORMAT]",
			"description": "Safely parses the provided YAML or JSON text into a fragment.",
			"arguments": {
				"TEXT": {
					"type": "STRING",
					"defaultValue": "name: sensor"
				},
				"FORMAT": {
					"type": "STRING",
					"defaultValue": "auto",
					"menu": "parseFormat"
				}
			}
		},
		{
			"opcode": "lastParseSucceeded",
			"blockType": "BOOLEAN",
			"text": "last parse succeeded?",
			"description": "Reports whether the most recent parse operation succeeded.",
			"arguments": {}
		},
		{
			"opcode": "lastParseFormat",
			"blockType": "REPORTER",
			"text": "last parse format",
			"description": "Reports the format selected by the most recent parse operation.",
			"arguments": {}
		},
		{
			"opcode": "lastParseDiagnostic",
			"blockType": "REPORTER",
			"text": "last parse diagnostic",
			"description": "Reports the code, location, and message for the most recent parse failure.",
			"arguments": {}
		},
		{
			"opcode": "lastParseLine",
			"blockType": "REPORTER",
			"text": "last parse error line",
			"description": "Reports the one-based line of the most recent parse failure, or zero when unavailable.",
			"arguments": {}
		},
		{
			"opcode": "lastParseColumn",
			"blockType": "REPORTER",
			"text": "last parse error column",
			"description": "Reports the one-based column of the most recent parse failure, or zero when unavailable.",
			"arguments": {}
		},
		{
			"opcode": "lastError",
			"blockType": "REPORTER",
			"text": "last YAML/JSON build error",
			"description": "Reports why the most recently built, rendered, or validated data failed, starting with a stable error code, or an empty string when it succeeded.",
			"arguments": {}
		}
	]
};
var SERIALIZED_PREFIX = "turbowarp-yaml-json:v1:";
/** Stands for data that could not be built. Blocks that receive it return it, never a value made of it. */
var ERROR_PREFIX = `${SERIALIZED_PREFIX}{"kind":"error",`;
var NUMBER_OPCODE = `${extensionConfig.id}_number`;
var blockDefinitions = block_definitions_default.blocks;
/** Blocks that build a tree follow the running script, which a sandboxed extension cannot see. */
var treeOpcodes = /* @__PURE__ */ new Set([
	"buildData",
	"nestEntry",
	"setEntry",
	"nestItem",
	"addItem",
	"builtData"
]);
var KIND_MENU = "dataKind";
var menuDefinitions = block_definitions_default.menus;
var YamlJsonExtension = class {
	constructor(scratch) {
		this.scratch = scratch;
		this.palette = createPalette(extensionConfig.id, PALETTE);
		this.buildError = "";
		this.trees = /* @__PURE__ */ new WeakMap();
		this.builtByThread = /* @__PURE__ */ new WeakMap();
		this.built = /* @__PURE__ */ new Map();
		this.hidesDefaultFailureMode = false;
		this.disposed = false;
		this.failureModesChecked = /* @__PURE__ */ new WeakSet();
		this.lastParse = {
			success: false,
			format: "",
			diagnostic: null
		};
		this.clearFailures = () => {
			this.buildError = "";
			this.notice?.clear();
		};
		this.addMissingFailureModes = () => {
			addMissingFailureModes(this.scratch.vm?.runtime?.targets ?? [], NUMBER_OPCODE, this.failureModesChecked);
		};
		this.onProjectLoaded = () => {
			this.clearFailures();
			this.addMissingFailureModes();
		};
		this.fixedInputs = fixedInputRegistration(scratch, (text) => this.failureText(text));
		const runtime = scratch.vm?.runtime;
		runtime?.on?.("PROJECT_START", this.clearFailures);
		runtime?.on?.("PROJECT_LOADED", this.onProjectLoaded);
		runtime?.on?.("PROJECT_CHANGED", this.addMissingFailureModes);
		this.addMissingFailureModes();
		this.connectEditor();
	}
	dispose() {
		this.disposed = true;
		this.fixedInputs.dispose();
		const runtime = this.scratch.vm?.runtime;
		runtime?.off?.("PROJECT_START", this.clearFailures);
		runtime?.off?.("PROJECT_LOADED", this.onProjectLoaded);
		runtime?.off?.("PROJECT_CHANGED", this.addMissingFailureModes);
		this.clearFailures();
	}
	getInfo() {
		const visible = blockDefinitions.filter((block) => this.scratch.extensions?.unsandboxed || !treeOpcodes.has(block.opcode));
		this.fixedInputs.ensure(visible.map((block) => `${extensionConfig.id}_${block.opcode}`));
		return {
			id: extensionConfig.id,
			name: this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			blocks: this.palette.arrange(this.paletteHost(), visible.map((block) => this.toScratchBlock(block))),
			menus: Object.fromEntries(Object.entries(menuDefinitions).filter(([id]) => this.scratch.extensions?.unsandboxed || id !== KIND_MENU).map(([id, menu]) => [id, {
				acceptReporters: menu.acceptReporters,
				items: id === "failureMode" ? menu.items.map((value) => ({
					text: this.failureText(failureModeText[value]),
					value
				})) : id === KIND_MENU && isJapanese(this.scratch.translate) ? menu.items.map((value) => ({
					text: japaneseKinds[value] ?? value,
					value
				})) : menu.items.map((item) => this.scratch.translate(item))
			}]))
		};
	}
	/** The button under the blocks. */
	toggleMoreBlocks() {
		this.palette.toggleMore(this.scratch.vm?.extensionManager);
	}
	buildData(args, util) {
		this.nest(util, (tree) => tree.openRoot(this.kind(args.KIND)), (tree) => {
			const data = tree.closeRoot();
			this.keep(util, args.NAME, typeof data === "string" ? data : encode(data));
		});
	}
	nestEntry(args, util) {
		this.nest(util, (tree) => tree.openEntry(this.scratch.Cast.toString(args.KEY), this.kind(args.KIND)), (tree, depth) => tree.closeTo(depth));
	}
	nestItem(args, util) {
		this.nest(util, (tree) => tree.openItem(this.kind(args.KIND)), (tree, depth) => tree.closeTo(depth));
	}
	setEntry(args, util) {
		this.build([args.KEY, args.VALUE], util, () => this.treeOf(util).setEntry(this.scratch.Cast.toString(args.KEY), decodeOrString(this.scratch, args.VALUE)), (error) => this.treeOf(util).fail(error, "map"));
	}
	addItem(args, util) {
		this.build([args.VALUE], util, () => this.treeOf(util).addItem(decodeOrString(this.scratch, args.VALUE)), (error) => this.treeOf(util).fail(error, "sequence"));
	}
	builtData(args, util) {
		const name = this.scratch.Cast.toString(args.NAME);
		return this.builtByThread.get(util.thread)?.get(name) ?? this.built.get(name) ?? encodeError(`DATA_NOT_BUILT: No data named ${JSON.stringify(name)} has been built.`);
	}
	string(args, util) {
		return this.build([args.VALUE], util, () => encode(stringValue(this.scratch.Cast.toString(args.VALUE))), (error) => error);
	}
	number(args, util) {
		return this.build([args.VALUE], util, () => {
			const number = readNumber(args.VALUE);
			if (typeof number === "number") return encode(numberValue(number));
			this.reportFailure(number.code, number.text, args.ON_ERROR === "stop", util);
			return encodeError(number.text);
		}, (error) => error);
	}
	boolean(args, util) {
		return this.build([args.VALUE], util, () => encode(booleanValue(this.scratch.Cast.toBoolean(args.VALUE))), (error) => error);
	}
	nullValue(_args, util) {
		return this.build([], util, () => encode(nullValue()), (error) => error);
	}
	pair(args, util) {
		return this.build([args.KEY, args.VALUE], util, () => encode(pair(this.scratch.Cast.toString(args.KEY), decodeOrString(this.scratch, args.VALUE))), (error) => error);
	}
	map(args, util) {
		return this.build([args.ENTRIES], util, () => encode(map(decodeOrString(this.scratch, args.ENTRIES, true))), (error) => error);
	}
	sequence(args, util) {
		return this.build([args.ITEMS], util, () => encode(sequence(decodeOrString(this.scratch, args.ITEMS, true))), (error) => error);
	}
	concat(args, util) {
		return this.build([args.LEFT, args.RIGHT], util, () => encode(concat(decodeOrString(this.scratch, args.LEFT, true), decodeOrString(this.scratch, args.RIGHT, true))), (error) => error);
	}
	renderYaml(args, util) {
		return this.build([args.FRAGMENT], util, () => renderYaml(decodeOrString(this.scratch, args.FRAGMENT, true)), () => "");
	}
	renderJson(args, util) {
		return this.build([args.FRAGMENT], util, () => renderJson(decodeOrString(this.scratch, args.FRAGMENT, true)), () => "");
	}
	validateSchema(args, util) {
		return this.build([args.FRAGMENT], util, () => formatValidationResult(validateWithJsonSchema(this.scratch.Cast.toString(args.SCHEMA), decodeOrString(this.scratch, args.FRAGMENT, true))), errorText);
	}
	isValidSchema(args, util) {
		return this.build([args.FRAGMENT], util, () => validateWithJsonSchema(this.scratch.Cast.toString(args.SCHEMA), decodeOrString(this.scratch, args.FRAGMENT, true)).valid, () => false);
	}
	parseText(args) {
		const result = parseData(this.scratch.Cast.toString(args.TEXT), normalizeParseFormat(this.scratch.Cast.toString(args.FORMAT)));
		this.lastParse = {
			success: result.success,
			format: result.format,
			diagnostic: result.diagnostic
		};
		return result.success ? encode(result.fragment) : "";
	}
	lastParseSucceeded() {
		return this.lastParse.success;
	}
	lastParseFormat() {
		return this.lastParse.format;
	}
	lastParseDiagnostic() {
		const diagnostic = this.lastParse.diagnostic;
		if (diagnostic === null) return "";
		const location = diagnostic.line > 0 ? ` at line ${diagnostic.line}, column ${diagnostic.column}` : "";
		return `[${diagnostic.code}]${location}: ${diagnostic.message}`;
	}
	lastParseLine() {
		return this.lastParse.diagnostic?.line ?? 0;
	}
	lastParseColumn() {
		return this.lastParse.diagnostic?.column ?? 0;
	}
	lastError() {
		return this.buildError;
	}
	/** Runs twice for each use of a C-shaped block: before the blocks inside, and after them. */
	nest(util, open, close) {
		const tree = this.treeOf(util);
		const depth = util.stackFrame.dataDepth;
		if (typeof depth === "number") {
			delete util.stackFrame.dataDepth;
			close(tree, depth);
			return;
		}
		const before = tree.depth;
		open(tree);
		util.stackFrame.dataDepth = before;
		util.startBranch(1, "immediate");
	}
	treeOf(util) {
		const tree = this.trees.get(util.thread) ?? new DataTree();
		this.trees.set(util.thread, tree);
		return tree;
	}
	keep(util, name, data) {
		const key = this.scratch.Cast.toString(name);
		const own = this.builtByThread.get(util.thread) ?? /* @__PURE__ */ new Map();
		this.builtByThread.set(util.thread, own.set(key, data));
		this.built.set(key, data);
	}
	kind(value) {
		const kind = this.scratch.Cast.toString(value);
		if (kind === "map" || kind === "sequence") return kind;
		throw new TypeError(`Data must be a map or a sequence, not ${kind}.`);
	}
	/**
	* Runs a block unless an input already stands for an error, which then stays the reported cause.
	* A stage monitor reads its block all the time, so it neither reports nor clears errors.
	*/
	build(inputs, util, run, failed) {
		const error = inputs.map((input) => this.scratch.Cast.toString(input)).find(isError);
		if (!isMonitor(util)) this.buildError = error === void 0 ? "" : errorText(error);
		return error === void 0 ? run() : failed(error);
	}
	reportFailure(code, text, stop, util) {
		if (isMonitor(util)) return;
		const runtime = this.scratch.vm?.runtime;
		if (stop && catchesErrors(runtime, util?.thread)) throw Object.assign(new Error(text), { code });
		this.buildError = text;
		if (!util?.thread) return;
		const blockId = runningBlockId(util.thread);
		if (stop) runtime?.sequencer?.retireThread(util.thread);
		if (!this.notice) return;
		const sprite = util.target.getName?.();
		const isNew = this.notice.show(`${blockId ?? ""}/${code}`, sprite ? `${sprite}: ${text}` : text);
		if (!blockId || !(isNew || util.thread.stackClick)) return;
		try {
			runtime?.visualReport?.(util.target, blockId, text);
		} catch {}
	}
	failureText(text) {
		const { translate } = this.scratch;
		return (isJapanese(translate) ? failureJapanese[text] : void 0) ?? translate(text);
	}
	/** Runs once the editor has its Blockly. Nothing here is needed to run a project. */
	connectEditor() {
		this.scratch.gui?.getBlockly?.().then((blockly) => {
			if (this.disposed) return;
			if (typeof document !== "undefined") this.notice = createFailureNotice(document, {
				title: this.failureText("YAML/JSON: a block failed"),
				close: this.failureText("Close")
			});
			const editors = this.scratch.gui?.blockEditors;
			if (editors?.apiVersion !== 1 || typeof editors.registerFixedInputEditor !== "function") return;
			this.hidesDefaultFailureMode = registerHideDefault(blockly);
			if (!this.hidesDefaultFailureMode) return;
			this.scratch.vm?.extensionManager?.refreshBlocks?.(extensionConfig.id)?.catch(() => void 0);
		}).catch(() => void 0);
	}
	/** A sandboxed extension cannot refresh its palette, so it has no button and shows every block. */
	paletteHost() {
		const { BlockType, translate, extensions } = this.scratch;
		if (extensions?.unsandboxed) return {
			BlockType,
			translate
		};
		const { LABEL } = BlockType;
		return {
			BlockType: LABEL === void 0 ? {} : { LABEL },
			translate
		};
	}
	toScratchBlock(block) {
		return {
			opcode: block.opcode,
			...block.opcode === "number" && this.hidesDefaultFailureMode ? { extensions: [HIDE_DEFAULT_EXTENSION] } : {},
			blockType: this.scratch.BlockType[block.blockType],
			text: (isJapanese(this.scratch.translate) ? japaneseLabels[block.opcode] : void 0) ?? this.scratch.translate(block.text),
			...block.blockType === "LOOP" ? { branchIconURI: null } : {},
			arguments: Object.fromEntries(Object.entries(block.arguments).map(([name, argument]) => [name, {
				type: this.scratch.ArgumentType[argument.type],
				defaultValue: argument.defaultValue,
				...argument.menu === void 0 ? {} : { menu: argument.menu }
			}]))
		};
	}
};
function encodeError(text) {
	return `${ERROR_PREFIX}"text":${JSON.stringify(text)}}`;
}
var isError = (value) => value.startsWith(ERROR_PREFIX);
function errorText(error) {
	try {
		return String(JSON.parse(error.slice(23)).text);
	} catch {
		return "INVALID_NUMBER: Expected a finite number.";
	}
}
var isMonitor = (util) => (util?.thread)?.updateMonitor === true;
/** In the interpreter peekStack() names the enclosing command, and frame.op the reporter being run. */
function runningBlockId(running) {
	const thread = running;
	return (thread.isCompiled ? void 0 : thread.peekStackFrame?.()?.op?.id) || thread.peekStack?.();
}
function normalizeParseFormat(value) {
	const normalized = value.trim().toLowerCase();
	if (normalized === "json" || normalized === "yaml") return normalized;
	return "auto";
}
function encode(fragment) {
	return `${SERIALIZED_PREFIX}${JSON.stringify(fragment)}`;
}
function decodeOrString(scratch, value, blankAsEmpty = false) {
	const raw = scratch.Cast.toString(value);
	if (blankAsEmpty && raw.length === 0) return { kind: "empty" };
	if (!raw.startsWith(SERIALIZED_PREFIX)) return stringValue(raw);
	return parseFragment(raw.slice(23));
}
function parseFragment(json) {
	const parsed = JSON.parse(json);
	if (!isFragment(parsed)) throw new TypeError("Invalid serialized YAML/JSON fragment.");
	return parsed;
}
function isFragment(value) {
	if (typeof value !== "object" || value === null) return false;
	const record = value;
	if (record.kind === "empty") return true;
	if (record.kind === "scalar") return isScalarValue(record.value);
	if (record.kind === "pair") return typeof record.key === "string" && isFragment(record.value);
	if (record.kind === "map") return Array.isArray(record.entries) && record.entries.every(isPairFragment);
	if (record.kind === "sequence") return Array.isArray(record.items) && record.items.every(isFragment);
	if (record.kind === "concat") return Array.isArray(record.children) && record.children.every(isFragment);
	return false;
}
function isPairFragment(value) {
	return isFragment(value) && value.kind === "pair";
}
function isScalarValue(value) {
	return value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
}
/** Static contract: importing this entry never creates or registers an extension. */
var bundleModuleMetadata = Object.freeze({
	formatVersion: 1,
	id: extensionConfig.id,
	unsandboxed: extensionConfig.unsandboxed
});
/** The caller supplies the member host and owns registration and lifetime. */
function createExtension(scratch) {
	return new YamlJsonExtension(scratch);
}
export { bundleModuleMetadata, createExtension };
