// Lukija: a static Finnish reader.
// Reads window.READER_DATA (site/data.js, made by tools/build.py).
// Plays Piper clips from site/audio/ when they exist, and falls back to the
// browser's own speech voices when they don't.
(() => {
  "use strict";

  const DATA = window.READER_DATA;
  const $ = (id) => document.getElementById(id);
  const els = {
    reader: $("reader"), title: $("title"), titleEn: $("title-en"), list: $("sentences"),
    picker: $("picker"), prev: $("prev"), next: $("next"), play: $("play"),
    showEn: $("show-en"), notice: $("notice"), source: $("audio-source"), credits: $("credits"),
  };
  const modeButtons = [...document.querySelectorAll(".seg button")];

  // ---------------------------------------------------------------- settings
  const store = {
    get(k, d) { try { const v = localStorage.getItem("lukija." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("lukija." + k, JSON.stringify(v)); return true; } catch { return false; /* blocked or full */ } },
    remove(k) { try { localStorage.removeItem("lukija." + k); } catch { /* storage blocked */ } },
  };
  const state = {
    idx: Math.min(store.get("idx", 0), DATA.paragraphs.length - 1),
    showEn: store.get("showEn", true),
    mode: store.get("mode", "fi-en"),
    run: 0,          // bumps on every stop, so stale playback loops end
    busy: false,     // a sentence or paragraph is playing
  };

  // ---------------------------------------------------------------- audio
  const player = new Audio();
  player.preload = "auto";
  const LANG = { fi: "fi-FI", en: "en-US" };
  let usedFallback = false;
  const NO_VOICE = "This text has no recording, and this browser has no Finnish voice. Open Lukija in Microsoft Edge to hear it.";
  const SLOW = 0.7;  // speed of the "Slow" buttons

  // The Finnish voice, picked on the Home tab. "" means the recorded clips.
  const voices = () => ("speechSynthesis" in window ? speechSynthesis.getVoices() : []);
  const voicesIn = (lang) => voices().filter((v) => globalThis.Lukija.speaks(v, lang)).sort((a, b) => a.name.localeCompare(b.name));
  // Until one is picked, use a Microsoft voice where there is one: the recorded clips are unclear on some single words.
  const wanted = (lang) => lang !== "fi" ? ""
    : store.get("voice-fi", null) ?? voicesIn("fi").find((v) => v.name.startsWith("Microsoft"))?.voiceURI ?? "";
  let silent = "";  // a chosen voice that didn't start, so clips are used until the page reloads
  let clipSpeed = 1;  // the playing clip's own speed, before the speed bar
  const pace = () => { const s = Number(store.get("speed", 1)); return s >= 0.5 && s <= 1.5 ? s : 1; };
  const voiceFor = (lang) => globalThis.Lukija.pickVoice(voices(), LANG[lang], wanted(lang));
  const chosen = (lang) => !!wanted(lang) && wanted(lang) !== silent && voices().some((v) => v.voiceURI === wanted(lang));

  function speak(text, lang, rate = 1) {
    return new Promise((resolve) => {
      const voice = voiceFor(lang);
      if (!voice) {
        if (lang === "fi") showNotice(NO_VOICE);
        return resolve();
      }
      if (!chosen(lang)) usedFallback = true;
      updateSource();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; u.rate = rate * pace();
      // Resolves to false when the voice never started, so a clip can play instead.
      const run = state.run;
      const wait = setTimeout(() => {
        if (run !== state.run) return resolve(true);
        silent = voice.voiceURI;
        speechSynthesis.cancel();
        updateSource();
        resolve(false);
      }, 9000);  // online voices can take 5 s to start on a busy connection
      u.onstart = () => clearTimeout(wait);
      u.onend = () => { clearTimeout(wait); resolve(true); };
      u.onerror = (e) => { clearTimeout(wait); resolve(run !== state.run || ["interrupted", "canceled"].includes(e.error)); };
      speechSynthesis.speak(u);
    });
  }

  function playFile(path, speed = 1) {
    return new Promise((resolve, reject) => {
      player.onended = player.onpause = () => resolve();
      player.onerror = () => reject(new Error("audio failed: " + path));
      player.src = DATA.audioBase + path;
      clipSpeed = speed;
      player.playbackRate = speed * pace();
      player.play().catch(reject);
    });
  }

  // Play a clip, or speak the text when there is no clip or it fails to load.
  async function say(path, text, lang, rate) {
    if (path && chosen(lang)) {
      const run = state.run;
      if (await speak(text, lang, rate) || run !== state.run) return;
    }
    if (path) {
      try { await playFile(path, rate === SLOW ? SLOW : 1); return; } catch { /* fall through to speech */ }
    }
    await speak(text, lang, rate);
  }

  function stopAll() {
    state.run++;
    state.busy = false;
    player.pause();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    document.querySelectorAll(".sentence.playing").forEach((n) => n.classList.remove("playing"));
    els.play.textContent = "▶ Play paragraph";
  }

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  async function playSentence(i, run) {
    const s = DATA.paragraphs[state.idx].sentences[i];
    const node = els.list.children[i];
    node.classList.add("playing");
    node.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const order = state.mode === "en-fi" ? ["en", "fi"] : state.mode === "fi" ? ["fi"] : ["fi", "en"];
    for (let k = 0; k < order.length; k++) {
      if (run !== state.run) return;
      const lang = order[k];
      await say(s.audio[lang], s[lang], lang);
      if (k < order.length - 1) await pause(450);
    }
    node.classList.remove("playing");
  }

  async function playOne(i) {
    stopAll();
    const run = state.run;
    state.busy = true;
    await playSentence(i, run);
    if (run === state.run) state.busy = false;
  }

  async function playParagraph() {
    if (state.busy) { stopAll(); return; }
    stopAll();
    const run = state.run;
    state.busy = true;
    els.play.textContent = "■ Stop";
    const n = DATA.paragraphs[state.idx].sentences.length;
    for (let i = 0; i < n; i++) {
      if (run !== state.run) return;
      await playSentence(i, run);
      if (i < n - 1) await pause(700);
    }
    if (run === state.run) { stopAll(); const { id } = DATA.paragraphs[state.idx]; globalThis.Lukija.note?.("read", id); globalThis.Lukija.log?.("read", { text: id, mode: state.mode }); }
  }

  // Word clips: hovering only plays when nothing else is playing, so a stray
  // mouse doesn't cut into a sentence. A click or tap always plays.
  let hoverTimer = 0;
  async function playWord(span, force) {
    if (state.busy && !force) return;
    if (force) stopAll();
    const key = span.textContent.toLowerCase();
    span.classList.add("sounding");
    await say(DATA.words[key], key, "fi", 0.85);
    span.classList.remove("sounding");
  }

  // ---------------------------------------------------------------- render
  function render() {
    stopAll();
    const p = DATA.paragraphs[state.idx];
    els.title.textContent = p.title.fi;
    els.titleEn.textContent = p.title.en;
    els.picker.value = String(state.idx);
    els.prev.disabled = state.idx === 0;
    els.next.disabled = state.idx === DATA.paragraphs.length - 1;
    els.list.replaceChildren(...p.sentences.map((s, i) => {
      const li = document.createElement("li");
      li.className = "sentence";
      const btn = document.createElement("button");
      btn.className = "say"; btn.textContent = "▶";
      btn.setAttribute("aria-label", "Play sentence " + (i + 1));
      btn.onclick = () => playOne(i);
      const fi = document.createElement("div");
      fi.className = "fi"; fi.lang = "fi";
      for (const [text, isWord] of s.tokens) {
        if (!isWord) { fi.append(text); continue; }
        const w = document.createElement("span");
        w.className = "w"; w.textContent = text;
        fi.append(w);
      }
      const en = document.createElement("div");
      en.className = "en"; en.lang = "en"; en.textContent = s.en;
      const mic = document.createElement("a");
      mic.className = "mic"; mic.textContent = "🎤"; mic.title = "Practise saying this";
      mic.href = `#speaking/${p.id}/${i}`;
      mic.setAttribute("aria-label", "Practise saying sentence " + (i + 1));
      li.append(btn, fi, mic, en);
      return li;
    }));
    drawWords(p);
    checkVoice();
    store.set("idx", state.idx);
  }

  // The new words, shown before the text.
  function drawWords(p) {
    const box = $("new-words"), add = (parent, tag, props) => parent.appendChild(Object.assign(document.createElement(tag), props));
    box.replaceChildren(); box.hidden = !p.newWords.length;
    add(box, "summary", { textContent: `New words (${p.newWords.length})` });
    const list = add(box, "ul", {}), known = () => !!store.get("words", {})[p.id];
    for (const { fi, en } of p.newWords) {
      const li = add(list, "li", {});
      const b = add(li, "button", { className: "try-word", textContent: fi, lang: "fi", onclick: () => { stopAll(); say(DATA.words[fi.toLowerCase()], fi, "fi", 0.85); } });
      b.setAttribute("aria-label", "Hear " + fi);
      add(li, "span", { className: "muted", textContent: en });
    }
    const done = add(box, "button", { className: "ghost small", textContent: known() ? "✓ You know these words" : "I know these words" });
    done.onclick = () => { globalThis.Lukija.note?.("words", p.id); globalThis.Lukija.log?.("words", { text: p.id }); done.textContent = "✓ You know these words"; };
    box.open = !known();
  }

  // Some texts have no recording, and some browsers have no Finnish voice.
  function checkVoice() {
    if (DATA.paragraphs[state.idx].sentences.some((s) => !s.audio.fi) && !voiceFor("fi")) showNotice(NO_VOICE);
    else els.notice.hidden = true;
  }

  function applyPrefs() {
    els.reader.classList.toggle("hide-en", !state.showEn);
    els.showEn.checked = state.showEn;
    modeButtons.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === state.mode)));
    store.set("showEn", state.showEn);
    store.set("mode", state.mode);
  }

  function showNotice(msg) { els.notice.textContent = msg; els.notice.hidden = false; }

  function updateSource() {
    const clips = Object.values(DATA.words).filter(Boolean).length;
    els.source.textContent = chosen("fi") ? "Finnish voice: " + voiceFor("fi").name
      : clips && !usedFallback ? "Audio: Piper, fi_FI harri voice (CC0)"
      : clips ? "Audio: Piper, with browser voice for missing clips"
      : "Audio: browser voice (demo). Run build.py --audio for Piper.";
  }

  // ---------------------------------------------------------------- events
  function go(delta) {
    const n = state.idx + delta;
    if (n < 0 || n >= DATA.paragraphs.length) return;
    state.idx = n; render();
  }

  els.list.addEventListener("pointerover", (e) => {
    const w = e.target.closest(".w");
    if (!w || e.pointerType !== "mouse") return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => playWord(w, false), 180);
  });
  els.list.addEventListener("pointerout", (e) => {
    if (e.target.closest(".w")) clearTimeout(hoverTimer);
  });
  els.list.addEventListener("click", (e) => {
    const w = e.target.closest(".w");
    if (w) { clearTimeout(hoverTimer); playWord(w, true); globalThis.Lukija.showWord?.(w.textContent); }
  });

  els.prev.onclick = () => go(-1);
  els.next.onclick = () => go(1);
  els.picker.onchange = () => { state.idx = Number(els.picker.value); render(); };
  els.play.onclick = playParagraph;
  els.showEn.onchange = () => { state.showEn = els.showEn.checked; applyPrefs(); };
  modeButtons.forEach((b) => b.onclick = () => { state.mode = b.dataset.mode; applyPrefs(); });

  document.addEventListener("keydown", (e) => {
    if (els.reader.hidden || e.target.closest("select, input, textarea, a, button") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === " ") { e.preventDefault(); playParagraph(); }
    else if (e.key.toLowerCase() === "e") { state.showEn = !state.showEn; applyPrefs(); }
  });

  // Shared with the other tabs (site/js/*.js).
  const applyTheme = () => { const t = store.get("theme", ""); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
  applyTheme();
  const prefs = {
    voice: () => wanted("fi"), setVoice(v) { stopAll(); silent = ""; store.set("voice-fi", v); updateSource(); },
    speed: pace, setSpeed(v) { store.set("speed", v); player.playbackRate = clipSpeed * pace(); },
    mode: () => state.mode, setMode(v) { state.mode = v; applyPrefs(); },
    showEn: () => state.showEn, setShowEn(v) { state.showEn = v; applyPrefs(); },
    theme: () => store.get("theme", ""), setTheme(v) { store.set("theme", v); applyTheme(); },
  };
  if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", () => { updateSource(); checkVoice(); });
  Object.assign(globalThis.Lukija, { DATA, store, say, stopAll, SLOW, prefs, voicesIn });
  globalThis.Lukija.views = { reader: { show([id]) {
    const i = DATA.paragraphs.findIndex((p) => p.id === id);
    if (i >= 0 && i !== state.idx) { state.idx = i; render(); }
  } } };

  // ---------------------------------------------------------------- start
  els.picker.replaceChildren(...DATA.paragraphs.map((p, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${i + 1}. ${p.title.fi}${p.title.en ? " (" + p.title.en + ")" : ""}`;
    return o;
  }));
  const own = DATA.paragraphs.some((p) => p.source === "own");
  els.credits.textContent = [own ? "Starter texts written for Lukija" : "", ...DATA.credits].filter(Boolean).join(" · ");
  if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};  // wakes up voice loading in some browsers
  applyPrefs();
  render();
  updateSource();
})();
