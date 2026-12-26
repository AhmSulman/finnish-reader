// Path tab: ten steps, one per text, each with read, grammar, write and speak tasks.
// The progress rules here need no page access, so tests/logic.test.mjs covers them.
(() => {
  "use strict";
  const L = globalThis.Lukija;

  // Step n uses writing prompt n (site/js/writing.js). Steps without a lesson are for practice.
  L.STEPS = [["p01", "present"], ["p02", "vowels"], ["p03", "have"], ["p04", "olla"], ["p05", "places"],
    ["p06", "object"], ["p07", "gradation"], ["p08", null], ["p09", "negative"], ["p10", null]]
    .map(([text, lesson], prompt) => ({ text, lesson, prompt }));
  const SPEAK_GOAL = 2, WRITE_WORDS = 5;

  // saved: {ticks: {"p01/read": bool}, lessons: {id: true}, spoken: {"p01/0": true}, written: {promptIndex: true}}
  // A tick made by hand (true or false) wins over what the app noticed.
  L.stepTasks = (step, saved) => {
    const spoken = Object.keys(saved.spoken || {}).filter((k) => k.startsWith(step.text + "/")).length;
    const tasks = [{ id: "read", done: !!saved.read?.[step.text] }];
    if (step.lesson) tasks.push({ id: "grammar", done: !!saved.lessons?.[step.lesson] });
    tasks.push({ id: "write", done: !!saved.written?.[step.prompt] }, { id: "speak", done: spoken >= SPEAK_GOAL });
    return tasks.map((t) => ({ ...t, key: `${step.text}/${t.id}`, done: saved.ticks?.[`${step.text}/${t.id}`] ?? t.done }));
  };
  L.pathProgress = (saved) => {
    const all = L.STEPS.flatMap((step, i) => L.stepTasks(step, saved).map((t) => ({ ...t, step: i })));
    return { done: all.filter((t) => t.done).length, total: all.length, next: all.find((t) => !t.done) || null };
  };
  L.countsAsWriting = (words) => words >= WRITE_WORDS;

  if (typeof document === "undefined") return;
  const { el } = L, view = document.getElementById("view-path");
  const KINDS = ["read", "lessons", "spoken", "written", "ticks"];
  const load = () => Object.fromEntries(KINDS.map((k) => [k, L.store.get(k, {})]));
  L.note = (kind, key) => L.store.set(kind, { ...L.store.get(kind, {}), [key]: true });

  const describe = L.describeTask = (step, id) => {
    const p = L.DATA.paragraphs.find((x) => x.id === step.text);
    return {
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
    view.replaceChildren(...[el("h1", { class: "title" }, "Your path"), el("p", { class: "title-en" }, "Ten steps from your first text to speaking"),
      !done && el("p", {}, "New here? ", el("a", { href: "#guide" }, "Read the short guide"), "."),
      el("progress", { max: total, value: done, "aria-label": "Path progress" }), el("p", { class: "muted" }, `${done} of ${total} tasks done`),
      go ? el("p", {}, el("a", { class: "primary next", href: go.href }, (done ? "Continue: " : "Start: ") + go.text)) : el("p", { class: "notice" }, "Hienoa! You finished the whole path."),
      el("ol", { class: "steps" }, steps.map((step) => {
        const p = L.DATA.paragraphs.find((x) => x.id === step.text), tasks = L.stepTasks(step, saved);
        const n = tasks.filter((t) => t.done).length;
        return el("li", {}, el("details", { open: next ? L.STEPS[next.step] === step : false },
          el("summary", {}, el("span", { lang: "fi" }, p.title.fi), el("span", { class: "muted" }, " " + p.title.en), el("span", { class: "tag " + (n === tasks.length ? "ok" : "") }, `${n} of ${tasks.length}`)),
          el("ul", { class: "tasks" }, tasks.map((t) => {
            const d = describe(step, t.id), box = el("input", { type: "checkbox", "aria-label": "Done: " + d.text });
            box.checked = t.done;
            box.onchange = () => { L.store.set("ticks", { ...L.store.get("ticks", {}), [t.key]: box.checked }); L.log("tick", { task: t.key, done: box.checked }); show(); };
            return el("li", {}, box, el("div", {}, el("a", { href: d.href }, d.text), el("div", { class: "muted small-text" }, d.hint)));
          }))));
      })), el("p", { class: "hint" }, "Tasks tick themselves off as you do them. You can also tick or untick them yourself, and do the steps in any order. Progress is saved in this browser."),
      L.recordPanel()].filter(Boolean));
  }
  L.views = { ...L.views, path: { show } };
})();
