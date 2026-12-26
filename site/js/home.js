// Home tab: where to continue, the voice picker, today, what each part does, settings and info.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el, store } = L, view = document.getElementById("view-home");
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  function choice(label, hint, options, value, onpick, extra) {
    const id = "set-" + label.toLowerCase().replace(/\W+/g, "-");
    return el("div", { class: "setting" }, el("div", {}, el("label", { for: id }, label), el("div", { class: "muted small-text", id: id + "-hint" }, hint)),
      el("div", { class: "setting-control" }, el("select", { id, "aria-describedby": id + "-hint", onchange: (e) => onpick(e.target.value) },
        options.map(([v, text]) => el("option", { value: v, selected: v === value }, text))), extra));
  }
  // A lake that follows the time of day. Decoration only.
  const LAKE = `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect class="sky" width="400" height="300"/>
    <g class="stars"><circle cx="60" cy="40" r="1.6"/><circle cx="130" cy="72" r="1.2"/><circle cx="205" cy="30" r="1.7"/><circle cx="262" cy="84" r="1.1"/><circle cx="345" cy="44" r="1.6"/><circle cx="25" cy="98" r="1.2"/></g>
    <g class="aurora"><path d="M-10 120C70 40 140 130 220 70S360 60 420 20V60C350 100 300 90 220 112S80 100-10 160Z"/><path d="M-10 90C90 20 160 90 250 40S380 30 420 0V20C350 60 300 50 240 72S90 60-10 120Z"/></g>
    <circle class="sun" cx="290" cy="112" r="30"/>
    <path class="far" d="M0 178Q60 140 130 168T270 156T400 172V200H0Z"/>
    <path class="near" d="M0 196L12 164 24 192 38 152 54 192 66 168 80 196H320L334 160 350 192 364 146 382 192 400 166V200H0Z"/>
    <rect class="water" y="196" width="400" height="104"/>
    <g class="glint"><rect x="262" y="212" width="56" height="4" rx="2"/><rect x="274" y="228" width="40" height="4" rx="2"/><rect x="254" y="246" width="60" height="4" rx="2"/></g>
    <g class="cabin"><path d="M92 196V170H140V196Z"/><path class="roof" d="M84 172L116 146 148 172Z"/><rect class="window" x="108" y="177" width="14" height="12"/></g>
  </svg>`;
  function scene() {
    const hello = L.greeting(new Date().getHours()), box = el("div", { class: "scene " + hello.sky });
    box.innerHTML = LAKE;
    box.append(el("button", { class: "hello", "aria-label": `Hear “${hello.fi}”`, onclick: () => { L.stopAll(); L.say(null, hello.fi, "fi"); } },
      el("span", { lang: "fi" }, "▶ " + hello.fi), el("span", { class: "muted small-text" }, hello.en)));
    return box;
  }

  // Try a sentence, and pick the Finnish voice that reads it.
  const voice = el("div", { class: "voice" });
  function drawVoice() {
    const s = L.DATA.paragraphs[0].sentences[0], voices = L.voicesIn("fi"), saved = L.prefs.voice();
    const online = voices.some((v) => !v.localService);
    const picker = choice("Finnish voice",
      online ? "Online voices send the text to the browser’s maker to be read aloud."
        : voices.length ? "All of these voices work without sending your text anywhere."
        : "This browser has one Finnish voice. On a computer, Microsoft Edge adds two more: Harri and Noora.",
      [...voices.map((v) => [v.voiceURI, L.voiceLabel(v)]), ["", "Harri (recorded)"]],
      voices.some((v) => v.voiceURI === saved) ? saved : "", (v) => { L.prefs.setVoice(v); play(); });
    const speed = choice("Speed", "How fast the voice speaks.", [["0.7", "Slow"], ["0.85", "A little slower"], ["1", "Normal"], ["1.15", "A little faster"]],
      String(L.prefs.speed()), (v) => L.prefs.setSpeed(Number(v)));
    const play = () => { L.stopAll(); L.say(s.audio.fi, s.fi, "fi"); };
    const word = (w) => el("button", { class: "try-word", lang: "fi", onclick: () => { L.stopAll(); L.say(L.DATA.words[w.toLowerCase()], w.toLowerCase(), "fi", 0.85); } }, w);
    voice.replaceChildren(
      el("div", { class: "try" }, el("div", { class: "try-line", lang: "fi" }, s.fi.split(/(\p{L}+)/u).map((x) => /\p{L}/u.test(x) ? word(x) : x)),
        el("p", { class: "muted" }, s.en), el("div", { class: "row" }, el("button", { class: "primary", onclick: play }, "▶ Play sentence"), el("span", { class: "muted small-text" }, "or press a word"))),
      el("div", { class: "voice-settings" }, picker, speed));
  }

  const group = (label, title, ...kids) => el("section", { class: "home-part" }, el("span", { class: "label" }, label), el("h2", {}, title), ...kids);
  const settings = el("div", { class: "settings" });
  function drawSettings() {
    settings.replaceChildren(
      choice("Listening order", "What plays when you listen to a sentence.", [["fi-en", "Finnish, then English"], ["en-fi", "English, then Finnish"], ["fi", "Finnish only"]], L.prefs.mode(), L.prefs.setMode),
      choice("English lines", "The translation under each Finnish sentence.", [["yes", "Show"], ["no", "Hide"]], L.prefs.showEn() ? "yes" : "no", (v) => L.prefs.setShowEn(v === "yes")),
      choice("Speaking check", "How closely your pronunciation has to match.", [["relaxed", "Relaxed"], ["normal", "Normal"], ["strict", "Strict"]], store.get("strict", "relaxed"), (v) => store.set("strict", v)),
      choice("Colours", "Light or dark pages.", [["", "Same as my device"], ["light", "Light"], ["dark", "Dark"]], L.prefs.theme(), L.prefs.setTheme));
  }

  function show() {
    const saved = Object.fromEntries(["read", "lessons", "spoken", "written", "ticks"].map((k) => [k, store.get(k, {})]));
    const path = L.pathProgress(saved), cards = Object.values(store.get("vocab", {})), now = Date.now();
    const known = cards.filter((c) => L.wordStatus(c) === "Known").length, due = cards.filter((c) => Date.parse(c.due) <= now).length;
    const all = window.READER_VOCAB.topics.flatMap((t) => t.words), today = L.ofTheDay(all, new Date());
    const next = path.next && L.describeTask(L.STEPS[path.next.step], path.next.id), days = L.summarize(store.get("log", [])).daysActive;
    const tile = ([id, name, tag, text]) => el("li", {}, el("a", { href: "#" + id }, el("span", { class: "tile-top" }, el("span", { class: "tile-name" }, name), el("span", { class: "tag" }, tag)), el("span", { class: "muted small-text" }, text)));
    const explore = [
      ["Learn", [["path", "Path", count(L.STEPS.length, "step"), "A guided course, one task at a time."],
        ["reader", "Reader", count(L.DATA.paragraphs.length, "text"), "Short texts where you can hear every word."],
        ["grammar", "Grammar", count(L.LESSONS.length, "lesson"), "Short lessons with exercises."]]],
      ["Words", [["vocabulary", "Vocabulary", count(new Set(all.map((w) => w.fi)).size, "word"), "Flashcards that come back when you need them."],
        ["dictionary", "Dictionary", "Finnish to English", "Look up any word, in any form."]]],
      ["Practise", [["speaking", "Speaking", "Microphone", "Say a sentence and see what was understood."],
        ["writing", "Writing", count(L.PROMPTS.length, "prompt"), "Write Finnish and have it checked."]]]];
    drawVoice(); drawSettings();
    view.replaceChildren(
      el("section", { class: "hero" }, el("div", { class: "hero-text" },
        el("h1", { class: "title" }, "Read, hear and speak your first Finnish"),
        el("p", { class: "muted" }, "Short everyday texts, with practice for the words, grammar and sentences in them. Free, with no account."),
        el("div", { class: "row" }, el("a", { class: "primary", href: next ? next.href : "#reader" }, next ? (path.done ? "Continue" : "Start learning") : "Read a text"),
          el("a", { class: "ghost", href: "#guide" }, "How it works")),
        next && el("p", { class: "muted small-text" }, "Next: " + next.text)), scene()),
      group("Listen", "Choose your Finnish voice", voice),
      group("Today", "Your day in Finnish", el("ul", { class: "today" },
        el("li", {}, el("span", { class: "muted small-text" }, "Word of the day"), el("strong", { lang: "fi" }, today.fi), el("span", {}, today.en),
          el("div", { class: "row" }, el("button", { class: "ghost small", "aria-label": "Hear " + today.fi, onclick: () => { L.stopAll(); L.sayFinnish(today.fi); } }, "▶ Hear it"), el("a", { class: "ghost small", href: "#dictionary/" + encodeURIComponent(today.fi) }, "Look it up"))),
        el("li", {}, el("span", { class: "muted small-text" }, "Flashcards"), el("strong", {}, due ? `${due} to review` : "Nothing to review"), el("span", {}, `${count(known, "word")} known so far`),
          el("div", { class: "row" }, el("a", { class: "ghost small", href: "#vocabulary" }, due ? "Review now" : "Learn new words"))),
        el("li", {}, el("span", { class: "muted small-text" }, "Your path"), el("strong", {}, `${path.done} of ${path.total} tasks`),
          el("progress", { max: path.total, value: path.done, "aria-label": "Path tasks done" }), el("span", {}, `${count(days, "day")} active`),
          el("div", { class: "row" }, el("a", { class: "ghost small", href: "#path" }, "See the path"))))),
      group("Explore", "Everything in Lukija", el("div", { class: "explore" }, explore.map(([name, parts]) => el("div", {}, el("h3", {}, name), el("ul", { class: "tiles" }, parts.map(tile)))))),
      group("Settings", "Reading and display", settings, el("p", { class: "hint" }, "Settings are saved in this browser and take effect straight away.")),
      group("Info", "Good to know", el("dl", { class: "about" }, [
        ["Your data", "Progress stays in this browser. Press Save to download a copy."],
        ["Assistant", "Press 💬 at the top. It runs in the copy of Lukija on your own computer."],
        ["Internet", "Needed for the dictionary, online voices and Chrome’s speech recognition."],
        ["Sources", "Word meanings from Wiktionary (CC BY-SA 4.0). Recorded voice: Piper, Harri (CC0)."],
        ["Code", el("a", { href: "https://github.com/AhmSulman/finnish-reader", target: "_blank", rel: "noopener" }, "Open source on GitHub (GPL)")],
      ].map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))))));
  }
  // Browsers load their voice list a moment after the page.
  if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", () => { if (!view.hidden && !voice.contains(document.activeElement)) drawVoice(); });
  L.views = { ...L.views, home: { show } };
})();
