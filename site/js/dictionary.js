// Dictionary tab, and the word card the Reader shows when a word is clicked.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el } = L;
  const view = document.getElementById("view-dictionary"), card = document.getElementById("word-card");
  const input = el("input", { type: "search", id: "dict-q", placeholder: "Type a Finnish word, e.g. kauppaan", autocomplete: "off", spellcheck: "false", lang: "fi", "aria-label": "Finnish word" });
  const out = el("div", { "aria-live": "polite" }), recent = el("div", { class: "chips" });
  const link = (w) => el("a", { class: "chip", href: "#dictionary/" + encodeURIComponent(w), lang: "fi" }, w);
  const sayButton = (w) => L.canSay(w) && el("button", { class: "ghost", "aria-label": "Hear " + w, onclick: () => L.sayFinnish(w) }, "▶ Listen");

  view.append(
    el("h1", { class: "title" }, "Dictionary"), el("p", { class: "title-en" }, "Finnish to English"),
    el("form", { class: "row", onsubmit: (e) => { e.preventDefault(); const w = input.value.trim(); if (w) go(w); } },
      input, el("button", { class: "primary" }, "Look up")),
    out, el("h2", {}, "Recent words"), recent,
    el("p", { class: "hint" }, "Definitions come live from ", el("a", { href: "https://en.wiktionary.org", target: "_blank", rel: "noopener" }, "Wiktionary"),
      " (CC BY-SA 4.0). The words you look up are sent there."));

  function go(w) {
    const hash = "#dictionary/" + encodeURIComponent(w);
    if (location.hash === hash) show(w); else location.hash = hash;
  }
  function entryNodes(entries, limit = 8) {
    return entries.map((e) => el("section", { class: "entry" }, el("h3", {}, e.pos),
      el("ol", {}, e.defs.slice(0, limit).map((d) => el("li", {}, d)))));
  }
  function renderRecent() {
    const list = L.store.get("recent", []);
    recent.replaceChildren(...(list.length ? list.map(link) : [el("span", { class: "muted" }, "Words you look up will appear here.")]));
  }
  const offline = (e) => el("p", { class: "notice" }, `Couldn't reach Wiktionary (${e.message}). Check your connection and try again.`);

  // The meaning saved with "Add to my words".
  const firstMeaning = (r) => (r.base ? r.baseEntries : r.entries)[0].defs[0].replace(/\s*\([^()]*\)/g, "").trim();

  let turn = 0;
  async function show(w) {
    const mine = ++turn;
    input.value = w;
    out.replaceChildren(el("p", { class: "muted" }, "Looking up…"));
    let r;
    try { r = await L.lookup(w); } catch (e) { if (mine === turn) out.replaceChildren(offline(e)); return; }
    if (mine !== turn) return;
    L.log("lookup", { word: w, from: "dictionary", base: r.base, found: !!(r.entries.length || r.base) });
    const nodes = [];
    if (r.entries.length) nodes.push(el("h2", { lang: "fi" }, r.word, " ", sayButton(r.word)), ...entryNodes(r.entries));
    if (r.base) nodes.push(el("h2", {}, r.entries.length ? "Base form: " : `“${w}” is a form of `, el("span", { lang: "fi" }, r.base), " ", sayButton(r.base)), ...entryNodes(r.baseEntries));
    if (nodes.length) {
      nodes.splice(1, 0, el("p", {}, L.addWordButton(r.base || r.word, firstMeaning(r))));
      nodes.push(el("p", {}, el("a", { href: "https://en.wiktionary.org/wiki/" + encodeURIComponent(r.base || r.word) + "#Finnish", target: "_blank", rel: "noopener" }, "Full entry on Wiktionary")));
      L.store.set("recent", [r.word, ...L.store.get("recent", []).filter((x) => x !== r.word)].slice(0, 24));
      renderRecent();
    } else {
      nodes.push(el("p", { class: "notice" }, `No Finnish entry for “${w}”. Search with a Finnish word, not an English one.`));
      if (r.suggestions.length) nodes.push(el("p", {}, "Did you mean:"), el("div", { class: "chips" }, r.suggestions.map(link)));
    }
    out.replaceChildren(...nodes);
  }

  let cardTurn = 0;
  L.hideWord = () => { cardTurn++; card.hidden = true; };
  L.showWord = async (w) => {
    const mine = ++cardTurn;
    const close = el("button", { class: "close", "aria-label": "Close", onclick: L.hideWord }, "×");
    const fill = (...n) => card.replaceChildren(close, el("strong", { lang: "fi" }, w), ...n);
    fill(el("p", { class: "muted" }, "Looking up…"));
    card.hidden = false;
    let r;
    try { r = await L.lookup(w); } catch (e) { if (mine === cardTurn) fill(offline(e)); return; }
    if (mine !== cardTurn) return;
    L.log("lookup", { word: w, from: "reader", base: r.base, found: !!(r.entries.length || r.base) });
    const lines = [];
    const form = r.entries.find((e) => e.base);
    if (form) lines.push(el("p", { class: "muted" }, form.defs[0]));
    else if (r.base) lines.push(el("p", { class: "muted" }, "form of " + r.base));
    for (const e of [...r.entries.filter((x) => !x.base), ...r.baseEntries].slice(0, 3)) lines.push(el("p", {}, el("em", {}, e.pos + ": "), e.defs.slice(0, 2).join("; ")));
    if (lines.length) lines.push(el("p", {}, L.addWordButton(r.base || r.word, firstMeaning(r))));
    else lines.push(el("p", {}, "No entry found."));
    fill(...lines, el("a", { href: "#dictionary/" + encodeURIComponent(w) }, "More in the dictionary"));
  };

  L.views = { ...L.views, dictionary: { show(args) { renderRecent(); if (args[0]) show(args[0]); else input.focus(); } } };
})();
