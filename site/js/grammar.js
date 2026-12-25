// Grammar tab: lesson list, then one lesson with a table, examples and exercises.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el } = L;
  const view = document.getElementById("view-grammar");
  const english = (fi) => L.DATA.paragraphs.flatMap((p) => p.sentences).find((s) => s.fi === fi)?.en;
  const same = (a, b) => a.normalize("NFC").trim().toLowerCase().replace(/[.!?]$/, "") === b.toLowerCase();

  function list() {
    const done = L.store.get("lessons", {});
    view.replaceChildren(el("h1", { class: "title" }, "Grammar"), el("p", { class: "title-en" }, "Eight short lessons for beginners"),
      el("ol", { class: "lessons" }, L.LESSONS.map((l) => el("li", {}, el("a", { href: "#grammar/" + l.id }, l.title),
        done[l.id] ? el("span", { class: "tag ok" }, "Done") : ""))));
  }

  function exercise(x, lessonId, solved) {
    const msg = el("p", { class: "feedback", "aria-live": "polite" });
    const check = (value, button) => {
      const ok = same(value, x.answer);
      L.log("exercise", { lesson: lessonId, question: x.q, answer: value.trim(), expected: x.answer, correct: ok });
      msg.className = "feedback " + (ok ? "ok" : "retry");
      msg.textContent = (ok ? "Correct. " : "Not quite, try again. ") + x.why;
      button?.classList.add(ok ? "ok" : "retry");
      if (ok) solved();
    };
    let answer;
    if (x.options) answer = el("div", { class: "chips", lang: "fi" }, x.options.map((o) => el("button", { class: "chip", onclick: (e) => check(o, e.currentTarget) }, o)));
    else {
      const box = el("input", { type: "text", lang: "fi", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Your answer" });
      answer = el("form", { class: "row", onsubmit: (e) => { e.preventDefault(); if (box.value.trim()) check(box.value); } }, box,
        ["ä", "ö"].map((c) => el("button", { type: "button", class: "ghost", onclick: () => { box.setRangeText(c, box.selectionStart, box.selectionEnd, "end"); box.focus(); } }, c)),
        el("button", { class: "primary" }, "Check"));
    }
    return el("li", {}, el("p", {}, x.q), answer, msg);
  }

  function lesson(l) {
    const left = new Set(l.exercises);
    const finish = el("p", { class: "notice", hidden: true }, "Lesson done. ", el("a", { href: "#grammar" }, "Back to all lessons"));
    const [head, ...rows] = l.table;
    view.replaceChildren(el("p", {}, el("a", { href: "#grammar" }, "‹ All lessons")), el("h1", { class: "title" }, l.title),
      l.text.map((t) => el("p", {}, t)).reduce((d, p) => (d.append(p), d), el("div")),
      el("div", { class: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, head.map((c) => el("th", {}, c)))),
        el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => el("td", {}, c))))))),
      el("h2", {}, "From your texts"),
      el("ul", { class: "examples" }, l.examples.map((fi) => el("li", {}, el("button", { class: "say", "aria-label": "Play: " + fi, onclick: () => L.sayFinnish(fi) }, "▶"),
        el("div", {}, el("div", { class: "fi", lang: "fi" }, fi), el("div", { class: "en" }, english(fi) || ""))))),
      el("h2", {}, "Try it"),
      el("ol", { class: "exercises" }, l.exercises.map((x) => exercise(x, l.id, () => {
        left.delete(x);
        if (!left.size) { finish.hidden = false; L.store.set("lessons", { ...L.store.get("lessons", {}), [l.id]: true }); }
      }))), finish);
  }

  L.views = { ...L.views, grammar: { show([id]) { const l = L.LESSONS.find((x) => x.id === id); if (l) lesson(l); else list(); } } };
})();
