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
  const SLOW = 0.7;  // speed of the "Slow" buttons

  function voiceFor(lang) {
    if (!("speechSynthesis" in window)) return null;
    const want = LANG[lang].toLowerCase();
    const voices = speechSynthesis.getVoices();
    return voices.find((v) => v.lang.toLowerCase() === want)
        || voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || null;
  }

  function speak(text, lang, rate = 1) {
    return new Promise((resolve) => {
      const voice = voiceFor(lang);
      if (!voice) {
        if (lang === "fi") showNotice("This browser has no Finnish voice, so Finnish can't play in this demo. The Piper audio from build.py fixes that.");
        return resolve();
      }
      usedFallback = true;
      updateSource();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; u.rate = rate;
      u.onend = u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }

  function playFile(path, speed = 1) {
    return new Promise((resolve, reject) => {
      player.onended = player.onpause = () => resolve();
      player.onerror = () => reject(new Error("audio failed: " + path));
      player.src = DATA.audioBase + path;
      player.playbackRate = speed;
      player.play().catch(reject);
    });
  }

  // Play a clip, or speak the text when there is no clip or it fails to load.
  async function say(path, text, lang, rate) {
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
    store.set("idx", state.idx);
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
    els.source.textContent = clips && !usedFallback ? "Audio: Piper, fi_FI harri voice (CC0)"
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
  Object.assign(globalThis.Lukija, { DATA, store, say, stopAll, SLOW });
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
