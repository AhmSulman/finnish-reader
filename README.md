# Lukija: learn Finnish by reading, writing and speaking

A static site with no accounts and no running costs:

- **Path:** 29 chapters in two courses. Each has new words, then a text that uses them, with grammar, writing and speaking as extra practice.
- **Assistant:** a ChatGPT sidebar for questions and corrections. Local copy only (see below).
- **Guide:** how to use it all.
- **Save:** keeps a checkpoint and downloads a detailed JSON record (answers, texts, lookups, speaking results, no audio).
  Go back to a checkpoint or load a file at the bottom of the Path tab.
- **Reader:** point at a word to hear it, click it for its meaning, play sentences in Finnish and English.
- **Home:** a Finnish voice picker, a word of the day, your progress, an overview, and reading settings.
- **Voices:** recorded Piper clips, or the voices your browser offers. Edge has Microsoft's Finnish voices, used through the standard
  Web Speech API. Don't use `edge-tts` or save those voices as files: Microsoft gives no licence for that.
- **Vocabulary:** 290 words by topic and by text, your own words, and flashcards with growing gaps.
- **Dictionary:** Finnish to English, live from Wiktionary (CC BY-SA 4.0).
- **Grammar:** eight short lessons with exercises (`site/js/lessons.js`).
- **Writing:** write to a prompt and check spelling and basic grammar. Runs in the browser with Voikko.
- **Speaking:** record yourself, compare with the example, and see which words were recognised, with a
  confidence label. Matching is relaxed by default so an accent is fine. Chrome normally sends your voice
  to Google for this, so the page asks first.

```
content/paragraphs.yaml   the texts, as Finnish–English sentence pairs (edit this)
tools/build.py            turns the YAML into site/data.js and renders audio with Piper
site/                     the whole website: index.html, app.js, style.css, data.js, audio/
voices/                   Piper voice files (downloaded, not committed)
```

## Run it on Windows (PowerShell, inside this folder)

Double-click `Lukija.bat`. It starts Lukija and opens the browser when it's ready, or just opens the browser if Lukija is already running.
It uses `run.bat`, which creates `.venv`, installs the requirements and opens http://localhost:8000.
It needs Python 3.11, 3.12 or 3.13, because Piper can't be installed on 3.15 yet.

To make audio, install ffmpeg (`winget install Gyan.FFmpeg`), open a new terminal and run `run.bat audio`.

### By hand

```powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r tools\requirements.txt
```

Download the two voices (about 60 MB each):

```powershell
python -m piper_tts.download_voices fi_FI-harri-medium en_US-lessac-medium --data-dir voices
```

Make the audio and the data file:

```powershell
python tools\build.py --audio
```

The first run renders 230 clips (40 sentences in two languages, plus 150 words).
Later runs only render what's new or changed.

Open it:

```powershell
python tools\serve.py
```

Then go to http://localhost:8000. Opening `site\index.html` directly works for reading, but the writing check needs the server.

## Options

- `--format mp3` writes MP3 instead of Opus. Use it if a browser, for example an older iPhone, won't play the `.ogg` files. The page falls back to the browser's own voice for any clip that fails.
- `--word-speed 1.3` makes single-word clips slower (1.0 is normal speed, default 1.15).
- `--fi-voice` / `--en-voice` pick other Piper voices, for example `en_GB-alan-medium`.
- `python tools\build.py` with no `--audio` only rebuilds `data.js`. Without audio the page uses the browser's speech voices, and many browsers have no Finnish voice.

## Adding texts

Add a paragraph to `content/paragraphs.yaml` and run the build again. Keep one English line per Finnish line.
The texts there now were written for this app; replace them freely. Level 1 and the last seven chapters have no recorded clips, to keep the repo small.

Tatoeba pairs use the same format plus a `tatoeba:` line with the sentence ids and authors
(see the comment at the top of the YAML). Tatoeba text is CC BY 2.0 FR, so the build collects
those into a credits line on the page. Don't use Tatoeba's audio; its licence varies per speaker.

## Deploying

Live at https://finnish-reader.vercel.app. To publish changes, sign in once with `npx vercel login`, then:

```powershell
cd site
npx vercel deploy --prod
```

`site/.vercelignore` keeps the English clips out (see Licences). The Finnish clips ship with the site.

## Adding vocabulary

Add words to `content/vocabulary.txt`, then fetch their meanings from Wiktionary and make the audio:

```powershell
node tools\build_vocab.mjs
.\run.bat audio
```

## ChatGPT assistant

Uses OpenAI's Sign in with ChatGPT: OAuth with PKCE and OpenID Connect, with no API key.

- **Plans:** OpenAI's help page says open-source tools are available to all ChatGPT users, while its developer docs mention only Plus and Pro. A Free account hasn't been tried yet.
- It works in the local copy only (`Lukija.bat`). OpenAI requires the sign-in to return to `127.0.0.1` for open-source and local apps. Public sites need OpenAI's approval: https://openai.com/form/sign-in-with-chatgpt-interest/
- `tools/chatgpt.py` keeps the user's name, email and tokens (never a password) in `%LOCALAPPDATA%\Lukija\chatgpt.json`, readable by anyone using your Windows account. The page never receives them.
- On the website, **Continue with ChatGPT** opens a `lukija:` link, which starts `Lukija.bat`. The file registers that link for your Windows
  account each time it runs, so run it once more if you move the folder. To remove the link: `reg delete HKCU\Software\Classes\lukija /f`.
- Test it with `.venv\Scripts\python tests\test_chatgpt.py`.

## Free assistant (Poro 2)

`run.bat assistant` installs LM Studio and downloads Poro 2 8B, a Finnish-trained model (about 6 GB in all). It runs on your computer only,
with no account. New: the setup hasn't been tried with the real model yet. Test it with `.venv\Scripts\python tests\test_localai.py`.

## Tests

```
node --test "tests/*.test.mjs"
```

## Licences

Lukija is free software: Copyright (C) 2026 Ahmed Salman, licensed under the GNU General Public License,
version 3 or (at your option) any later version. It comes with no warranty. See `LICENSE`.

These parts keep their own licences:

- Vocabulary meanings (`site/vocab.js`): shortened from English Wiktionary, CC BY-SA 4.0.
- Piper voice `fi_FI-harri-medium`: CC0.
- Piper voice `en_US-lessac-medium`: its training data is licensed for research only, so `site/audio/en/` isn't
  committed or deployed. The page uses the browser's English voice there instead.
- Voikko (`site/vendor/voikko/`): MPL-1.1, GPL-2.0-or-later or LGPL-2.1-or-later. Its Finnish dictionary is
  GPL-2.0-or-later. See `NOTICE.txt` there.
- Piper itself (`piper-tts`) is GPL-3.0. It only runs on your PC at build time and doesn't ship with the site.
