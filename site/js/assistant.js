// The assistant sidebar. It uses Poro 2, a free Finnish model running in LM Studio on this
// computer, or the user's ChatGPT account. All requests go through tools/serve.py, which
// keeps the ChatGPT tokens. This page never sees them.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el, store } = L;
  const panel = document.getElementById("assistant"), toggle = document.getElementById("assistant-toggle");
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const STOPPED = "Lukija isn't running. Double-click Lukija.bat to start it, then try again.";
  const USAGE = "https://chatgpt.com/settings/usage";
  const link = (href, text, cls) => el("a", { href, target: "_blank", rel: "noopener", class: cls }, text);
  let account = null, poro = null, using = store.get("assistantUses", "poro"), models = [], chat = [], running = null, problem = "";

  async function api(path, body) {
    let r;
    try {
      r = await fetch(path[0] === "/" ? path : "/api/chatgpt/" + path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch { throw Object.assign(new Error(STOPPED), { code: "stopped" }); }
    if (r.headers.get("Content-Type")?.startsWith("application/x-ndjson")) return r;
    const data = await r.json().catch(() => null);
    if (!data) throw new Error("Close Lukija's window and start Lukija.bat again to turn on the assistant.");
    if (!r.ok) throw Object.assign(new Error(data.message || "Something went wrong. Please try again."), { code: data.error });
    return data;
  }

  const body = el("div", { class: "assistant-body" });
  panel.append(el("div", { class: "assistant-head" }, el("h2", {}, "Finnish assistant"),
    el("button", { class: "icon", "aria-label": "Close the assistant", onclick: () => open(false) }, "×")), body);

  function open(on, focus = true) {
    panel.hidden = !on;
    document.body.classList.toggle("with-assistant", on);
    toggle.setAttribute("aria-expanded", String(on));
    store.set("assistant", on);
    if (on) { if (!account) load(); if (focus) (panel.querySelector("textarea") || panel.querySelector("button")).focus(); }
    else if (focus) toggle.focus();
  }
  toggle.onclick = () => open(panel.hidden);
  panel.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") open(false); });

  async function load() {
    if (!local) return drawHosted();
    body.replaceChildren(el("p", { class: "muted" }, "Loading…"));
    try {
      problem = "";
      [poro, account] = await Promise.all([api("/api/local/status"), api("status")]);
      models = using === "chatgpt" && account.plan ? (await api("models")).models : [];
    } catch (e) {
      problem = e.message;
      if (e.code === "signed_out") account = { signedIn: false };
    }
    draw();
  }

  // The website can't sign in itself, so its button starts Lukija.bat through a lukija: link.
  const startButton = (text) => el("button", { class: "chatgpt-button", onclick: () => { location.href = "lukija:login"; } }, text);
  const onWindows = /Windows/.test(navigator.userAgent);
  function drawHosted() {
    const why = el("p", { class: "muted" }, "OpenAI lets public websites offer ChatGPT sign-in only after approving them, so the assistant runs in the copy of Lukija on your own computer. That copy will also offer Poro 2, a free Finnish model that needs no account. It is slow, and its explanations are sometimes wrong. Progress you made here stays here; use Save and Load JSON to move it.");
    if (!onWindows) return body.replaceChildren(el("p", {}, "The ChatGPT assistant works only when Lukija runs on a Windows computer."), why);
    body.replaceChildren(el("p", {}, "Ask about words and grammar, or have your Finnish corrected."),
      startButton("Continue with ChatGPT"),
      el("p", {}, "This starts Lukija on your computer and opens the sign-in. If your browser asks, choose Open."),
      el("h3", {}, "First time, or nothing happens?"),
      el("ol", {}, el("li", {}, link("https://github.com/AhmSulman/finnish-reader/archive/refs/heads/main.zip", "Download Lukija"), " and extract the ZIP file."),
        el("li", {}, "Double-click ", el("strong", {}, "Lukija.bat"), " once. It needs Python 3.11, 3.12 or 3.13."),
        el("li", {}, "After that, the button above works.")), why);
  }

  function use(which) { using = which; store.set("assistantUses", which); chat = []; account = null; return load(); }

  async function startPoro(e) {
    using = "poro";
    store.set("assistantUses", using);
    e.target.disabled = true;
    e.target.textContent = "Starting… this can take a minute";
    try { poro = await api("/api/local/start", {}); problem = ""; } catch (err) { problem = err.message; }
    draw();
  }

  async function signIn(newAccount) {
    try {
      const { url } = await api("login", { newAccount });
      sessionStorage.setItem("lukija.return", location.hash);
      location.href = url;
    } catch (e) { problem = e.message; draw(); }
  }

  function draw() {
    const trouble = problem === STOPPED && onWindows
      ? el("div", { class: "notice", role: "alert" }, el("p", {}, STOPPED), startButton("Start Lukija"))
      : problem && el("p", { class: "notice", role: "alert" }, problem);
    if (!account) return body.replaceChildren(trouble || "", el("button", { class: "ghost", onclick: load }, "Try again"));
    if (using === "chatgpt" ? account.plan : poro?.ready) return drawChat(trouble);
    body.replaceChildren(...[trouble,
      el("p", {}, "Ask about words and grammar, or have your Finnish corrected."),
      el("h3", {}, "Free Finnish model"),
      poro?.installed
        ? el("button", { class: "primary", onclick: startPoro }, "Start")
        : el("p", {}, "Not installed yet. Close Lukija, open a terminal in its folder and run ", el("code", {}, "run.bat assistant"), ". It downloads about 6 GB."),
      el("p", { class: "muted" }, "Poro 2 was trained on Finnish in Finland. It runs on this computer with no account, no subscription and no internet, but it's slower than ChatGPT and makes more mistakes."),
      el("h3", {}, "ChatGPT"),
      account.plan && el("button", { class: "ghost", onclick: () => use("chatgpt") }, "Use ChatGPT"),
      account.signedIn && el("p", {}, `You're signed in as ${account.email || "a ChatGPT user"}, but Lukija isn't allowed to use your ChatGPT plan yet.`),
      !account.plan && el("button", { class: "chatgpt-button", onclick: () => signIn(false) }, "Continue with ChatGPT"),
      !account.plan && el("p", { class: "muted" }, "You sign in on OpenAI's own page, and no API key is needed. Answers count towards your ChatGPT plan's limits. Your sign-in is saved in a file on this computer until you sign out."),
      account.signedIn && signOutButton()].filter(Boolean));
  }
  const signOutButton = () => el("button", { class: "ghost small", onclick: async () => {
    running?.abort();
    try {
      const { revoked } = await api("logout", {});
      account = { signedIn: false }; chat = [];
      problem = revoked ? "" : "You're signed out here, but OpenAI couldn't confirm it. You can also disconnect Lukija in ChatGPT's settings.";
    } catch (e) { problem = e.message; }
    draw();
  } }, "Sign out");

  function bubble(m) {
    return el("div", { class: m.role === "user" ? "bubble mine" : "bubble" }, el("span", { class: "sr" }, m.role === "user" ? "You: " : "Assistant: "), m.shown ?? m.content);
  }
  function drawChat(trouble) {
    const gpt = using === "chatgpt";
    const log = el("div", { class: "chat-log", role: "log", tabindex: "0", "aria-label": "Conversation" }, chat.map(bubble));
    const input = el("textarea", { rows: "2", maxlength: "4000", placeholder: "Ask in English or Finnish", "aria-label": "Message to the assistant" });
    const send = el("button", { class: "primary" }, "Send");
    const ask = (content, shown) => { if (content.trim() && !running) talk(log, send, content.trim(), shown); };
    const submit = () => { if (running) return running.abort(); ask(input.value); if (running) input.value = ""; };
    send.onclick = submit;
    input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!running) submit(); } };
    const text = () => L.DATA.paragraphs[Math.min(store.get("idx", 0), L.DATA.paragraphs.length - 1)];
    const ideas = el("div", { class: "row" },
      el("button", { class: "chip", onclick: () => { const p = text(); ask(`Explain this Finnish text sentence by sentence, with the most useful grammar:\n${p.sentences.map((s) => s.fi).join(" ")}`, `Explain the text “${p.title.fi}”`); } }, "Explain my text"),
      el("button", { class: "chip", onclick: () => { const d = store.get("draft", "").trim(); if (d) ask("Correct my Finnish and explain the mistakes:\n" + d.slice(0, 8000), "Correct my writing: " + d); else { problem = "Write something in the Writing tab first."; draw(); } } }, "Correct my writing"),
      el("button", { class: "chip", onclick: () => { const p = text(); ask(`Quiz me on this text, one question at a time. Wait for my answer each time.\n${p.sentences.map((s) => s.fi).join(" ")}`, `Quiz me on “${p.title.fi}”`); } }, "Quiz me"));
    const picker = gpt && models.length > 1 && el("select", { "aria-label": "Model", onchange: (e) => store.set("assistantModel", e.target.value) },
      models.map((m) => el("option", { value: m.id, selected: m.id === model() }, m.name)));
    body.replaceChildren(...[trouble,
      gpt && !store.get("planNoticeSeen", false) && el("div", { class: "card plan-card" }, el("strong", {}, "You're using your ChatGPT plan"),
        el("p", {}, "Questions you ask here count towards your ChatGPT plan. You can manage usage in ChatGPT's settings."),
        el("button", { class: "ghost small", onclick: (e) => { store.set("planNoticeSeen", true); e.target.parentElement.remove(); } }, "Got it")),
      log, ideas, el("div", { class: "composer" }, input, send),
      gpt ? el("p", { class: "muted small-print" }, "Using ChatGPT plan · ", link(USAGE, "Manage usage"), " · Your messages go to OpenAI. It can make mistakes.")
        : el("p", { class: "muted small-print" }, "Using Poro 2 on this computer. Nothing is sent anywhere. An answer can take a minute or two. Its corrections are more reliable than its explanations, which are sometimes wrong."),
      el("div", { class: "row" }, picker, el("button", { class: "ghost small", onclick: () => { running?.abort(); chat = []; draw(); } }, "New chat"),
        gpt && signOutButton(), gpt && el("button", { class: "ghost small", onclick: () => signIn(true) }, "Other account"),
        gpt ? el("button", { class: "ghost small", onclick: () => use("poro") }, "Use free model")
          : el("button", { class: "ghost small", onclick: () => (account.plan ? use("chatgpt") : signIn(false)) }, "Use ChatGPT")),
      gpt && account.email && el("p", { class: "muted small-print" }, "Signed in as " + (account.name ? `${account.name} (${account.email})` : account.email))].filter(Boolean));
    log.scrollTop = log.scrollHeight;
  }
  const model = () => (models.find((m) => m.id === store.get("assistantModel", "")) || models[0])?.id;

  async function talk(log, send, content, shown) {
    const gpt = using === "chatgpt";
    if (gpt && !model()) { problem = "No ChatGPT models are available for this account."; return draw(); }
    const mine = { role: "user", content, shown }, answer = { role: "assistant", content: "" };
    const control = running = new AbortController();
    chat.push(mine);
    const view = bubble({ role: "assistant", content: "…" });
    log.append(bubble(mine), view);
    log.scrollTop = log.scrollHeight;
    send.textContent = "Stop";
    problem = "";
    const show = (piece) => {
      const end = log.scrollHeight - log.scrollTop - log.clientHeight < 60;  // don't pull the reader down
      answer.content += piece;
      view.lastChild.textContent = answer.content;
      if (end) log.scrollTop = log.scrollHeight;
    };
    let failed = null, finished = false;
    try {
      const r = await fetch(gpt ? "/api/chatgpt/chat" : "/api/local/chat", { method: "POST", headers: { "Content-Type": "application/json" }, signal: control.signal,
        body: JSON.stringify({ model: model(), messages: chat.slice(-21).map(({ role, content }) => ({ role, content: content.slice(0, 20000) })) }) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(d.message || "Something went wrong. Please try again."), { code: d.error }); }
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let rest = ""; ;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (rest + value).split("\n");
        rest = lines.pop();
        for (const line of lines) {
          const d = JSON.parse(line);
          if (d.text) show(d.text);
          else if (d.done) finished = true;
          else if (d.error) throw Object.assign(new Error(d.message), { code: d.error });
        }
      }
      if (!finished) throw new Error("The answer was cut off. Please try again.");
    } catch (e) { if (!control.signal.aborted) failed = e instanceof TypeError ? new Error(STOPPED) : e; }
    if (running !== control) return;  // a new chat has started
    running = null;
    if (!chat.includes(mine)) return draw();
    if (answer.content) chat.push(answer); else chat.pop();
    if (failed) problem = failed.message;
    if (failed?.code === "signed_out") account = { signedIn: false };
    if (failed?.code === "not_running") poro = { installed: true, ready: false };
    const typed = panel.querySelector("textarea")?.value || "";
    draw();
    const box = panel.querySelector("textarea");
    if (box) { box.value = typed || (failed && !answer.content && !shown ? content : ""); if (!panel.hidden) box.focus({ preventScroll: true }); }
    if (failed?.code === "subscription_sharing_usage_limit_exceeded") panel.querySelector(".notice")?.append(" ", link(USAGE, "Manage usage"));
  }

  // Back from OpenAI's sign-in page.
  const params = new URLSearchParams(location.search), result = params.get("chatgpt");
  if (result) {
    history.replaceState(null, "", location.pathname + (sessionStorage.getItem("lukija.return") || ""));
    sessionStorage.removeItem("lukija.return");
    if (result === "ok") store.set("assistantUses", using = "chatgpt");
    open(true, false);
    load().then(() => {
      if (result === "ok") return;
      problem = result === "denied" ? "Sign-in was cancelled." : "Sign-in didn't finish. Please try again.";
      draw();
    });
  } else if (params.has("login") && local) {  // started by the website's button
    history.replaceState(null, "", location.pathname + location.hash);
    open(true, false);
    load().then(() => { if (account && !account.plan && !problem) signIn(false); });
  } else if (store.get("assistant", false) && innerWidth > 1100) open(true, false);
})();
