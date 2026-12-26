"""The free assistant: Poro 2, a Finnish-trained model from Hugging Face, run by LM Studio.

Everything stays on this computer. LM Studio answers on 127.0.0.1:1234.
"""
import json
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path

from chatgpt import TUTOR, ChatGPTError

MODEL = "poro-2-8b"  # the name we load it under
LMS = Path.home() / ".lmstudio" / "bin" / "lms.exe"
CONTEXT = 4096
# In a real test Poro corrected well, but added wrong claims about spoken Finnish and took two minutes.
SHORT = (" Answer in at most 60 words. When correcting, give the corrected sentence, then one short reason per change."
         " Say nothing about spoken Finnish unless asked.")
MESSAGES = {
    "not_installed": "LM Studio or the Poro 2 model isn't installed yet. Close Lukija and run: run.bat assistant",
    "start_failed": "The Finnish model couldn't start. Close other programs to free memory, then try again.",
    "not_running": "The Finnish model isn't running. Press Start.",
    "interrupted": "The answer was cut off. Please try again.",
}


class LocalError(ChatGPTError):
    def __init__(self, code, status=503):
        super().__init__(code, status, MESSAGES[code])


class LocalAI:
    def __init__(self, base="http://127.0.0.1:1234/v1", lms=LMS, models=None):
        self.base, self.lms = base, Path(lms)
        self.models = Path(models or Path.home() / ".lmstudio" / "models")
        self.lock = threading.Lock()

    def model_file(self):
        return next(self.models.rglob("*Poro-2-8B-Instruct*.gguf"), None) if self.models.exists() else None

    def running(self):
        try:
            with urllib.request.urlopen(self.base + "/models", timeout=3) as r:
                return any(m["id"] == MODEL for m in json.load(r)["data"])
        except (OSError, ValueError, KeyError):
            return False

    def status(self):
        running = self.running()
        return {"installed": running or bool(self.lms.exists() and self.model_file()), "ready": running}

    def lms_run(self, *args, timeout=60):
        try:
            return subprocess.run([str(self.lms), *args], capture_output=True, text=True, encoding="utf-8", errors="replace",
                                  timeout=timeout, stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except (OSError, subprocess.TimeoutExpired):
            raise LocalError("start_failed") from None

    def model_key(self):
        """LM Studio picks its own name for a model file, so look it up."""
        try:
            listed = json.loads(self.lms_run("ls", "--json").stdout)
        except ValueError:
            raise LocalError("start_failed") from None
        for m in listed:
            if "poro-2-8b-instruct" in (m.get("path", "") + m.get("modelKey", "")).lower():
                return m["modelKey"]
        raise LocalError("not_installed")

    def start(self):
        with self.lock:
            if self.running():
                return
            if not self.status()["installed"]:
                raise LocalError("not_installed")
            self.lms_run("server", "start", "--port", "1234")
            # Frees the memory again after half an hour without questions.
            self.lms_run("load", self.model_key(), "--identifier", MODEL, "--context-length", str(CONTEXT),
                         "--ttl", "1800", "-y", timeout=300)
            if not self.running():
                raise LocalError("start_failed")

    @staticmethod
    def fit(messages):
        """Keep the newest messages that fit; Finnish takes roughly one token per 2.5 characters."""
        kept, room = [], (CONTEXT - 900) * 2.5
        for m in reversed(messages):
            room -= len(m["content"])
            if kept and room < 0:
                break
            kept.insert(0, {"role": m["role"], "content": m["content"][:6000]})
        while kept[0]["role"] == "assistant" and len(kept) > 1:
            kept.pop(0)
        return kept

    def chat(self, messages):
        body = {"model": MODEL, "messages": [{"role": "system", "content": TUTOR + SHORT}, *self.fit(messages)],
                "stream": True, "temperature": 0.3, "max_tokens": 300}
        request = urllib.request.Request(self.base + "/chat/completions", json.dumps(body).encode(),
                                         {"Content-Type": "application/json"})
        try:
            stream = urllib.request.urlopen(request, timeout=300)
        except OSError:
            raise LocalError("not_running") from None
        return self.pieces(stream)

    @staticmethod
    def pieces(stream):
        with stream:
            try:
                for line in stream:
                    if not line.startswith(b"data:"):
                        continue
                    if line[5:].strip() == b"[DONE]":
                        return
                    event = json.loads(line[5:])
                    if event.get("error"):
                        break
                    for choice in event.get("choices", []):
                        if (choice.get("delta") or {}).get("content"):
                            yield choice["delta"]["content"]
            except (OSError, ValueError):
                pass
            raise LocalError("interrupted")
