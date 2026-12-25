//#region src/wasm-loader.ts
/** Base error class for all Voikko errors. */
var VoikkoError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "VoikkoError";
	}
};
/** Thrown when WASM module loading or initialization fails. */
var WasmLoadError = class extends VoikkoError {
	constructor(message, options) {
		super(message);
		this.name = "WasmLoadError";
		if (options?.cause) this.cause = options.cause;
	}
};
/** Thrown when dictionary files cannot be loaded. */
var DictionaryLoadError = class extends VoikkoError {
	fileName;
	constructor(fileName, message, options) {
		super(message);
		this.name = "DictionaryLoadError";
		this.fileName = fileName;
		if (options?.cause) this.cause = options.cause;
	}
};
/** Dictionary files required for initialization (missing = fatal error) */
const REQUIRED_DICT_FILES = ["index.txt", "mor.vfst"];
/** Dictionary files that are optional (missing = silently skipped) */
const OPTIONAL_DICT_FILES = ["autocorr.vfst"];
const CDN_BASE = `https://unpkg.com/@yongsk0066/voikko@0.4.0`;
function isNode() {
	return typeof globalThis.window === "undefined" && typeof globalThis.document === "undefined";
}
let cachedInit = null;
/**
* Load and initialize the Rust WASM module. Cached after first call.
* If initialization fails, the cache is cleared so the next call retries.
*
* - Node.js: reads WASM binary from disk (bundled in package)
* - Browser: fetches from wasmUrl option, or unpkg CDN by default
*/
function loadWasm(options = {}) {
	if (!cachedInit) cachedInit = (async () => {
		const wasm = await import("../wasm/voikko_wasm.js");
		if (isNode()) {
			const { readFile } = await import("node:fs/promises");
			const { fileURLToPath } = await import("node:url");
			const { dirname, join } = await import("node:path");
			const wasmBytes = await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "wasm", "voikko_wasm_bg.wasm"));
			await wasm.default(wasmBytes);
		} else {
			const wasmUrl = options.wasmUrl ?? `${CDN_BASE}/wasm/voikko_wasm_bg.wasm`;
			await wasm.default(wasmUrl);
		}
		return wasm;
	})().catch((e) => {
		cachedInit = null;
		throw new WasmLoadError(`Failed to load WASM module: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
	});
	return cachedInit;
}
const cachedDicts = /* @__PURE__ */ new Map();
/**
* Load dictionary files from the appropriate source.
* Results are cached by source identifier.
*
* Resolution order:
*   1. options.dictionaryUrl / options.dictionaryPath (explicit)
*   2. Node.js → bundled dictionary shipped with the npm package
*   3. Browser → unpkg CDN
*/
async function loadDict(options) {
	let cacheKey;
	if (options.dictionaryUrl) cacheKey = options.dictionaryUrl;
	else if (options.dictionaryPath) cacheKey = options.dictionaryPath;
	else if (isNode()) cacheKey = "__bundled__";
	else cacheKey = "__cdn__";
	const cached = cachedDicts.get(cacheKey);
	if (cached) return cached;
	const promise = loadDictImpl(options).catch((e) => {
		cachedDicts.delete(cacheKey);
		throw e;
	});
	cachedDicts.set(cacheKey, promise);
	return promise;
}
async function loadDictImpl(options) {
	if (options.dictionaryUrl) return fetchDict(options.dictionaryUrl);
	if (options.dictionaryPath) return readDict(options.dictionaryPath);
	if (isNode()) {
		const { fileURLToPath } = await import("node:url");
		const { dirname, join } = await import("node:path");
		return readDict(join(dirname(fileURLToPath(import.meta.url)), "..", "dict"));
	}
	return fetchDictFlat(`${CDN_BASE}/dict`);
}
/**
* Fetch dictionary files from a V5 structured URL (browser).
* Expects: {base}/5/mor-standard/{file}
*/
async function fetchDict(baseUrl) {
	const base = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
	return fetchFiles((name) => `${base}5/mor-standard/${name}`);
}
/**
* Fetch dictionary files from a flat URL (browser, CDN).
* Expects: {base}/{file}
*/
async function fetchDictFlat(baseUrl) {
	const base = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
	return fetchFiles((name) => `${base}${name}`);
}
/** Shared fetch logic for both V5 and flat URL layouts. */
async function fetchFiles(urlFor) {
	const map = /* @__PURE__ */ new Map();
	await Promise.all(REQUIRED_DICT_FILES.map(async (name) => {
		const url = urlFor(name);
		try {
			const response = await fetch(url);
			if (!response.ok) throw new DictionaryLoadError(name, `Failed to fetch required dictionary file "${name}": ${response.status} ${response.statusText}. Check dictionaryUrl or ensure CDN is accessible`, { cause: /* @__PURE__ */ new Error(`HTTP ${response.status} for ${url}`) });
			map.set(name, new Uint8Array(await response.arrayBuffer()));
		} catch (e) {
			if (e instanceof DictionaryLoadError) throw e;
			throw new DictionaryLoadError(name, `Failed to fetch required dictionary file "${name}". Check dictionaryUrl or ensure CDN is accessible`, { cause: e });
		}
	}));
	const warnings = [];
	await Promise.all(OPTIONAL_DICT_FILES.map(async (name) => {
		try {
			const response = await fetch(urlFor(name));
			if (response.ok) map.set(name, new Uint8Array(await response.arrayBuffer()));
			else if (response.status !== 404) warnings.push(`Optional dictionary file "${name}": ${response.status} ${response.statusText}`);
		} catch (e) {
			warnings.push(`Optional dictionary file "${name}": ${e instanceof Error ? e.message : String(e)}`);
		}
	}));
	if (warnings.length > 0) console.warn(`[voikko] ${warnings.length} optional file(s) failed:\n  ${warnings.join("\n  ")}`);
	return map;
}
/**
* Read dictionary files from local filesystem (Node.js).
* Supports both flat layout ({path}/index.txt) and V5 structure ({path}/5/mor-standard/).
*/
async function readDict(dirPath) {
	const { readFile, access } = await import("node:fs/promises");
	const { join } = await import("node:path");
	const flatFile = join(dirPath, REQUIRED_DICT_FILES[0]);
	let dictDir;
	try {
		await access(flatFile);
		dictDir = dirPath;
	} catch {
		dictDir = join(dirPath, "5", "mor-standard");
	}
	const map = /* @__PURE__ */ new Map();
	await Promise.all(REQUIRED_DICT_FILES.map(async (name) => {
		const filePath = join(dictDir, name);
		try {
			const data = await readFile(filePath);
			map.set(name, new Uint8Array(data));
		} catch (e) {
			throw new DictionaryLoadError(name, `Failed to read required dictionary file "${name}" from ${dictDir}. Check dictionaryPath or ensure bundled dictionary exists`, { cause: e });
		}
	}));
	const warnings = [];
	await Promise.all(OPTIONAL_DICT_FILES.map(async (name) => {
		try {
			const data = await readFile(join(dictDir, name));
			map.set(name, new Uint8Array(data));
		} catch (e) {
			if (e?.code !== "ENOENT") warnings.push(`Optional dictionary file "${name}": ${e instanceof Error ? e.message : String(e)}`);
		}
	}));
	if (warnings.length > 0) console.warn(`[voikko] ${warnings.length} optional file(s) failed:\n  ${warnings.join("\n  ")}`);
	return map;
}

//#endregion
//#region src/index.ts
const TOKEN_TYPE_MAP = {
	Word: "WORD",
	Punctuation: "PUNCTUATION",
	Whitespace: "WHITESPACE",
	Unknown: "UNKNOWN",
	None: "NONE"
};
const SENTENCE_TYPE_MAP = {
	Probable: "PROBABLE",
	Possible: "POSSIBLE",
	None: "NONE",
	NoStart: "NO_START"
};
/**
* Finnish language NLP toolkit powered by Rust WASM.
*
* Provides spell checking, suggestions, hyphenation, grammar checking,
* morphological analysis, tokenization, and sentence detection.
*
* @example
* ```typescript
* // Zero-config — works in both Node.js and Browser
* const voikko = await Voikko.init();
* voikko.spell('koira');    // true
* voikko.suggest('koirra'); // ['koira', ...]
* voikko.terminate();
* ```
*/
var Voikko = class Voikko {
	#handle;
	#terminated = false;
	constructor(handle) {
		this.#handle = handle;
	}
	/** Throw if this instance has been terminated. */
	ensureActive() {
		if (this.#terminated) throw new Error("Cannot use Voikko instance after terminate() has been called");
	}
	/**
	* Initialize a Voikko instance for the given language.
	*
	* Pipeline: loadWasm ∥ loadDict → new WasmVoikko(morData, autocorrData)
	* WASM module is cached after first call.
	*
	* @param language - BCP 47 language tag (default: 'fi')
	* @param options - Dictionary loading options
	*/
	static async init(language = "fi", options = {}) {
		const [{ WasmVoikko }, dict] = await Promise.all([loadWasm(options), loadDict(options)]);
		const morData = dict.get("mor.vfst");
		if (!morData) throw new Error("Voikko: mor.vfst not found in dictionary files");
		return new Voikko(new WasmVoikko(morData, dict.get("autocorr.vfst") ?? null));
	}
	/** Release all resources. Safe to call multiple times (no-op after first). */
	terminate() {
		if (this.#terminated) return;
		this.#handle.terminate();
		this.#handle = null;
		this.#terminated = true;
	}
	/** Check spelling. Returns true if the word is correct. */
	spell(word) {
		this.ensureActive();
		return this.#handle.spell(word);
	}
	/** Get spelling suggestions for a (misspelled) word. */
	suggest(word) {
		this.ensureActive();
		return this.#handle.suggest(word);
	}
	/**
	* Check text for grammar errors.
	* Accepts multiple paragraphs separated by newline characters.
	*
	* Paragraphs are delimited by `\n` (or `\r\n`). Each paragraph is checked
	* independently and error positions are adjusted to the original text offsets.
	*/
	grammarErrors(text) {
		this.ensureActive();
		return this.#handle.grammarErrorsFromText(text).map((e) => ({
			errorCode: e.errorCode,
			startPos: e.startPos,
			errorLen: e.errorLen,
			suggestions: e.suggestions,
			shortDescription: e.shortDescription
		}));
	}
	/** Morphological analysis of a word. */
	analyze(word) {
		this.ensureActive();
		return this.#handle.analyze(word);
	}
	/** Split text into tokens. */
	tokens(text) {
		this.ensureActive();
		return this.#handle.tokens(text).map((t) => ({
			type: TOKEN_TYPE_MAP[t.tokenType] ?? "UNKNOWN",
			text: t.text
		}));
	}
	/** Split text into sentences. */
	sentences(text) {
		this.ensureActive();
		const raw = this.#handle.sentences(text);
		const result = [];
		let pos = 0;
		for (const s of raw) {
			const sentenceText = text.substring(pos, pos + s.sentenceLen);
			result.push({
				text: sentenceText,
				nextStartType: SENTENCE_TYPE_MAP[s.sentenceType] ?? "NONE"
			});
			pos += s.sentenceLen;
		}
		return result;
	}
	/**
	* Get the hyphenation pattern for a word.
	* ' ' = no hyphenation, '-' = hyphenation point (preserved),
	* '=' = hyphenation point (replaced by hyphen).
	*/
	getHyphenationPattern(word) {
		this.ensureActive();
		return this.#handle.hyphenate(word);
	}
	/**
	* Hyphenate a word with the given separator.
	* @param separator - Character(s) to insert at hyphenation points (default: '-')
	* @param allowContextChanges - If true, handle context-sensitive hyphens (default: true)
	*/
	hyphenate(word, separator = "-", allowContextChanges = true) {
		this.ensureActive();
		return this.#handle.insertHyphens(word, separator, allowContextChanges);
	}
	/** Get possible values for an enumerated morphological attribute. */
	attributeValues(attributeName) {
		this.ensureActive();
		return this.#handle.attributeValues(attributeName) ?? null;
	}
	/** Ignore dot at the end of a word. Default: false */
	setIgnoreDot(value) {
		this.ensureActive();
		this.#handle.setIgnoreDot(value);
	}
	/** Ignore words containing numbers. Default: false */
	setIgnoreNumbers(value) {
		this.ensureActive();
		this.#handle.setIgnoreNumbers(value);
	}
	/** Accept words written entirely in uppercase without checking. Default: false */
	setIgnoreUppercase(value) {
		this.ensureActive();
		this.#handle.setIgnoreUppercase(value);
	}
	/** Accept words when the first letter is uppercase. Default: true */
	setAcceptFirstUppercase(value) {
		this.ensureActive();
		this.#handle.setAcceptFirstUppercase(value);
	}
	/** Accept words when all letters are uppercase (still checked). Default: true */
	setAcceptAllUppercase(value) {
		this.ensureActive();
		this.#handle.setAcceptAllUppercase(value);
	}
	/** Ignore non-words such as URLs and email addresses. Default: true */
	setIgnoreNonwords(value) {
		this.ensureActive();
		this.#handle.setIgnoreNonwords(value);
	}
	/** Allow some extra hyphens in words. Default: false */
	setAcceptExtraHyphens(value) {
		this.ensureActive();
		this.#handle.setAcceptExtraHyphens(value);
	}
	/** Accept missing hyphens at word boundaries. Default: false */
	setAcceptMissingHyphens(value) {
		this.ensureActive();
		this.#handle.setAcceptMissingHyphens(value);
	}
	/** Accept incomplete sentences in titles/headings. Default: false */
	setAcceptTitlesInGc(value) {
		this.ensureActive();
		this.#handle.setAcceptTitlesInGc(value);
	}
	/** Accept incomplete sentences at paragraph end. Default: false */
	setAcceptUnfinishedParagraphsInGc(value) {
		this.ensureActive();
		this.#handle.setAcceptUnfinishedParagraphsInGc(value);
	}
	/** Accept paragraphs valid as bulleted list items. Default: false */
	setAcceptBulletedListsInGc(value) {
		this.ensureActive();
		this.#handle.setAcceptBulletedListsInGc(value);
	}
	/** Skip ugly but correct hyphenation positions. Default: false */
	setNoUglyHyphenation(value) {
		this.ensureActive();
		this.#handle.setNoUglyHyphenation(value);
	}
	/** Hyphenate unknown words. Default: true */
	setHyphenateUnknownWords(value) {
		this.ensureActive();
		this.#handle.setHyphenateUnknownWords(value);
	}
	/** Minimum length for words that may be hyphenated. Default: 2 */
	setMinHyphenatedWordLength(value) {
		this.ensureActive();
		this.#handle.setMinHyphenatedWordLength(value);
	}
	/** Set the suggestion strategy. Default: TYPO */
	setSuggestionStrategy(strategy) {
		this.ensureActive();
		this.#handle.setOcrSuggestions(strategy === "OCR");
	}
};

//#endregion
export { DictionaryLoadError, Voikko, VoikkoError, WasmLoadError };