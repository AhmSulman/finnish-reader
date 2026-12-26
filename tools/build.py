#!/usr/bin/env python3
"""Build the Finnish reader.

Reads content/paragraphs.yaml and writes site/data.js, which the static page loads.

With --audio it also renders speech with Piper and encodes it with ffmpeg:
  * one Finnish clip and one English clip per sentence
  * one Finnish clip per unique word (for hover)

Clips are named by a hash of their text and settings, so re-running only renders
what is new or changed. Without --audio, data.js still points at any clips that
already exist in site/audio/, and the page falls back to the browser's own voice
for the rest.

Usage (from the finnish-reader folder):
  python tools/build.py                      # data only
  python tools/build.py --audio              # data + audio (needs voices + ffmpeg)
  python tools/build.py --audio --format mp3 # mp3 instead of Opus
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover
    sys.exit("PyYAML is missing. Run: pip install -r tools/requirements.txt")

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content" / "paragraphs.yaml"
SITE = ROOT / "site"
AUDIO_DIR = SITE / "audio"
VOICES_DIR = ROOT / "voices"

# A "word" is a run of letters, allowing inner hyphens or apostrophes (e.g. "Itä-Suomi").
WORD_RE = re.compile(r"[^\W\d_]+(?:[-'’][^\W\d_]+)*")

FORMATS = {
    # extension, ffmpeg codec args
    "opus": ("ogg", ["-c:a", "libopus", "-b:a", "32k", "-application", "voip"]),
    "mp3": ("mp3", ["-c:a", "libmp3lame", "-q:a", "6"]),
}


# ---------------------------------------------------------------- content

def load_content(path: Path) -> list[dict]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        sys.exit(f"{path}: expected a list of paragraphs")
    seen: set[str] = set()
    for i, p in enumerate(data, 1):
        where = f"{path.name} paragraph #{i}"
        pid = p.get("id")
        if not pid:
            sys.exit(f"{where}: missing id")
        if pid in seen:
            sys.exit(f"{where}: duplicate id {pid!r}")
        seen.add(pid)
        title = p.get("title") or {}
        if not title.get("fi"):
            sys.exit(f"{where} ({pid}): missing title.fi")
        sents = p.get("sentences") or []
        if not sents:
            sys.exit(f"{where} ({pid}): no sentences")
        for j, s in enumerate(sents, 1):
            if not str(s.get("fi", "")).strip() or not str(s.get("en", "")).strip():
                sys.exit(f"{where} ({pid}) sentence {j}: needs both fi and en")
    return data


def vocabulary_words() -> list[str]:
    path = ROOT / "content" / "vocabulary.txt"
    if not path.exists():
        return []
    lines = (line.strip() for line in path.read_text(encoding="utf-8").splitlines())
    return [line.split()[0] for line in lines if line and not line.startswith(("#", "=="))]


def tokenize(text: str) -> list[list]:
    """Split a sentence into [text, is_word] pieces, keeping spaces and punctuation."""
    out: list[list] = []
    pos = 0
    for m in WORD_RE.finditer(text):
        if m.start() > pos:
            out.append([text[pos:m.start()], 0])
        out.append([m.group(0), 1])
        pos = m.end()
    if pos < len(text):
        out.append([text[pos:], 0])
    return out


def word_key(word: str) -> str:
    return word.lower()


def clip_name(lang: str, kind: str, text: str, settings: str, ext: str) -> str:
    h = hashlib.sha1(f"{lang}|{kind}|{settings}|{text}".encode("utf-8")).hexdigest()[:12]
    return f"{lang}/{kind}_{h}.{ext}"


def credits_for(paragraphs: list[dict]) -> list[str]:
    lines = []
    for p in paragraphs:
        for s in p["sentences"]:
            t = s.get("tatoeba")
            if not t:
                continue
            parts = []
            if t.get("fi_id"):
                parts.append(f"#{t['fi_id']} by {t.get('fi_author', 'unknown')}")
            if t.get("en_id"):
                parts.append(f"#{t['en_id']} by {t.get('en_author', 'unknown')}")
            lines.append(f"Tatoeba sentences {' and '.join(parts)} (CC BY 2.0 FR)")
    return lines


# ---------------------------------------------------------------- audio

class Renderer:
    def __init__(self, fi_voice: str, en_voice: str, fmt: str, word_scale: float):
        try:
            from piper_tts import PiperVoice, SynthesisConfig  # piper-tts >= 1.9
        except ImportError:
            try:
                from piper import PiperVoice, SynthesisConfig  # older piper-tts
            except ImportError:
                sys.exit("Piper is missing. Run: pip install -r tools/requirements.txt")
        self.SynthesisConfig = SynthesisConfig
        self.ffmpeg = shutil.which("ffmpeg")
        if not self.ffmpeg:
            sys.exit("ffmpeg not found on PATH. Install it (winget install Gyan.FFmpeg) and reopen the terminal.")
        self.ext, self.codec = FORMATS[fmt]
        self.word_scale = word_scale
        self.voices = {
            "fi": self._load(PiperVoice, fi_voice),
            "en": self._load(PiperVoice, en_voice),
        }

    @staticmethod
    def _load(PiperVoice, name: str):
        model = VOICES_DIR / f"{name}.onnx"
        if not model.exists():
            sys.exit(
                f"Voice not found: {model}\n"
                f"Download it with: python -m piper_tts.download_voices {name} --data-dir voices"
            )
        print(f"Loading voice {name}")
        return PiperVoice.load(str(model))

    def render(self, lang: str, text: str, out: Path, slow: bool = False) -> None:
        out.parent.mkdir(parents=True, exist_ok=True)
        # On its own, a word comes out steadier as a one-word sentence with little randomness.
        cfg = self.SynthesisConfig(length_scale=self.word_scale, noise_scale=0.333, noise_w_scale=0.0) if slow else self.SynthesisConfig()
        if slow:
            text = text[:1].upper() + text[1:] + "."
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = Path(tmp) / "clip.wav"
            with wave.open(str(wav_path), "wb") as wf:
                self.voices[lang].synthesize_wav(text, wf, syn_config=cfg)
            subprocess.run(
                [self.ffmpeg, "-y", "-loglevel", "error", "-i", str(wav_path), "-ac", "1", *self.codec, str(out)],
                check=True,
            )


# ---------------------------------------------------------------- build

def build(args: argparse.Namespace) -> None:
    paragraphs = load_content(CONTENT)
    renderer = Renderer(args.fi_voice, args.en_voice, args.format, args.word_speed) if args.audio else None
    ext = FORMATS[args.format][0]
    settings = {"fi": f"{args.fi_voice}|{args.format}", "en": f"{args.en_voice}|{args.format}"}

    made = skipped = 0

    def clip(lang: str, kind: str, text: str) -> str | None:
        nonlocal made, skipped
        name = clip_name(lang, kind, text, settings[lang], ext)
        path = AUDIO_DIR / name
        if path.exists():
            skipped += 1
            return name
        if renderer is None:
            return None
        renderer.render(lang, text, path, slow=(kind == "w"))
        made += 1
        if made % 25 == 0:
            print(f"  {made} clips made")
        return name

    out_paras = []
    words: dict[str, str | None] = {}
    for p in paragraphs:
        sents = []
        for s in p["sentences"]:
            fi, en = str(s["fi"]).strip(), str(s["en"]).strip()
            tokens = tokenize(fi)
            for text, is_word in tokens:
                if is_word:
                    k = word_key(text)
                    if k not in words:
                        words[k] = clip("fi", "w", k)
            sents.append({
                "fi": fi,
                "en": en,
                "tokens": tokens,
                "audio": {"fi": clip("fi", "s", fi), "en": clip("en", "s", en)},
            })
        out_paras.append({
            "id": p["id"],
            "title": {"fi": p["title"]["fi"], "en": p["title"].get("en", "")},
            "level": p.get("level", 1),
            "source": p.get("source", "own"),
            "newWords": p.get("words", []),
            "sentences": sents,
        })

    # Words from the Vocabulary tab get a clip too (see content/vocabulary.txt).
    # So do the new words of each text, which are phrases now and then.
    for word in vocabulary_words() + [w["fi"] for p in paragraphs for w in p.get("words", [])]:
        k = word_key(word)
        if k not in words:
            words[k] = clip("fi", "w", k)

    data = {
        "version": 1,
        "audioBase": "audio/",
        "paragraphs": out_paras,
        "words": words,
        "credits": credits_for(paragraphs),
    }
    SITE.mkdir(parents=True, exist_ok=True)
    js = "// Generated by tools/build.py. Edit content/paragraphs.yaml instead.\n"
    js += "window.READER_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (SITE / "data.js").write_text(js, encoding="utf-8")

    n_sent = sum(len(p["sentences"]) for p in out_paras)
    with_audio = sum(1 for v in words.values() if v)
    print(f"{len(out_paras)} paragraphs, {n_sent} sentences, {len(words)} unique words ({with_audio} with audio)")
    print(f"Clips made: {made}, already there: {skipped}")
    print(f"Wrote {SITE / 'data.js'}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--audio", action="store_true", help="render missing audio clips with Piper")
    ap.add_argument("--fi-voice", default="fi_FI-harri-medium")
    ap.add_argument("--en-voice", default="en_US-lessac-medium")
    ap.add_argument("--format", choices=sorted(FORMATS), default="opus")
    ap.add_argument("--word-speed", type=float, default=1.15,
                    help="Piper length scale for single-word clips (>1 is slower)")
    build(ap.parse_args())


if __name__ == "__main__":
    main()
