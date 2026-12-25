// Speaking tab: listen, record, compare, and see which words were recognised.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el } = L;
  const view = document.getElementById("view-speaking");
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const ALL = L.DATA.paragraphs.flatMap((p) => p.sentences.map((s, i) => ({ ...s, key: `${p.id}/${i}`, title: p.title.fi })));
  let index = 0, session = null, clipUrl = null;
  const mine = new Audio();

  // "yes": recognise speech. "no": record only. null: not asked yet.
  const consent = () => (Recognition ? L.store.get("recognise", null) : "no");

  function dropClip() { mine.pause(); if (clipUrl) URL.revokeObjectURL(clipUrl); clipUrl = null; }
  function cancel() { const s = session; session = null; if (s) s.abort(); dropClip(); }

  // Records and recognises together. done({clip, alternatives, error}) is called once.
  async function start({ long, onLive, done }) {
    L.stopAll(); cancel();
    const me = (session = { abort() { me.dead = true; me.stop(); }, stop() {} });
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) {
      if (session !== me) return;
      session = null;
      done({ error: e.name === "NotFoundError" ? "No microphone was found." : "The microphone is blocked. Allow it from the icon beside the web address, then try again." });
      return;
    }
    if (me.dead) { stream.getTracks().forEach((t) => t.stop()); return; }
    const chunks = [], finals = [];
    const recorder = new MediaRecorder(stream);
    let rec = null, error = null, waiting = 1, finished = false, timer = 0, guard = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer); clearTimeout(guard);
      stream.getTracks().forEach((t) => t.stop());
      if (me.dead) return;
      session = null;
      if (chunks.length) clipUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      done({ clip: clipUrl, alternatives: finals.length ? join(finals) : [], error });
    };
    const part = () => { if (--waiting <= 0) finish(); };
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = part;
    me.stop = () => {
      if (recorder.state !== "inactive") recorder.stop();
      if (rec) { try { rec.stop(); } catch { /* already stopped */ } }
      guard ||= setTimeout(finish, 6000);  // never wait forever for the recogniser
    };
    if (consent() === "yes") {
      rec = new Recognition();
      rec.lang = "fi-FI"; rec.maxAlternatives = 5; rec.interimResults = true; rec.continuous = !!long;
      waiting = 2;
      rec.onresult = (e) => {
        let live = "";
        finals.length = 0;
        for (const r of e.results) { live += r[0].transcript + " "; if (r.isFinal) finals.push([...r].map((a) => ({ transcript: a.transcript, confidence: a.confidence }))); }
        onLive?.(live.trim());
      };
      rec.onerror = (e) => {
        error = { "no-speech": "I didn't hear anything. Try again a little closer to the microphone.", network: "The speech service couldn't be reached. You can still compare the recordings.",
          "not-allowed": "This browser blocked speech recognition. You can still compare the recordings.", "service-not-allowed": "This browser blocked speech recognition. You can still compare the recordings.",
          "language-not-supported": "This browser can't recognise Finnish. You can still compare the recordings.", "audio-capture": "The microphone didn't send any sound." }[e.error] || null;
        if (["network", "not-allowed", "service-not-allowed", "language-not-supported"].includes(e.error)) me.failed = true;
      };
      // If recognition itself fails, keep recording until the user presses Stop.
      rec.onend = () => { rec = null; if (!me.failed && recorder.state !== "inactive") recorder.stop(); part(); };
    }
    recorder.start();
    if (rec) { try { rec.start(); } catch { rec = null; waiting = 1; } }
    timer = setTimeout(me.stop, long ? 60000 : 20000);
  }

  // Longer speech arrives in pieces: join the top guesses, then the second guesses, and so on.
  function join(pieces) {
    return Array.from({ length: Math.max(...pieces.map((p) => p.length)) }, (_, k) => {
      const picks = pieces.map((p) => p[k] || p[0]);
      return { transcript: picks.map((p) => p.transcript.trim()).join(" "), confidence: Math.min(...picks.map((p) => p.confidence || 0)) };
    });
  }

  function askConsent(next) {
    return el("div", { class: "notice" }, el("p", {}, el("strong", {}, "Turn on word feedback?")),
      el("p", {}, "To show which words were understood, your browser turns speech into text. Chrome normally sends your voice to Google for this, and other browsers may use their own service. Without it, you can still record yourself and compare, and nothing leaves this computer."),
      el("div", { class: "row" }, el("button", { class: "primary", onclick: () => { L.store.set("recognise", "yes"); next(); } }, "Turn on"),
        el("button", { class: "ghost", onclick: () => { L.store.set("recognise", "no"); next(); } }, "Just record")));
  }
  function consentToggle(redraw) {
    if (!Recognition) return el("p", { class: "muted" }, "This browser can't recognise speech, but you can still record and compare. Chrome can do both.");
    const c = el("input", { type: "checkbox" });
    c.checked = consent() === "yes";
    c.onchange = () => { L.store.set("recognise", c.checked ? "yes" : "no"); redraw(); };
    return el("label", { class: "toggle" }, c, " Word feedback (Chrome normally sends your voice to Google)");
  }
  const badge = (c) => { const x = L.confidenceLabel(c); return el("span", { class: "tag conf-" + x.level, title: "How sure the speech recogniser was. It isn't a grade." }, x.text); };

  function recordButton(out, options) {
    const b = el("button", { class: "primary record" }, "● Record");
    const reset = () => { b.textContent = "● Record"; b.classList.remove("on"); };
    b.onclick = async () => {
      if (session) { session.stop(); b.textContent = "Listening back…"; return; }
      if (consent() === null) { out.replaceChildren(askConsent(() => { options.redraw(); })); return; }
      b.textContent = "■ Stop"; b.classList.add("on");
      const live = el("p", { class: "muted", lang: "fi" }, "Speak now…");
      out.replaceChildren(live);
      await start({ long: options.long, onLive: (t) => { live.textContent = t; }, done: (r) => { reset(); options.done(r); } });
    };
    return b;
  }
  const playMine = (url) => { L.stopAll(); mine.src = url; mine.play().catch(() => {}); };
  const tabs = (free) => el("div", { class: "seg" }, el("a", { href: "#speaking", "aria-current": free ? null : "true" }, "Repeat a sentence"),
    el("a", { href: "#speaking/free", "aria-current": free ? "true" : null }, "Speak freely"));

  function repeat() {
    cancel();
    const s = ALL[index], out = el("div", { "aria-live": "polite" });
    let last = null;
    const picker = el("select", { "aria-label": "Choose a sentence", onchange: (e) => go(Number(e.target.value)) },
      ALL.map((x, i) => el("option", { value: i, selected: i === index }, `${i + 1}. ${x.fi}`)));
    const strict = el("select", { "aria-label": "How strict", onchange: (e) => { L.store.set("strict", e.target.value); if (last) results(last); } },
      [["relaxed", "Relaxed (best for accents)"], ["normal", "Normal"], ["strict", "Strict"]].map(([v, t]) => el("option", { value: v, selected: v === L.store.get("strict", "relaxed") }, t)));

    function results(r) {
      last = r;
      if (r.clip) L.note("spoken", s.key);
      const nodes = [];
      if (r.error) nodes.push(el("p", { class: "notice" }, r.error));
      if (r.clip) nodes.push(el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => { mine.pause(); L.sayFinnish(s.fi); } }, "▶ Example"), el("button", { class: "ghost", onclick: () => playMine(r.clip) }, "▶ My voice")));
      if (r.alternatives?.length) {
        const a = L.bestAttempt(s.fi, r.alternatives, L.store.get("strict", "relaxed"));
        const low = L.confidenceLabel(a.confidence).level === "low";
        if (!r.logged) {
          r.logged = true;
          L.log("speaking", { sentence: s.key, expected: s.fi, heard: a.transcript, confidence: a.confidence || null, confidenceLabel: L.confidenceLabel(a.confidence).level,
            matching: L.store.get("strict", "relaxed"), good: a.good, total: a.total, words: a.words });
        }
        r.fine ||= new Set();
        const good = a.words.filter((w, i) => r.fine.has(i) || w.status === "got" || (w.status === "close" && L.store.get("strict", "relaxed") !== "strict")).length;
        nodes.push(el("h2", {}, good === a.total ? "Hienoa! Understood." : `${good} of ${a.total} words understood `), el("p", {}, badge(a.confidence)));
        if (low) nodes.push(el("p", { class: "notice" }, "The recogniser wasn't sure what it heard, so don't read much into the words below. Background noise is a common reason."));
        nodes.push(el("ul", { class: "heard" }, a.words.map((w, i) => {
          const status = r.fine.has(i) ? "got" : w.status;
          return el("li", { class: status }, el("button", { class: "word", lang: "fi", title: "Hear this word", onclick: () => { mine.pause(); L.sayFinnish(w.word); } }, w.word),
            el("span", {}, r.fine.has(i) ? "Counted" : status === "got" ? "Got it" : status === "close" ? `Close, heard “${w.heard}”` : (low ? "Not sure" : "Try again") + (w.heard ? `, heard “${w.heard}”` : "")),
            status !== "got" && el("button", { class: "ghost small", onclick: () => { r.fine.add(i); L.log("speaking-override", { sentence: s.key, word: w.word, heard: w.heard }); results(r); } }, "I said it right"));
        })), el("p", { class: "muted" }, "Heard: ", el("span", { lang: "fi" }, a.transcript)));
      } else if (r.clip && !r.logged) { r.logged = true; L.log("recording", { sentence: s.key, expected: s.fi }); }
      if (r.clip && !r.error && !r.alternatives?.length) nodes.push(el("p", { class: "muted" }, consent() === "yes" ? "No words were recognised. Compare the two recordings, or try again." : "Play both and compare. Listen for long sounds such as aa and pp."));
      out.replaceChildren(...nodes);
    }
    view.replaceChildren(el("h1", { class: "title" }, "Speaking"), tabs(false),
      el("div", { class: "row" }, el("button", { class: "icon", "aria-label": "Previous sentence", disabled: index === 0, onclick: () => go(index - 1) }, "‹"), picker,
        el("button", { class: "icon", "aria-label": "Next sentence", disabled: index === ALL.length - 1, onclick: () => go(index + 1) }, "›")),
      el("p", { class: "fi big", lang: "fi" }, s.fi), el("p", { class: "en" }, s.en),
      el("div", { class: "row" }, el("button", { class: "ghost", onclick: () => { cancel(); repeat(); L.sayFinnish(s.fi); } }, "▶ Listen"),
        el("button", { class: "ghost", onclick: () => { cancel(); repeat(); L.sayFinnish(s.fi, L.SLOW); } }, "▶ Slow"), recordButton(out, { done: results, redraw: repeat })),
      out, el("label", { class: "toggle" }, "Matching: ", strict), consentToggle(repeat),
      el("p", { class: "hint" }, "An accent is fine. This shows whether a computer understood you. It isn't a pronunciation grade."));
  }

  function free() {
    cancel();
    const out = el("div", { "aria-live": "polite" });
    const prompt = L.PROMPTS[L.store.get("prompt", 0) % L.PROMPTS.length];
    view.replaceChildren(el("h1", { class: "title" }, "Speaking"), tabs(true), el("p", { class: "prompt" }, prompt),
      el("div", { class: "row" }, recordButton(out, { long: true, redraw: free, done: (r) => {
        const t = r.alternatives?.[0];
        if (t) L.log("free-speaking", { prompt, heard: t.transcript, confidence: t.confidence || null, confidenceLabel: L.confidenceLabel(t.confidence).level });
        out.replaceChildren(...[r.error && el("p", { class: "notice" }, r.error),
          r.clip && el("button", { class: "ghost", onclick: () => playMine(r.clip) }, "▶ My voice"),
          t && el("div", {}, el("p", { class: "marked", lang: "fi" }, t.transcript), el("p", {}, badge(t.confidence)),
            el("button", { class: "primary", onclick: () => { L.addToDraft(t.transcript); location.hash = "#writing"; } }, "Add to Writing and check it")),
          !t && !r.error && el("p", { class: "muted" }, consent() === "yes" ? "No words were recognised. Try again." : "Turn on word feedback to change speech into text.")].filter(Boolean));
      } })), out, consentToggle(free),
      el("p", { class: "hint" }, "Speak for up to a minute. Recognised text has no punctuation, so add it in the Writing tab."));
  }

  function go(i) { location.hash = "#speaking/" + ALL[i].key; }
  L.views = { ...L.views, speaking: {
    show(args) {
      if (args[0] === "free") return free();
      const i = ALL.findIndex((x) => x.key === args.join("/"));
      if (i >= 0) index = i;
      repeat();
    },
    hide: cancel,
  } };
})();
