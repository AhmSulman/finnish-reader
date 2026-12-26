// Pure logic with no page access, so Node can test it (tests/logic.test.js).
(() => {
  "use strict";
  const L = (globalThis.Lukija = globalThis.Lukija || {});

  // ---------------------------------------------------------------- dictionary
  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };
  function stripHtml(html) {
    return String(html || "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]*>/g, "")
      .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
        if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
        const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      })
      .replace(/\s+/g, " ").trim();
  }

  // Wiktionary REST "definition" JSON -> [{pos, defs: [text], base}] for Finnish.
  function parseDefinitions(json) {
    return ((json && json.fi) || []).map((e) => {
      const defs = [];
      let base = null;
      for (const d of e.definitions || []) {
        const text = stripHtml(d.definition);
        if (!text) continue;
        defs.push(text);
        // Only the first sense decides: "koira" is a word itself, though a later sense is "ellipsis of koiranuinti".
        if (defs.length > 1 || /^(ellipsis|abbreviation|initialism|synonym|clipping) of/i.test(text)) continue;
        const m = /form-of/.test(d.definition) && text.match(/\bof ([\p{L}'’-]+)(?=$|[\s:;,.(])/u);
        if (m) base = m[1];
      }
      return { pos: e.partOfSpeech || "", defs, base };
    }).filter((e) => e.defs.length);
  }

  // ---------------------------------------------------------------- speaking
  const NUMBERS = ["nolla", "yksi", "kaksi", "kolme", "neljä", "viisi", "kuusi", "seitsemän",
    "kahdeksan", "yhdeksän", "kymmenen", "yksitoista", "kaksitoista"];

  function words(text) {
    return (String(text).normalize("NFC").toLowerCase().match(/[\p{L}\d]+(?:[-'’][\p{L}\d]+)*/gu) || [])
      .map((w) => (/^\d+$/.test(w) && NUMBERS[Number(w)]) || w);
  }

  // Merge sounds that learners (and recognisers) commonly mix up.
  function fold(word) {
    return word.replace(/ä/g, "a").replace(/ö/g, "o").replace(/[yå]/g, (c) => (c === "y" ? "u" : "o"))
      .replace(/d/g, "t").replace(/b/g, "p").replace(/g/g, "k").replace(/w/g, "v")
      .replace(/(.)\1+/g, "$1");
  }

  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      row = next;
    }
    return row[b.length];
  }

  function similarity(a, b) {
    if (a === b) return 1;
    const x = fold(a), y = fold(b);
    return 0.98 * (1 - distance(x, y) / Math.max(x.length, y.length, 1));
  }

  const CLOSE_AT = { relaxed: 0.6, normal: 0.75, strict: 0.9 };

  // Line up what was expected with what was heard; each expected word gets a result.
  function compareSpeech(expected, heard, strictness = "relaxed") {
    const e = words(expected), h = words(heard);
    const limit = CLOSE_AT[strictness] ?? CLOSE_AT.relaxed;
    const joined = e.join("") === h.join("");
    const best = Array.from({ length: e.length + 1 }, () => new Array(h.length + 1).fill(0));
    for (let i = 1; i <= e.length; i++) {
      for (let j = 1; j <= h.length; j++) {
        const s = similarity(e[i - 1], h[j - 1]);
        best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], best[i - 1][j - 1] + (s >= limit ? s : s * 0.2));
      }
    }
    const pair = new Array(e.length).fill(null);
    for (let i = e.length, j = h.length; i > 0 && j > 0;) {
      if (best[i][j] === best[i - 1][j]) i--;
      else if (best[i][j] === best[i][j - 1]) j--;
      else { pair[i - 1] = h[j - 1]; i--; j--; }
    }
    const result = e.map((word, i) => {
      if (joined) return { word, heard: word, status: "got" };
      const s = pair[i] === null ? 0 : similarity(word, pair[i]);
      return { word, heard: pair[i], status: s === 1 ? "got" : s >= limit ? "close" : "try" };
    });
    const good = result.filter((r) => r.status === "got" || (r.status === "close" && strictness !== "strict")).length;
    return { words: result, good, total: e.length };
  }

  // A recogniser offers several guesses. Use whichever fits the sentence best.
  function bestAttempt(expected, alternatives, strictness) {
    let best = null;
    for (const a of alternatives) {
      const r = { ...compareSpeech(expected, a.transcript, strictness), transcript: a.transcript, confidence: a.confidence };
      const got = r.words.filter((w) => w.status === "got").length;
      if (!best || r.good > best.good || (r.good === best.good && got > best.got)) best = { ...r, got };
    }
    return best;
  }

  function confidenceLabel(c) {
    if (!(c > 0)) return { level: "none", text: "Confidence: not reported" };
    const pct = Math.round(Math.min(c, 1) * 100);
    const level = c >= 0.8 ? "high" : c >= 0.5 ? "medium" : "low";
    return { level, text: `Confidence: ${level[0].toUpperCase()}${level.slice(1)} (${pct}%)` };
  }

  // ---------------------------------------------------------------- writing
  const EXPLAIN = {
    1: "This word isn't spelled correctly.",
    2: "There is an extra space here.",
    3: "Finnish has no space before a punctuation mark.",
    4: "This comma isn't needed.",
    5: "A sentence can't start with this character.",
    6: "This word starts with a small letter in Finnish. Days, months, languages and nationalities do too.",
    7: "This word should start with a capital letter.",
    8: "This word is written twice.",
    9: "The sentence is missing its final punctuation mark.",
    13: "The negative verb and the main verb don't fit together.",
    14: "The verb before this needs a basic-form verb, such as \"puhua\".",
    15: "The verb before this needs a -maan/-mään form, such as \"nukkumaan\".",
  };

  const PRONOUNS = {
    "minä": ["1", "singular", "-n", "olen", "en"], "sinä": ["2", "singular", "-t", "olet", "et"],
    "hän": ["3", "singular", "a long vowel, or no ending", "on", "ei"], "me": ["1", "plural", "-mme", "olemme", "emme"],
    "te": ["2", "plural", "-tte", "olette", "ette"], "he": ["3", "plural", "-vat or -vät", "ovat", "eivät"],
  };
  const isVerb = (a) => (a.CLASS === "teonsana" || a.CLASS === "kieltosana") && /^[1-4]$/.test(a.PERSON || "") && !a.PARTICIPLE;

  function wordSpans(text) {
    return [...text.matchAll(/\p{L}+(?:[-'’]\p{L}+)*/gu)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  }

  // Subject-verb and negative-verb checks, which Voikko's own grammar check misses.
  function agreementIssues(text, analyze) {
    const spans = wordSpans(text), out = [];
    for (let i = 0; i + 1 < spans.length; i++) {
      const a = spans[i], b = spans[i + 1];
      if (!/^\s+$/.test(text.slice(a.end, b.start))) continue;
      const next = analyze(b.text), verbs = next.filter(isVerb);
      if (!verbs.length) continue;
      const others = next.filter((x) => !isVerb(x) && !x.PARTICIPLE);
      const pro = Object.hasOwn(PRONOUNS, a.text.toLowerCase()) ? PRONOUNS[a.text.toLowerCase()] : null;
      const before = i > 0 ? spans[i - 1].text.toLowerCase() : "";
      if (pro && !["kuin", "ja", "tai", "eikä", "sekä"].includes(before)) {
        const [person, number, ending, be, no] = pro;
        const fits = verbs.some((v) => v.PERSON === person && v.NUMBER === number)
          || (a.text.toLowerCase() === "me" && verbs.some((v) => v.PERSON === "4"));
        if (!fits && others.every((x) => x.SIJAMUOTO === "omanto")) {
          const negative = verbs[0].CLASS === "kieltosana";
          const olla = verbs.some((v) => v.BASEFORM === "olla" && v.TENSE === "present_simple" && v.MOOD === "indicative");
          out.push({
            start: b.start, end: b.end, sure: !others.length,
            message: negative ? `With "${a.text.toLowerCase()}", the negative verb is "${no}".`
              : `The verb should match "${a.text.toLowerCase()}". ${olla ? `Use "${be}".` : `Its ending is ${ending}.`}`,
            suggestions: negative ? [no] : olla ? [be] : [],
          });
        }
      }
      if (analyze(a.text).some((x) => x.CLASS === "kieltosana") && !others.length
          && next.every((x) => isVerb(x) && x.CLASS === "teonsana" && x.NEGATIVE === "false")) {
        out.push({
          start: b.start, end: b.end, sure: true, suggestions: [],
          message: `After "${a.text.toLowerCase()}", the verb has no personal ending: "en puhu", not "en puhun".`,
        });
      }
    }
    return out;
  }

  // voikko needs: spell, suggest, analyze, grammarErrors.
  function checkWriting(text, voikko) {
    const issues = [];
    const spans = wordSpans(text);
    let wrong = 0;
    for (const s of spans) {
      if (voikko.spell(s.text)) continue;
      wrong++;
      issues.push({ start: s.start, end: s.end, sure: true, message: EXPLAIN[1], suggestions: voikko.suggest(s.text).slice(0, 4) });
    }
    for (const m of text.matchAll(/[^\n]+/g)) {
      for (const g of voikko.grammarErrors(m[0])) {
        issues.push({
          start: m.index + g.startPos, end: m.index + g.startPos + g.errorLen, sure: true,
          message: EXPLAIN[g.errorCode] || g.shortDescription, suggestions: (g.suggestions || []).slice(0, 4),
        });
      }
      for (const a of agreementIssues(m[0], (w) => voikko.analyze(w))) {
        issues.push({ ...a, start: a.start + m.index, end: a.end + m.index });
      }
    }
    issues.sort((a, b) => a.start - b.start || b.end - a.end);
    let end = -1;
    const kept = issues.filter((x) => x.end > x.start && x.start >= end && (end = x.end));
    return { issues: kept, words: spans.length, correct: spans.length - wrong };
  }

  Object.assign(L, { stripHtml, parseDefinitions, words, fold, compareSpeech, bestAttempt, confidenceLabel, agreementIssues, checkWriting });

  // "fi" must not match "fil" (Filipino).
  L.speaks = (voice, lang) => voice.lang.toLowerCase().split(/[-_]/)[0] === lang;
  // "Microsoft Noora Online (Natural) - Finnish (Finland)" -> "Noora (Microsoft, online)"
  L.voiceLabel = (v) => {
    const ms = v.name.startsWith("Microsoft "), name = v.name.replace(/^Microsoft /, "").replace(/ Online\b.*| - .*/, "");
    const notes = [ms && "Microsoft", !v.localService && "online"].filter(Boolean).join(", ");
    return name + (notes ? ` (${notes})` : "");
  };
  // Greeting for the hour, and the matching sky on the Home tab.
  L.greeting = (hour) => hour >= 5 && hour < 10 ? { fi: "Hyvää huomenta!", en: "Good morning!", sky: "morning" }
    : hour >= 10 && hour < 17 ? { fi: "Hyvää päivää!", en: "Good day!", sky: "day" }
    : { fi: "Hyvää iltaa!", en: "Good evening!", sky: hour >= 17 && hour < 21 ? "evening" : "night" };
  // The same item all day, a different one tomorrow.
  L.ofTheDay = (items, date) => items[Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5) % items.length];
  // The voice the user chose if this device has it, or else the best match for the language.
  L.pickVoice = (voices, lang, wanted) => {
    const able = voices.filter((v) => L.speaks(v, lang.slice(0, 2)));
    return able.find((v) => wanted && v.voiceURI === wanted)
      || able.find((v) => v.lang.toLowerCase().replace("_", "-") === lang.toLowerCase()) || able[0] || null;
  };
})();
