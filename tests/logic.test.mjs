// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Voikko } from "../site/vendor/voikko/dist/index.js";
import "../site/js/logic.js";
import "../site/js/lessons.js";

const L = globalThis.Lukija;
globalThis.window = globalThis;
(0, eval)(readFileSync(new URL("../site/data.js", import.meta.url), "utf8"));
const SENTENCES = globalThis.READER_DATA.paragraphs.flatMap((p) => p.sentences.map((s) => s.fi));
const voikko = await Voikko.init("fi", { dictionaryPath: new URL("../site/vendor/voikko/dict/", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1") });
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
test("empty text is safe", () => assert.deepEqual(L.checkWriting("", voikko), { issues: [], words: 0, correct: 0 }));
test("lessons are complete, spelled right, and answers are among the options", () => {
  assert.equal(L.LESSONS.length, 8);
  for (const l of L.LESSONS) {
    assert.ok(l.examples.length && l.exercises.length >= 3 && l.table.length > 1, l.id);
    for (const e of l.examples) assert.ok(SENTENCES.includes(e), e);
    for (const x of l.exercises) {
      if (x.options) assert.ok(x.options.includes(x.answer), x.q);
      for (const w of x.answer.match(/\p{L}+/gu)) assert.ok(voikko.spell(w), w);
    }
  }
});
