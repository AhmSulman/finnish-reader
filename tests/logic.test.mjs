// Run: node --test tests/
import { readdirSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Voikko } from "../site/vendor/voikko/dist/index.js";
import "../site/js/logic.js";
import "../site/js/lessons.js";
import "../site/js/path.js";
import "../site/js/vocabulary.js";
import "../site/js/record.js";

const L = globalThis.Lukija;
// Start Voikko before defining window, or it thinks it is in a browser and uses a CDN.
const voikko = await Voikko.init("fi", { dictionaryPath: new URL("../site/vendor/voikko/dict/", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1") });
globalThis.window = globalThis;
(0, eval)(readFileSync(new URL("../site/data.js", import.meta.url), "utf8"));
(0, eval)(readFileSync(new URL("../site/vocab.js", import.meta.url), "utf8"));
const SENTENCES = globalThis.READER_DATA.paragraphs.flatMap((p) => p.sentences.map((s) => s.fi));
const statuses = (r) => r.words.map((w) => w.status).join(" ");
const flagged = (t) => L.checkWriting(t, voikko).issues.map((i) => t.slice(i.start, i.end));

test("exact speech scores fully, ignoring case, punctuation and digits", () => {
  assert.equal(statuses(L.compareSpeech("Herään kello seitsemän.", "herään kello 7")), "got got got");
});
test("an accent is close, and close counts", () => {
  const r = L.compareSpeech("Menen kauppaan iltapäivällä.", "menen kaupan iltapaivalla");
  assert.equal(statuses(r), "got close close");
  assert.equal(r.good, 3);
});
test("a missing or unrelated word is a retry and does not shift the others", () => {
  assert.equal(statuses(L.compareSpeech("Juon kahvin hitaasti ja katson ulos.", "juon hitaasti ja katson ulos")), "got try got got got got");
  assert.equal(statuses(L.compareSpeech("Kassalla on pitkä jono.", "kassalla on musiikki jono")), "got got try got");
});
test("silence scores zero; split compounds still count", () => {
  assert.equal(L.compareSpeech("Menen kotiin.", "").good, 0);
  assert.equal(L.compareSpeech("Kirjoitan päiväkirjaa.", "kirjoitan päivä kirjaa").good, 2);
});
test("strict does not count close words", () => {
  assert.equal(L.compareSpeech("Menen kauppaan.", "menen kaupaan", "strict").good, 1);
});
test("best alternative wins even when it is not first", () => {
  const r = L.bestAttempt("Menen kotiin.", [{ transcript: "mene pois", confidence: 0.9 }, { transcript: "menen kotiin", confidence: 0.4 }], "relaxed");
  assert.equal(r.good, 2);
  assert.equal(L.confidenceLabel(r.confidence).level, "low");
});
test("confidence labels", () => {
  assert.deepEqual([0.93, 0.6, 0.2, 0, undefined].map((c) => L.confidenceLabel(c).level), ["high", "medium", "low", "none", "none"]);
  assert.equal(L.confidenceLabel(0.93).text, "Confidence: High (93%)");
});
test("wiktionary html becomes plain text and base forms are found", () => {
  const j = { fi: [{ partOfSpeech: "Noun", definitions: [{ definition: '<span class="form-of-definition">illative singular of <i><a title="kauppa">kauppa</a></i></span>' }, { definition: "" }] }] };
  assert.deepEqual(L.parseDefinitions(j), [{ pos: "Noun", defs: ["illative singular of kauppa"], base: "kauppa" }]);
  assert.equal(L.parseDefinitions({ fi: [{ definitions: [{ definition: "act of buying" }] }] })[0].base, null);
  const of = (t) => ({ definition: `<span class="form-of-definition">${t}</span>` });
  assert.equal(L.parseDefinitions({ fi: [{ definitions: [{ definition: "dog" }, of("ellipsis of koiranuinti")] }] })[0].base, null);
  assert.equal(L.parseDefinitions({ fi: [{ definitions: [of("ellipsis of koiranuinti")] }] })[0].base, null);
  assert.deepEqual(L.parseDefinitions({ en: [] }), []);
});
test("writing check finds learner mistakes", () => {
  assert.deepEqual(flagged("Minä on hyvä."), ["on"]);
  assert.deepEqual(flagged("Minä ei puhu suomea."), ["ei"]);
  assert.deepEqual(flagged("Hän menen kotiin."), ["menen"]);
  assert.deepEqual(flagged("Hän asun Turussa."), ["asun"]);
  assert.deepEqual(flagged("En puhun suomea."), ["En puhun"]);
  assert.deepEqual(flagged("Minulla on koirra."), ["koirra"]);
  assert.deepEqual(flagged("Hei!\nMinä on täällä."), ["on"]);
});
test("correct Finnish is not flagged", () => {
  for (const s of [...SENTENCES, "Minä en ole kotona.", "En ollut siellä.", "He eivät tulleet.", "Me mennään kotiin.",
    "Aino ja minä menemme kotiin.", "Hän voi tulla.", "Minä menisin sinne.", "Emme ole väsyneitä.", "Hän ei halua syödä.",
    "Menetkö sinä kotiin?", "En tiedä.", "Älä mene sinne!", "Ei se mitään."]) {
    assert.deepEqual(flagged(s), [], s);
  }
});
test("path covers every text once and every lesson, and finds the next task", () => {
  assert.deepEqual(L.STEPS.map((s) => s.text), globalThis.READER_DATA.paragraphs.map((p) => p.id));
  assert.deepEqual([...new Set(L.STEPS.map((s) => s.lesson).filter(Boolean))].sort(), L.LESSONS.map((l) => l.id).sort());
  assert.deepEqual(L.pathProgress({}), { done: 0, total: 58, next: { id: "words", done: false, extra: false, key: "b01/words", step: 0 } });
  const saved = { words: { b01: true }, read: { b01: true }, lessons: { olla: true }, written: { 10: true }, spoken: { "b01/0": true, "b01/1": true } };
  assert.equal(L.pathProgress(saved).next.key, "b02/words");
  assert.equal(L.pathProgress({ words: { b01: true }, read: { b01: true } }).next.key, "b02/words");  // extras never block
  assert.deepEqual(L.stepTasks(L.STEPS[0], saved).filter((t) => t.extra).map((t) => t.done), [true, true, true]);
  assert.deepEqual([1, 2].map((n) => globalThis.READER_DATA.paragraphs.filter((p) => p.level === n).length), [12, 17]);
  assert.equal(L.pathProgress({ ...saved, ticks: { "b01/read": false } }).next.key, "b01/read")
  assert.ok(L.STEPS.every((s) => L.PROMPTS === undefined || L.PROMPTS[s.prompt]));;
});
const LOG = [
  { at: "2026-12-24T10:00:00.000Z", type: "exercise", correct: true }, { at: "2026-12-24T10:01:00.000Z", type: "exercise", correct: false },
  { at: "2026-12-26T10:00:00.000Z", type: "speaking", good: 2, total: 4, confidence: 0.8 }, { at: "2026-12-26T10:01:00.000Z", type: "speaking", good: 4, total: 4, confidence: null },
];
test("record summary counts activity and ignores missing confidence", () => {
  const s = L.summarize(LOG);
  assert.deepEqual([s.daysActive, s.exerciseCorrectPercent, s.wordsUnderstoodPercent, s.averageConfidencePercent], [2, 50, 75, 80]);
  assert.equal(L.summarize([]).exerciseCorrectPercent, null);
});
test("a saved record loads back unchanged", () => {
  const state = { read: { p01: true }, draft: "Hyvää yötä", mode: "fi", idx: 2 };
  const checkpoints = [{ at: "2026-12-24T10:00:00.000Z", name: "Before", state: {} }];
  const r = L.makeRecord({ state, checkpoints, log: LOG, at: "2026-12-26T11:00:00.000Z" });
  assert.equal(r.path.steps.find((s) => s.text === "p01").tasks.read, true);
  assert.deepEqual(L.readRecord(JSON.stringify(r)), { state, checkpoints, log: LOG });
});
test("bad files are refused and unknown or wrong values dropped", () => {
  assert.throws(() => L.readRecord("nope"), /valid JSON/);
  assert.throws(() => L.readRecord('{"app":"other"}'), /Lukija record/);
  assert.throws(() => L.readRecord('{"app":"lukija","version":9,"state":{}}'), /version/);
  const r = L.readRecord('{"app":"lukija","version":1,"state":{"recognise":"yes","idx":-4,"mode":"x","draft":"ok","read":[1]},"activity":[1,{"at":"x","type":"read"}],"checkpoints":[null]}');
  assert.deepEqual(r, { state: { draft: "ok" }, checkpoints: [], log: [] });
});
test("merging logs keeps order and drops repeats", () => {
  assert.deepEqual(L.mergeByTime(LOG.slice(2), LOG, 3), LOG.slice(1));
});
test("each text lists new words that are real base forms and used in it", () => {
  for (const p of globalThis.READER_DATA.paragraphs) {
    assert.ok(p.newWords.length >= 8, p.id);
    for (const w of p.newWords) { assert.ok(w.en, w.fi); for (const x of w.fi.split(" ")) assert.ok(voikko.spell(x), x); }
  }
});
test("every word in the first ten recorded texts has a meaning, spelled as a real base form", () => {
  const words = globalThis.READER_VOCAB.topics.flatMap((t) => t.words), forms = new Set(words.flatMap((w) => w.forms || []));
  const inTexts = globalThis.READER_DATA.paragraphs.filter((p) => /^p(0|10)/.test(p.id)).flatMap((p) => p.sentences.flatMap((s) => s.tokens.filter((t) => t[1]).map((t) => t[0].toLowerCase())));
  assert.deepEqual([...new Set(inTexts)].filter((w) => !forms.has(w)), ["aino"]);  // a person's name
  for (const w of words) {
    assert.ok(w.en && !/[{}\[\]<>|]/.test(w.en), `${w.fi}: ${w.en}`);
    assert.ok(voikko.spell(w.fi), w.fi);
    assert.ok(globalThis.READER_DATA.words[w.fi.toLowerCase()], w.fi + " has no audio");
  }
});
test("flashcards come back later when known and at once when not", () => {
  const now = Date.parse("2026-12-26T10:00:00.000Z"), a = L.reviewCard(undefined, true, now);
  assert.deepEqual(a, { box: 1, due: "2026-12-27T10:00:00.000Z" });
  assert.deepEqual(L.reviewCard({ box: 5 }, true, now), { box: 5, due: "2027-01-25T10:00:00.000Z" });
  assert.deepEqual(L.reviewCard({ box: 4 }, false, now), { box: 0, due: "2026-12-26T10:00:00.000Z" });
  assert.deepEqual([undefined, { box: 0 }, { box: 2 }, { box: 3 }].map(L.wordStatus), ["New", "Learning", "Learning", "Known"]);
  const W = ["a", "b", "c", "d"].map((fi) => ({ fi }));
  const saved = { a: { box: 1, due: "2026-12-30T00:00:00Z" }, b: { box: 1, due: "2026-12-25T00:00:00Z" }, c: { box: 0, due: "2026-12-20T00:00:00Z" } };
  assert.deepEqual(L.pickCards(W, saved, now).map((w) => w.fi), ["c", "b", "d"]);
  assert.equal(L.pickCards(W, saved, now, 1).length, 1);
});
test("saved flashcards survive a reload and broken ones are dropped", () => {
  const load = (state) => L.readRecord(JSON.stringify({ app: "lukija", version: 1, state })).state;
  const good = { vocab: { koira: { box: 2, due: "2026-12-27T10:00:00.000Z" } }, myWords: [{ fi: "koira", en: "dog" }], cardSide: "en" };
  assert.deepEqual(load(good), good);
  assert.deepEqual(load({ vocab: { koira: { box: 99, due: "x" } }, myWords: [{ fi: 1 }], cardSide: "x" }), {});
});
test("the chosen voice is used only when it exists and speaks the language", () => {
  const v = (voiceURI, lang) => ({ voiceURI, lang }), all = [v("us", "en-US"), v("noora", "fi-FI"), v("selma", "fi_FI"), v("gb", "en-GB")];
  assert.equal(L.pickVoice(all, "fi-FI", "selma").voiceURI, "selma");
  assert.equal(L.pickVoice(all, "fi-FI", "").voiceURI, "noora");
  assert.equal(L.pickVoice(all, "fi-FI", "gone").voiceURI, "noora");
  assert.equal(L.pickVoice(all, "fi-FI", "gb").voiceURI, "noora");
  assert.equal(L.pickVoice([v("gb", "en-GB")], "en-US", "").voiceURI, "gb");
  assert.equal(L.pickVoice([], "fi-FI", "noora"), null);
  assert.equal(L.pickVoice([v("angelo", "fil-PH")], "fi-FI", "angelo"), null);  // Filipino
});
test("empty text is safe", () => assert.deepEqual(L.checkWriting("", voikko), { issues: [], words: 0, correct: 0 }));
test("lessons are complete, spelled right, and answers are among the options", () => {
  assert.equal(L.LESSONS.length, 14);
  for (const l of L.LESSONS) {
    assert.ok(l.examples.length && l.exercises.length >= 3 && l.table.length > 1, l.id);
    for (const e of l.examples) assert.ok(SENTENCES.includes(e), e);
    for (const x of l.exercises) {
      if (x.options) assert.ok(x.options.includes(x.answer), x.q);
      for (const w of x.answer.match(/\p{L}+/gu)) assert.ok(voikko.spell(w), w);
    }
  }
});

test("voice labels, greetings and the word of the day", () => {
  assert.equal(L.voiceLabel({ name: "Microsoft Noora Online (Natural) - Finnish (Finland)", localService: false }), "Noora (Microsoft, online)");
  assert.equal(L.voiceLabel({ name: "Microsoft Heidi - Finnish (Finland)", localService: true }), "Heidi (Microsoft)");
  assert.equal(L.voiceLabel({ name: "Satu", localService: true }), "Satu");
  assert.deepEqual([4, 5, 9, 10, 16, 17, 20, 21, 0].map((h) => L.greeting(h).sky), ["night", "morning", "morning", "day", "day", "evening", "evening", "night", "night"]);
  const items = ["a", "b", "c"], day = (d, h) => L.ofTheDay(items, new Date(2026, 11, d, h));
  assert.equal(day(26, 0), day(26, 23));
  assert.notEqual(day(26, 12), day(27, 12));
});

test("every Finnish sentence and new word has a recorded clip", () => {
  const D = globalThis.READER_DATA, files = new Set(readdirSync(new URL("../site/audio/fi", import.meta.url)));
  const has = (clip) => !!clip && files.has(clip.slice(3));
  for (const p of D.paragraphs) {
    for (const x of p.sentences) assert.ok(has(x.audio.fi), x.fi);
    for (const w of p.newWords) assert.ok(has(D.words[w.fi.toLowerCase()]), w.fi);
  }
});
