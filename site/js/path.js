// Path tab: 29 chapters in two courses. Each chapter is new words, then a text that uses them.
// Grammar, writing and speaking are extra practice, so they never hold up the next chapter.
// The progress rules here need no page access, so tests/logic.test.mjs covers them.
(() => {
  "use strict";
  const L = globalThis.Lukija;

  // [text, lesson, writing prompt]. Some lessons come back later as review.
  L.STEPS = [["b01", "olla", 10], ["b02", "plural", 11], ["b03", "present", 12], ["b04", "questions", 13], ["b05", "places", 14], ["b06", "have", 15],
    ["b07", "can", 16], ["b08", "object", 17], ["b09", "negative", 18], ["b10", "like", 19], ["b11", "must", 20], ["b12", null, 21],
    ["p01", "present", 0], ["p02", "vowels", 1], ["p03", "have", 2], ["p04", "olla", 3], ["p05", "places", 4],
    ["p06", "object", 5], ["p07", "gradation", 6], ["p08", null, 7], ["p09", "negative", 8], ["p10", null, 9],
    ["p11", "places", 22], ["p12", "must", 23], ["p13", "questions", 24], ["p14", "gradation", 25], ["p15", "like", 26], ["p16", "past", 27], ["p17", "past", 28]]
    .map(([text, lesson, prompt]) => ({ text, lesson, prompt }));
  const SPEAK_GOAL = 2, WRITE_WORDS = 5;

  // saved: {ticks: {"p01/read": bool}, lessons: {id: true}, spoken: {"p01/0": true}, written: {promptIndex: true}}
  // A tick made by hand (true or false) wins over what the app noticed.
  L.stepTasks = (step, saved) => {
    const spoken = Object.keys(saved.spoken || {}).filter((k) => k.startsWith(step.text + "/")).length;
    const tasks = [{ id: "words", done: !!saved.words?.[step.text] }, { id: "read", done: !!saved.read?.[step.text] }];
    if (step.lesson) tasks.push({ id: "grammar", done: !!saved.lessons?.[step.lesson] });
    tasks.push({ id: "write", done: !!saved.written?.[step.prompt] }, { id: "speak", done: spoken >= SPEAK_GOAL });
    return tasks.map((t) => ({ ...t, extra: !["words", "read"].includes(t.id), key: `${step.text}/${t.id}`, done: saved.ticks?.[`${step.text}/${t.id}`] ?? t.done }));
  };
  L.pathProgress = (saved) => {
    const all = L.STEPS.flatMap((step, i) => L.stepTasks(step, saved).filter((t) => !t.extra).map((t) => ({ ...t, step: i })));
    return { done: all.filter((t) => t.done).length, total: all.length, next: all.find((t) => !t.done) || null };
  };
  L.countsAsWriting = (words) => words >= WRITE_WORDS;

  if (typeof document === "undefined") return;
  const { el } = L, view = document.getElementById("view-path");
  const KINDS = ["words", "read", "lessons", "spoken", "written", "ticks"];
  const load = () => Object.fromEntries(KINDS.map((k) => [k, L.store.get(k, {})]));
  L.note = (kind, key) => L.store.set(kind, { ...L.store.get(kind, {}), [key]: true });

  const describe = L.describeTask = (step, id) => {
    const p = L.DATA.paragraphs.find((x) => x.id === step.text);
    return {
      words: { href: "#reader/" + step.text, text: `Learn ${p.newWords.length} new words`, hint: "Listen to each one, then press “I know these words”" },
      read: { href: "#reader/" + step.text, text: `Read and listen to “${p.title.fi}”`, hint: "Play the whole paragraph" },
      grammar: { href: "#grammar/" + step.lesson, text: "Grammar: " + L.LESSONS.find((l) => l.id === step.lesson)?.title, hint: "Get every exercise right" },
      write: { href: "#writing/" + step.prompt, text: "Write: " + L.PROMPTS[step.prompt], hint: `Write at least ${WRITE_WORDS} words and press Check` },
      speak: { href: `#speaking/${step.text}/0`, text: "Say sentences from the text", hint: `Record ${SPEAK_GOAL} different sentences` },
    }[id];
  };

  function show() {
    const saved = load(), { done, total, next } = L.pathProgress(saved);
    const steps = L.STEPS.filter((s) => L.DATA.paragraphs.some((p) => p.id === s.text));
    const go = next && describe(L.STEPS[next.step], next.id);
    view.replaceChildren(...[el("h1", { class: "title" }, "Your path"), el("p", { class: "title-en" }, `${steps.length} chapters. In each one, learn the new words, then read and listen to the text.`),
      !done && el("p", {}, "New here? ", el("a", { href: "#guide" }, "Read the short guide"), "."),
      el("progress", { max: total, value: done, "aria-label": "Path progress" }), el("p", { class: "muted" }, `${done} of ${total} tasks done`),
      go ? el("p", {}, el("a", { class: "primary next", href: go.href }, `${done ? "Continue" : "Start"} chapter ${next.step + 1}: ${go.text[0].toLowerCase()}${go.text.slice(1)}`)) : el("p", { class: "notice" }, "Hienoa! You finished the whole path."),
      ...[[1, "Elementary course", "Describe things, ask and answer, and meet Leo and Sanna."], [2, "Pre-intermediate course", "Everyday life, longer texts, and the past tense at the end."]].flatMap(([level, name, about]) => {
      const own = steps.filter((s) => L.DATA.paragraphs.find((p) => p.id === s.text).level === level);
      return [el("h2", { class: "level" }, name), el("p", { class: "muted" }, about), el("ol", { class: "steps" }, own.map((step) => {
        const p = L.DATA.paragraphs.find((x) => x.id === step.text), all = L.stepTasks(step, saved), tasks = all.filter((t) => !t.extra);
        const n = tasks.filter((t) => t.done).length;
        return el("li", {}, el("details", { open: next ? L.STEPS[next.step] === step : false },
          el("summary", {}, el("span", {}, `Chapter ${L.STEPS.indexOf(step) + 1}: `), el("span", { lang: "fi" }, p.title.fi), el("span", { class: "muted" }, " " + p.title.en), el("span", { class: "tag " + (n === tasks.length ? "ok" : "") }, `${n} of ${tasks.length}`)),
          [tasks, all.filter((t) => t.extra)].flatMap((group, i) => [i === 1 && el("div", { class: "muted small-text" }, "Extra practice, if you like"), el("ul", { class: "tasks" }, group.map((t) => {
            const d = describe(step, t.id), box = el("input", { type: "checkbox", "aria-label": "Done: " + d.text });
            box.checked = t.done;
            box.onchange = () => { L.store.set("ticks", { ...L.store.get("ticks", {}), [t.key]: box.checked }); L.log("tick", { task: t.key, done: box.checked }); show(); };
            return el("li", {}, box, el("div", {}, el("a", { href: d.href }, d.text), el("div", { class: "muted small-text" }, d.hint)));
          }))])));
      }))]; }), el("p", { class: "hint" }, "Tasks tick themselves off as you do them. You can also tick or untick them yourself, and do the chapters in any order. Progress is saved in this browser."),
      L.recordPanel()].filter(Boolean));
  }
  L.views = { ...L.views, path: { show } };
})();
