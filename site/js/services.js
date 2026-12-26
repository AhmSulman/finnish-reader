// Helpers shared by the tabs: building elements, Voikko, and Wiktionary lookups.
(() => {
  "use strict";
  const L = globalThis.Lukija;

  // el("p", {class: "x", onclick: f}, "text", node). Text is always added as text, never as HTML.
  const el = L.el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n[k] = v;
      else if (v === true) n.setAttribute(k, "");
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    n.append(...kids.flat().filter((x) => x != null && x !== false));
    return n;
  };

  // The speech speed bar, on the Home tab and in the Reader. All copies move together.
  let bars = 0;
  L.speedBar = () => {
    const id = "speed-" + ++bars, text = (v) => Number(v).toFixed(2).replace(/0$/, "") + "×";
    const apply = (v) => {
      L.prefs.setSpeed(Number(v));
      document.querySelectorAll(".speed-bar").forEach((b) => {
        const input = b.querySelector("input");
        input.value = v; input.setAttribute("aria-valuetext", text(v)); b.querySelector("output").textContent = text(v);
      });
    };
    const now = L.prefs.speed();
    const input = el("input", { type: "range", id, min: 0.5, max: 1.5, step: 0.05, value: now, "aria-valuetext": text(now), oninput: (e) => apply(e.target.value) });
    return el("div", { class: "speed-bar" }, el("label", { for: id }, "Speed"), el("span", { class: "muted small-text", "aria-hidden": "true" }, "Slow"), input,
      el("span", { class: "muted small-text", "aria-hidden": "true" }, "Fast"), el("output", { for: id }, text(now)),
      el("button", { class: "ghost small", "aria-label": "Reset speed to normal", onclick: () => apply(1) }, "Reset"));
  };
  document.querySelector("#reader .controls").append(L.speedBar());

  // Voikko is about 4 MB, so it loads on first use.
  let voikko = null;
  L.getVoikko = () => (voikko ||= (async () => {
    if (location.protocol === "file:") throw new Error("Start the site with run.bat to use the Finnish checker.");
    const base = new URL("vendor/voikko/", document.baseURI).href;
    const { Voikko } = await import(base + "dist/index.js");
    return Voikko.init("fi", { dictionaryUrl: base + "dict/", wasmUrl: base + "wasm/voikko_wasm_bg.wasm" });
  })().catch((e) => { voikko = null; throw e; }));

  const cache = new Map(Object.entries(L.store.get("dict", {})));
  async function fetchEntries(word) {
    if (cache.has(word)) return cache.get(word);
    const r = await fetch("https://en.wiktionary.org/api/rest_v1/page/definition/" + encodeURIComponent(word),
      { signal: AbortSignal.timeout(12000) });
    if (!r.ok && r.status !== 404) throw new Error("Wiktionary answered " + r.status);
    const entries = r.ok ? L.parseDefinitions(await r.json()) : [];
    if (entries.length) {
      cache.set(word, entries);
      while (cache.size > 300) cache.delete(cache.keys().next().value);
      L.store.set("dict", Object.fromEntries(cache));
    }
    return entries;
  }

  // -> {word, entries, base, baseEntries, suggestions}
  L.lookup = async (input) => {
    const raw = input.normalize("NFC").trim();
    const lower = raw.toLowerCase();
    let word = lower, entries = await fetchEntries(lower);
    if (!entries.length) {
      const capital = lower[0].toUpperCase() + lower.slice(1);
      const other = await fetchEntries(capital);
      if (other.length) { word = capital; entries = other; }
    }
    let base = entries.map((e) => e.base).find((b) => b && b.toLowerCase() !== lower) || null;
    let suggestions = [];
    if (!entries.length) {
      try {
        const v = await L.getVoikko();
        const bases = [...new Set(v.analyze(raw).map((a) => a.BASEFORM).filter(Boolean))].filter((b) => b !== lower);
        for (const b of bases) if ((await fetchEntries(b)).length) { base = b; break; }
        if (!base && !v.spell(raw)) suggestions = v.suggest(raw).slice(0, 5);
      } catch { /* the checker is a bonus here */ }
    }
    const baseEntries = base ? await fetchEntries(base) : [];
    return { word, entries, base: baseEntries.length ? base : null, baseEntries, suggestions };
  };

  // Plays the Piper clip if this word or sentence has one, or the browser voice if not.
  L.sayFinnish = (text, rate) => {
    L.stopAll();
    const s = L.DATA.paragraphs.flatMap((p) => p.sentences).find((x) => x.fi === text);
    return L.say(s ? s.audio.fi : L.DATA.words[text.toLowerCase()], text, "fi", rate);
  };
  L.canSay = (text) => !!L.DATA.words[text.toLowerCase()]
    || ("speechSynthesis" in window && speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith("fi")));
})();
