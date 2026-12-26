// Vocabulary tab: word lists by topic, your own words, and flashcards that come back
// after longer and longer gaps. The rules at the top are covered by tests/logic.test.mjs.
(() => {
  "use strict";
  const L = globalThis.Lukija;
  // Days until a word returns, by how many times in a row it was known.
  const GAPS = [0, 1, 3, 7, 14, 30];
  L.MAX_BOX = GAPS.length - 1;
  L.reviewCard = (card, knew, now) => {
    const box = knew ? Math.min((card?.box ?? 0) + 1, L.MAX_BOX) : 0;
    return { box, due: new Date(now + GAPS[box] * 864e5).toISOString() };
  };
  L.wordStatus = (card) => (!card ? "New" : card.box >= 3 ? "Known" : "Learning");
  // Words that are due come first, oldest first, then new ones.
  L.pickCards = (words, saved, now, max = 10) => {
    const due = words.filter((w) => saved[w.fi] && Date.parse(saved[w.fi].due) <= now)
      .sort((a, b) => Date.parse(saved[a.fi].due) - Date.parse(saved[b.fi].due));
    return [...due, ...words.filter((w) => !saved[w.fi])].slice(0, max);
  };

  if (typeof document === "undefined") return;
  const { el, store } = L, view = document.getElementById("view-vocabulary"), VOCAB = window.READER_VOCAB;
  const cards = () => store.get("vocab", {}), mineList = () => store.get("myWords", []);
  const unique = (list) => [...new Map(list.map((w) => [w.fi, w])).values()];
  const formsIn = (p) => new Set(p.sentences.flatMap((s) => s.tokens.filter((t) => t[1]).map((t) => t[0].toLowerCase())));
  const fromTexts = VOCAB.topics.find((t) => t.id === "texts").words;

  // Meanings from the Vocabulary list win over the short ones in a text's new words.
  L.allWords = () => unique([...L.DATA.paragraphs.flatMap((p) => p.newWords), ...VOCAB.topics.flatMap((t) => t.words)]);
  // Topic list: your words, everything, each text, then the everyday topics.
  function groups() {
    return [{ id: "all", title: "All words", words: () => unique([...mineList(), ...L.allWords()]) },
      { id: "mine", title: "My words", words: mineList },
      ...L.DATA.paragraphs.map((p) => ({ id: p.id, title: `Text: ${p.title.fi} (${p.title.en})`,
        words: () => { const f = formsIn(p), hits = fromTexts.filter((w) => w.forms?.some((x) => f.has(x))); return hits.length > p.newWords.length ? hits : p.newWords; } })),
      ...VOCAB.topics.filter((t) => t.id !== "texts").map((t) => ({ id: t.id, title: t.title, words: () => t.words }))];
  }
  function example(w) {
    if (!w.forms) return null;
    return L.DATA.paragraphs.flatMap((p) => p.sentences).find((s) => s.tokens.some((t) => t[1] && w.forms.includes(t[0].toLowerCase())));
  }
  const listen = (w) => L.canSay(w.fi) && el("button", { class: "say", "aria-label": "Hear " + w.fi, onclick: () => L.sayFinnish(w.fi) }, "▶");

  L.hasWord = (fi) => mineList().some((w) => w.fi === fi);
  L.addWord = (fi, en) => {
    if (!L.hasWord(fi)) { store.set("myWords", [...mineList(), { fi: fi.slice(0, 80), en: en.slice(0, 160) }].slice(-1000)); L.log("word-added", { word: fi, meaning: en }); }
  };
  // Used by the Dictionary and the Reader's word card.
  L.addWordButton = (fi, en) => {
    const b = el("button", { class: "ghost small", onclick: () => { L.addWord(fi, en); b.disabled = true; b.textContent = "In my words ✓"; } }, "+ Add to my words");
    if (L.hasWord(fi)) { b.disabled = true; b.textContent = "In my words ✓"; }
    return b;
  };

  let topic = "all", filter = "";
  function show([id]) {
    const all = groups();
    if (id) topic = id;
    const group = all.find((g) => g.id === topic) || all[0], words = group.words(), saved = cards(), now = Date.now();
    const due = words.filter((w) => saved[w.fi] && Date.parse(saved[w.fi].due) <= now).length;
    const known = words.filter((w) => L.wordStatus(saved[w.fi]) === "Known").length;
    const side = store.get("cardSide", "fi");
    const list = el("ul", { class: "words" });
    const fill = () => {
      const q = filter.trim().toLowerCase(), hits = words.filter((w) => !q || w.fi.toLowerCase().includes(q) || w.en.toLowerCase().includes(q));
      list.replaceChildren(...(hits.length ? hits.map((w) => el("li", {}, listen(w) || el("span", { class: "no-say" }),
        el("div", {}, el("a", { href: "#dictionary/" + encodeURIComponent(w.fi), lang: "fi" }, w.fi), el("div", { class: "en" }, w.en)),
        el("span", { class: "tag " + { Known: "ok", Learning: "retry", New: "" }[L.wordStatus(saved[w.fi])] }, L.wordStatus(saved[w.fi])),
        group.id === "mine" && el("button", { class: "ghost small", "aria-label": "Remove " + w.fi, onclick: () => { store.set("myWords", mineList().filter((x) => x.fi !== w.fi)); show([]); } }, "Remove")))
        : [el("li", { class: "muted" }, group.id === "mine" && !q ? "No words yet. Click a word in the Reader or look one up, then press “Add to my words”." : "No words match.")]));
    };
    fill();
    const cardsNow = L.pickCards(words, saved, now);
    view.replaceChildren(el("h1", { class: "title" }, "Vocabulary"), el("p", { class: "title-en" }, "Learn words with flashcards"),
      el("div", { class: "row" }, el("select", { "aria-label": "Topic", onchange: (e) => { filter = ""; location.hash = "#vocabulary/" + e.target.value; } },
        all.map((g) => el("option", { value: g.id, selected: g.id === group.id }, `${g.title} · ${g.words().length}`)))),
      el("p", { class: "muted" }, `${words.length} words · ${known} known · ${due} to review`),
      el("div", { class: "row" }, el("button", { class: "primary", disabled: !cardsNow.length, onclick: () => practise(group, cardsNow) },
        cardsNow.length ? `Practise ${cardsNow.length} ${cardsNow.length === 1 ? "word" : "words"}` : words.length ? "Nothing to review right now" : "No words here"),
        el("select", { "aria-label": "Card direction", onchange: (e) => store.set("cardSide", e.target.value) },
          [["fi", "Show Finnish first"], ["en", "Show English first"]].map(([v, t]) => el("option", { value: v, selected: v === side }, t)))),
      el("div", { class: "row" }, el("input", { type: "search", placeholder: "Find a word", "aria-label": "Find a word", value: filter, oninput: (e) => { filter = e.target.value; fill(); } })),
      list, el("p", { class: "hint" }, "Words you know come back after 1, 3, 7, 14 and 30 days. Meanings are shortened from ",
        el("a", { href: "https://en.wiktionary.org", target: "_blank", rel: "noopener" }, "Wiktionary"), " (CC BY-SA 4.0), and some are our own."));
  }

  function practise(group, deck) {
    const queue = [...deck], first = new Map(), fiFirst = store.get("cardSide", "fi") === "fi";
    const next = () => {
      const w = queue[0];
      if (!w) {
        const right = [...first.values()].filter(Boolean).length;
        view.replaceChildren(el("h1", { class: "title" }, "Hienoa!"), el("p", {}, `You knew ${right} of ${deck.length} ${deck.length === 1 ? "word" : "words"} the first time.`),
          el("div", { class: "row" }, el("button", { class: "primary", onclick: () => { const more = L.pickCards(group.words(), cards(), Date.now()); if (more.length) practise(group, more); else show([]); } }, "Keep going"),
            el("button", { class: "ghost", onclick: () => show([]) }, "Back to the list")));
        view.querySelector("button").focus();
        return;
      }
      const answer = el("div", { "aria-live": "polite" }), s = example(w);
      const reveal = el("button", { class: "primary", onclick: () => {
        reveal.hidden = true;
        const grade = (knew) => {
          if (!first.has(w.fi)) {  // the first try decides when the word returns
            first.set(w.fi, knew);
            store.set("vocab", { ...cards(), [w.fi]: L.reviewCard(cards()[w.fi], knew, Date.now()) });
            L.log("vocabulary", { word: w.fi, meaning: w.en, knew, shown: fiFirst ? "fi" : "en", box: cards()[w.fi]?.box });
          }
          queue.shift();
          if (!knew) queue.push(w);
          next();
        };
        answer.replaceChildren(el("p", { class: "fi", lang: fiFirst ? "en" : "fi" }, fiFirst ? w.en : w.fi),
          ...(s ? [el("p", {}, el("span", { lang: "fi" }, s.fi), " ", el("button", { class: "ghost small", onclick: () => L.sayFinnish(s.fi) }, "▶"), el("br"), el("span", { class: "muted" }, s.en))] : []),
          el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => grade(false) }, "Not yet"), el("button", { class: "primary knew", onclick: () => grade(true) }, "I knew it")));
        answer.querySelector(".knew").focus();
        if (!fiFirst && L.canSay(w.fi)) L.sayFinnish(w.fi);
      } }, "Show answer");
      view.replaceChildren(el("p", { class: "muted" }, `${group.title} · ${first.size + (first.has(w.fi) ? 0 : 1)} of ${deck.length}${first.has(w.fi) ? " · again" : ""}`),
        el("div", { class: "card" }, el("p", { class: "fi big", lang: fiFirst ? "fi" : "en" }, fiFirst ? w.fi : w.en, " ", fiFirst && listen(w)), reveal, answer),
        el("button", { class: "ghost", onclick: () => { L.stopAll(); show([]); } }, "Stop"));
      reveal.focus();
      if (fiFirst && L.canSay(w.fi)) L.sayFinnish(w.fi);
    };
    next();
  }
  L.views = { ...L.views, vocabulary: { show } };
})();
