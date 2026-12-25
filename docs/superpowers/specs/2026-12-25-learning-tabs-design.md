# Lukija learning tabs: design

Status: approved in conversation, 2026-12-25.

## Intent
Read, look up, learn, write and speak Finnish in one place. For a beginner whose
accent is not native: practice must encourage, not fail them.

## Goals
- Menu bar: Reader, Dictionary, Grammar, Writing, Speaking.
- Reader: as today, plus clicking a word shows its meaning, and a mic button per sentence.
- Dictionary: search English Wiktionary live (free, no key, CORS works). Show meanings,
  word type, base form. If a form is missing, get the base form from Voikko and look that
  up. Remember looked-up words. Credit Wiktionary (CC BY-SA).
- Grammar: eight lessons (vowel harmony, present tense, olla, negatives, minulla on,
  place endings, object and partitive, consonant gradation), each with explanation,
  table, examples from the reader's texts, and instantly checked exercises.
- Writing: prompt, text box, Check. Voikko underlines problems, explains in English,
  suggests fixes, shows words correct. Drafts saved in the browser.
- Speaking: listen (normal/slow), record, play back own voice, recognised words
  highlighted. Free speaking turns speech into text in the Writing box.

## Guided path (added on request)
Ten steps, one per text: read, grammar (where a lesson fits), write, speak. Tasks tick
themselves off, can be ticked by hand, and are never locked.

## Record and checkpoints (added on request)
Save keeps a checkpoint (30 newest) and downloads a JSON record: summary, path, state,
checkpoints, activity log (3000 newest). Loading a file or going back first saves the
current progress as a checkpoint. Loaded files are validated, and can't turn on speech
recognition. No audio is stored.

## Accent tolerance (user requirement)
- Results per word: "got it", "close", "try again". Close counts towards the score.
- Matching ignores case and punctuation, and forgives vowel/consonant length, a/ä, o/ö,
  u/y, and small edits scaled to word length. All recogniser alternatives are considered.
- Each result has a confidence label (High, Medium, Low, not reported) showing how sure the
  recogniser was. When it is low, say the result may be unreliable.
- Strictness: Relaxed (default), Normal, Strict. Saved in the browser.
- The user can mark any word as fine. Wording never says "wrong".
- State that this is recognition, not a pronunciation score.

## Constraints
- Static site, no accounts, no running cost, no build step for the page.
- Voikko files self-hosted in site/vendor; its licence text ships with them.
- Before first recognition, say that Chrome normally sends the voice to Google, and ask.
  Declining still allows record and compare; those recordings stay in the browser.
- Text from Wiktionary is untrusted: render as text, never as HTML.

## Non-goals
AI tutor, pronunciation scoring, accounts, progress levels.

## Approaches
- Recognition: Chrome Web Speech API (picked: simple, quick) or in-browser Whisper
  (private, but a large download and slower).
- Writing check: Voikko (picked: local, free) or an AI tutor (judges meaning, but needs
  a key, costs money, sends text out). LanguageTool has no Finnish.
  Voikko misses subject-verb agreement ("Minä on"), so site/js/logic.js adds that check.

## Builder's calls
Vanilla JS modules per tab, hash routes (#dictionary), pure logic kept separate so Node
can test it. Order: menu and Dictionary, Writing, Speaking, Grammar.
Lessons should be reviewed by a Finnish speaker.
