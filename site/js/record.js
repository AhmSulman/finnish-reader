// Learning record: an activity log, checkpoints, and saving or loading it all as JSON.
// The top part needs no page access, so tests/logic.test.mjs covers it.
(() => {
  "use strict";
  const L = globalThis.Lukija;
  const MAX_LOG = 3000, MAX_CHECKPOINTS = 30;

  // What a checkpoint keeps, and the type each value must have. Permission to send speech
  // to the recogniser ("recognise") is left out on purpose, so a file can't switch it on.
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const flags = (v) => isObj(v) && Object.values(v).every((x) => typeof x === "boolean");
  const index = (v) => Number.isInteger(v) && v >= 0;
  const STATE = {
    words: flags, read: flags, lessons: flags, spoken: flags, written: flags, ticks: flags,
    draft: (v) => typeof v === "string", recent: (v) => Array.isArray(v) && v.every((x) => typeof x === "string"),
    prompt: index, idx: index, showEn: (v) => typeof v === "boolean",
    vocab: (v) => isObj(v) && Object.values(v).every((c) => isObj(c) && index(c.box) && c.box <= L.MAX_BOX && validTime(c.due)),
    myWords: (v) => Array.isArray(v) && v.every((w) => isObj(w) && typeof w.fi === "string" && w.fi && typeof w.en === "string"),
    cardSide: (v) => ["fi", "en"].includes(v),
    mode: (v) => ["fi-en", "en-fi", "fi"].includes(v), strict: (v) => ["relaxed", "normal", "strict"].includes(v),
  };
  L.STATE_KEYS = Object.keys(STATE);
  const cleanState = (s) => Object.fromEntries(Object.entries(isObj(s) ? s : {}).filter(([k, v]) => Object.hasOwn(STATE, k) && STATE[k](v)));
  const validTime = (t) => typeof t === "string" && !Number.isNaN(Date.parse(t));

  L.summarize = (log) => {
    const of = (t) => log.filter((e) => e.type === t);
    const pct = (n, d) => (d ? Math.round((100 * n) / d) : null);
    const ex = of("exercise"), sp = of("speaking"), wr = of("writing");
    const sure = [...sp, ...of("free-speaking")].map((e) => e.confidence).filter((c) => c > 0);
    const sum = (list, k) => list.reduce((n, e) => n + (Number(e[k]) || 0), 0);
    return {
      firstActivity: log[0]?.at || null, lastActivity: log.at(-1)?.at || null,
      daysActive: new Set(log.map((e) => new Date(e.at).toDateString())).size,
      textsPlayed: of("read").length, wordsLookedUp: new Set(of("lookup").map((e) => String(e.word).toLowerCase())).size,
      cardsReviewed: of("vocabulary").length, cardsKnownPercent: pct(of("vocabulary").filter((e) => e.knew).length, of("vocabulary").length), exerciseAnswers: ex.length, exerciseCorrectPercent: pct(ex.filter((e) => e.correct).length, ex.length),
      writingChecks: wr.length, wordsChecked: sum(wr, "words"), spellingCorrectPercent: pct(sum(wr, "correctWords"), sum(wr, "words")),
      speakingAttempts: sp.length, wordsUnderstoodPercent: pct(sum(sp, "good"), sum(sp, "total")),
      averageConfidencePercent: sure.length ? Math.round((100 * sure.reduce((a, b) => a + b, 0)) / sure.length) : null,
    };
  };

  L.makeRecord = ({ state, checkpoints, log, at }) => {
    const p = L.pathProgress(state);
    return {
      app: "lukija", version: 1, savedAt: at, summary: L.summarize(log),
      path: { tasksDone: p.done, tasksTotal: p.total, nextTask: p.next?.key || null,
        steps: L.STEPS.map((s) => ({ text: s.text, lesson: s.lesson, tasks: Object.fromEntries(L.stepTasks(s, state).map((t) => [t.id, t.done])) })) },
      state, checkpoints, activity: log,
    };
  };

  // Checks a loaded file and keeps only what this app understands. Throws a readable error.
  L.readRecord = (text) => {
    let r;
    try { r = JSON.parse(text); } catch { throw new Error("This file isn't valid JSON."); }
    if (!isObj(r) || r.app !== "lukija") throw new Error("This isn't a Lukija record.");
    if (r.version !== 1 || !isObj(r.state)) throw new Error("This record is from a version this page can't read.");
    return {
      state: cleanState(r.state),
      checkpoints: (Array.isArray(r.checkpoints) ? r.checkpoints : []).filter((c) => isObj(c) && validTime(c.at) && isObj(c.state))
        .map((c) => ({ at: c.at, name: String(c.name || "Checkpoint").slice(0, 80), state: cleanState(c.state) })),
      log: (Array.isArray(r.activity) ? r.activity : []).filter((e) => isObj(e) && validTime(e.at) && typeof e.type === "string"),
    };
  };
  // Joins two lists by time without repeating entries.
  L.mergeByTime = (a, b, max) => [...new Map([...a, ...b].map((x) => [JSON.stringify(x), x])).values()]
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at)).slice(-max);

  if (typeof document === "undefined") return;
  const { el, store } = L;
  const getLog = () => store.get("log", []), getChecks = () => store.get("checkpoints", []);
  // When the browser's storage is full, drop the oldest half of the log instead of losing the newest entry.
  function saveLog(log) {
    for (let list = log.slice(-MAX_LOG); ; list = list.slice(Math.ceil(list.length / 2))) {
      if (store.set("log", list)) return true;
      if (list.length < 2) return false;
    }
  }
  L.log = (type, data) => saveLog([...getLog(), { at: new Date().toISOString(), type, ...data }]);

  const readState = () => cleanState(Object.fromEntries(L.STATE_KEYS.map((k) => [k, store.get(k, null)])));
  function writeState(state) {
    for (const k of L.STATE_KEYS) { if (k in state) store.set(k, state[k]); else store.remove(k); }
  }
  function checkpoint(name) {
    return store.set("checkpoints", [...getChecks(), { at: new Date().toISOString(), name, state: readState() }].slice(-MAX_CHECKPOINTS));
  }
  function download() {
    const now = new Date(), pad = (n) => String(n).padStart(2, "0");
    const record = L.makeRecord({ state: readState(), checkpoints: getChecks(), log: getLog(), at: now.toISOString() });
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const a = el("a", { href: url, download: `lukija-record-${stamp}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const toast = document.getElementById("toast");
  let toastTimer = 0;
  function say(text) { toast.textContent = text; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 5000); }
  const FULL = "This browser's storage is full or blocked, so the checkpoint wasn't kept.";
  function afterRestore(message) {
    try { sessionStorage.setItem("lukija.message", message); } catch { /* only the message is lost */ }
    location.reload();  // every tab re-reads its saved state
  }
  try { const m = sessionStorage.getItem("lukija.message"); if (m) { sessionStorage.removeItem("lukija.message"); say(m); } } catch { /* storage blocked */ }

  document.getElementById("save").onclick = () => {
    const kept = checkpoint("Saved");
    download();
    say(kept ? "Checkpoint saved. Your JSON record is downloading." : FULL + " Your JSON record is still downloading.");
    if (location.hash.startsWith("#path")) L.views.path.show();
  };

  async function loadFile(file) {
    if (!file) return;
    try {
      if (file.size > 20e6) throw new Error("This file is too large to be a Lukija record.");
      const r = L.readRecord(await file.text());
      if (!checkpoint("Before loading a file")) throw new Error(FULL + " Nothing was loaded.");
      store.set("checkpoints", L.mergeByTime(getChecks(), r.checkpoints, MAX_CHECKPOINTS));
      saveLog(L.mergeByTime(getLog(), r.log, MAX_LOG));
      writeState(r.state);
      afterRestore("Record loaded. Your earlier progress is kept as a checkpoint.");
    } catch (e) { say(e.message); }
  }

  // Shown at the bottom of the Path tab.
  L.recordPanel = () => {
    const s = L.summarize(getLog()), show = (v) => (v === null ? "–" : v + "%");
    const file = el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: (e) => { loadFile(e.target.files[0]); e.target.value = ""; } });
    const name = el("input", { type: "text", maxlength: "80", placeholder: "Name this checkpoint (optional)", "aria-label": "Checkpoint name" });
    const facts = [["Days active", s.daysActive], ["Words looked up", s.wordsLookedUp], ["Cards reviewed", s.cardsReviewed], ["Exercises correct", show(s.exerciseCorrectPercent)],
      ["Writing checks", s.writingChecks], ["Spelling correct", show(s.spellingCorrectPercent)], ["Speaking attempts", s.speakingAttempts],
      ["Words understood", show(s.wordsUnderstoodPercent)], ["Average confidence", show(s.averageConfidencePercent)]];
    return el("section", { class: "record-panel" }, el("h2", {}, "Your record"),
      el("dl", { class: "facts" }, facts.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, String(v))))),
      el("form", { class: "row", onsubmit: (e) => { e.preventDefault(); say(checkpoint(name.value.trim() || "Checkpoint") ? "Checkpoint saved." : FULL); L.views.path.show(); } },
        name, el("button", { class: "ghost" }, "Save checkpoint")),
      el("div", { class: "row" }, el("button", { class: "ghost", onclick: download }, "Download JSON"), el("button", { class: "ghost", onclick: () => file.click() }, "Load JSON"), file),
      el("ul", { class: "checkpoints" }, getChecks().map((c, i) => ({ c, i })).reverse().map(({ c, i }) => {
        const p = L.pathProgress(c.state);
        const remove = el("button", { class: "ghost small", onclick: () => {
          if (remove.textContent === "Delete") { remove.textContent = "Really delete?"; return; }
          store.set("checkpoints", getChecks().filter((_, j) => j !== i)); L.views.path.show();
        } }, "Delete");
        return el("li", {}, el("div", {}, el("strong", {}, c.name), el("div", { class: "muted small-text" }, `${new Date(c.at).toLocaleString()} · ${p.done} of ${p.total} tasks`)),
          el("button", { class: "ghost small", onclick: () => {
            if (!checkpoint("Before going back")) { say(FULL + " Nothing was changed."); return; }
            writeState(c.state); afterRestore(`Went back to “${c.name}”. Your newer progress is kept as a checkpoint.`);
          } }, "Go back to this"), remove);
      })),
      el("p", { class: "hint" }, `Your record stays in this browser until you save it. The JSON file includes what you wrote and what the recogniser heard, but no audio. The newest ${MAX_CHECKPOINTS} checkpoints and ${MAX_LOG} activities are kept.`));
  };
})();
