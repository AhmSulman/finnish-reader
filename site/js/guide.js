// Guide tab: how to use the app.
(() => {
  "use strict";
  const L = globalThis.Lukija, { el } = L, view = document.getElementById("view-guide");
  const go = (tab, text) => el("a", { href: "#" + tab }, text);
  const part = (title, ...items) => el("section", {}, el("h2", {}, title), el("ul", {}, items.map((i) => el("li", {}, i))));
  view.append(el("h1", { class: "title" }, "Guide"), el("p", { class: "title-en" }, "How to learn with Lukija"),
    el("h2", {}, "Start here"),
    el("ol", {}, el("li", {}, "Open ", go("path", "Path"), " and press Start. It takes you through ten texts, one task at a time."),
      el("li", {}, "For each text: listen, do the grammar lesson, write a few sentences, then say some aloud."),
      el("li", {}, "Practise a few ", go("vocabulary", "Vocabulary"), " cards every day. Ten minutes a day works better than an hour once a week."),
      el("li", {}, "Press ", el("strong", {}, "Save"), " now and then to keep a copy of your progress.")),
    part("Moving around",
      "The menu slides sideways. Use the ‹ › arrows, the mouse wheel, or drag it.",
      "On a phone or tablet, swipe left or right on the page to go to the next or previous tab."),
    part("Reader",
      "Point at a word to hear it. Click or tap it to see its meaning too, and to add it to your words.",
      "▶ beside a sentence plays that sentence. 🎤 opens it for speaking practice.",
      "On a computer: ← and → change the text, the space bar plays or stops, and E shows or hides the English."),
    part("Vocabulary",
      "Choose a topic or one of the texts, then press Practise.",
      "Say the answer to yourself before you press Show answer, and be honest: “Not yet” brings the word back sooner.",
      "A word counts as Known after three correct reviews."),
    part("Dictionary",
      "Type any Finnish word, in any form. Kauppaan and kaupassa both lead to kauppa.",
      "It needs an internet connection, and works from Finnish to English only."),
    part("Grammar", "Eight short lessons. Get every exercise right to finish one. You can try as often as you like."),
    part("Writing",
      "Answer the prompt in Finnish, then press Check. Press a suggestion to use it.",
      "The check finds spelling and some grammar mistakes. It can't tell whether a sentence sounds natural."),
    part("Speaking",
      "Listen first, then press Record and say the sentence. Your browser will ask to use the microphone: choose Allow.",
      "Turn on word feedback to see which words were understood. Chrome normally sends your voice to Google for this. Without it, you can still record and compare.",
      "Got it means the word was recognised. Close means nearly, and it still counts. If you're sure you said it well, press “I said it right”.",
      "The confidence label shows how sure the computer was about what it heard. It isn't a grade for you."),
    part("Saving your progress",
      "Your progress lives in this browser, on this device. Clearing the browser's data deletes it.",
      el("span", {}, el("strong", {}, "Save"), " keeps a checkpoint and downloads a JSON file. To move to another device, open ", go("path", "Path"), " there and press Load JSON at the bottom."),
      "The file includes what you wrote and what was heard, so share it with care. It has no audio."),
    part("If something doesn't work",
      "No sound: click once anywhere on the page, then try again. Check that the browser tab isn't muted.",
      "The microphone is blocked: use the icon beside the web address to allow it, then reload the page.",
      "Words aren't recognised: use Chrome, move closer to the microphone, and set Matching to Relaxed.",
      "The dictionary can't be reached: check your connection. Vocabulary still has its meanings."));
  L.views = { ...L.views, guide: { show() {} } };
})();
