// Writing tab: a prompt, a text box, and Finnish checks that run on this computer.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el } = L;
  const view = document.getElementById("view-writing");
  const PROMPTS = ["Describe your morning.", "What did you buy at the shop?", "Tell about a friend. Where do they live?", "What is the weather like today?",
    "How do you get to work or school?",
    "What do you like to eat?", "What do you like to read or watch?", "What do you do at the weekend?", "Why are you learning Finnish?", "What do you do in the evening?",
    // Level 1 of the path. Progress is saved by position, so add new prompts at the end.
    "Describe your room.", "What is there near your home?", "Who are you, and where do you live?", "Write three questions for a new neighbour.", "Where are your keys, phone and bag?", "What do you have? What don't you have?",
    "What can you do? What do you want to learn?", "What do you buy at the market?", "Write three things you don't do.", "What do you like? What don't you like?", "What do you have to do this week?", "What do you want to do in summer?",
    "Describe a hotel or a trip.", "You have a cold. What do you have to do?", "Which languages do you speak? What work would you like?", "How do you study Finnish?", "Describe a place in nature that you like.", "What did you do yesterday?", "What have you done this year?"];
  L.PROMPTS = PROMPTS;
  let n = L.store.get("prompt", 0) % PROMPTS.length;
  const prompt = el("p", { class: "prompt" }, PROMPTS[n]);
  const box = el("textarea", { id: "draft", rows: "8", lang: "fi", spellcheck: "false", placeholder: "Kirjoita tähän…", "aria-label": "Your Finnish text" });
  const button = el("button", { class: "primary", onclick: check }, "Check");
  const out = el("div", { "aria-live": "polite" });
  function setPrompt(i) { n = i; prompt.textContent = PROMPTS[n]; L.store.set("prompt", n); }
  box.value = L.store.get("draft", "");
  box.oninput = () => { L.store.set("draft", box.value); out.replaceChildren(); };
  const insert = (c) => { box.focus(); box.setRangeText(c, box.selectionStart, box.selectionEnd, "end"); box.oninput(); };

  view.append(el("h1", { class: "title" }, "Writing"), el("p", { class: "title-en" }, "Write in Finnish and check it"),
    el("div", { class: "row" }, prompt, el("button", { class: "ghost", onclick: () => setPrompt((n + 1) % PROMPTS.length) }, "Another prompt")),
    box, el("div", { class: "row" }, button, ["ä", "ö"].map((c) => el("button", { class: "ghost", "aria-label": "Insert " + c, onclick: () => insert(c) }, c)),
      el("a", { class: "ghost", href: "#speaking/free" }, "🎤 Speak it")), out,
    el("p", { class: "hint" }, "Your text stays on this computer. The check finds spelling mistakes and some grammar mistakes. It can't tell whether a sentence sounds natural, so a clean result doesn't always mean perfect Finnish."));

  async function check() {
    const text = box.value;
    if (!text.trim()) { out.replaceChildren(el("p", { class: "notice" }, "Write something first.")); return; }
    button.disabled = true;
    out.replaceChildren(el("p", { class: "muted" }, "Checking… The first check loads the Finnish checker (about 4 MB)."));
    let r;
    try { r = L.checkWriting(text, await L.getVoikko()); }
    catch (e) { out.replaceChildren(el("p", { class: "notice" }, "The checker couldn't start. " + e.message)); return; }
    finally { button.disabled = false; }
    if (box.value !== text) return;
    if (L.countsAsWriting(r.words)) L.note("written", n);
    L.log("writing", { prompt: PROMPTS[n], text, words: r.words, correctWords: r.correct,
      issues: r.issues.map((x) => ({ text: text.slice(x.start, x.end), message: x.message, suggestions: x.suggestions, likely: x.sure })) });
    render(text, r);
  }

  function render(text, r) {
    const marked = el("p", { class: "marked", lang: "fi" });
    let at = 0;
    r.issues.forEach((x) => { marked.append(text.slice(at, x.start), el("mark", { class: x.sure ? "" : "maybe" }, text.slice(x.start, x.end))); at = x.end; });
    marked.append(text.slice(at));
    const matchCase = (s, old) => (/^\p{Lu}/u.test(old) ? s[0].toUpperCase() + s.slice(1) : s);
    out.replaceChildren(
      el("h2", {}, r.issues.length ? `${r.issues.length} ${r.issues.length === 1 ? "thing" : "things"} to look at` : "No mistakes found"),
      el("p", { class: "muted" }, `${r.correct} of ${r.words} words spelled correctly`), marked,
      el("ul", { class: "issues" }, r.issues.map((x) => {
        const old = text.slice(x.start, x.end);
        return el("li", {}, el("strong", { lang: "fi" }, old), " ", el("span", { class: "tag " + (x.sure ? "retry" : "") }, x.sure ? "Likely mistake" : "Worth checking"),
          el("p", {}, x.message), x.suggestions.length ? el("div", { class: "chips" }, x.suggestions.map((s) => {
            const fixed = matchCase(s, old);
            return el("button", { class: "chip", lang: "fi", onclick: () => { box.setRangeText(fixed, x.start, x.end, "end"); L.store.set("draft", box.value); check(); } }, fixed);
          })) : "");
      })));
  }

  L.addToDraft = (t) => { box.value = (box.value.trimEnd() + "\n" + t).trim(); box.oninput(); };
  L.views = { ...L.views, writing: { show([i]) { if (PROMPTS[i]) setPrompt(Number(i)); box.focus(); } } };
})();
