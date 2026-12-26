"""Install what the free assistant needs: LM Studio, and the Poro 2 model from Hugging Face.

Run it with: run.bat assistant. If the download stops, run it again and it carries on.
"""
import hashlib
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from localai import LMS

REPO = "mradermacher/Llama-Poro-2-8B-Instruct-GGUF"
FILE = "Llama-Poro-2-8B-Instruct.Q4_K_M.gguf"
SIZE = 4920739552
SHA256 = "f4ebc636c25496077010a0033f3cbd8b704396b1732b0c0ae8d6a62797ae8a6b"
TARGET = Path.home() / ".lmstudio" / "models" / REPO / FILE


def lm_studio():
    if LMS.exists():
        return print("LM Studio is installed.")
    places = [Path(os.environ[v]) / p for v, p in (("LOCALAPPDATA", "Programs/LM Studio/LM Studio.exe"), ("ProgramFiles", "LM Studio/LM Studio.exe"))]
    if not any(p.exists() for p in places):
        print("Installing LM Studio...")
        subprocess.run(["winget", "install", "--id", "ElementLabs.LMStudio", "-e", "--source", "winget"])
    app = next((p for p in places if p.exists()), None)
    if not app:
        sys.exit("LM Studio didn't install. Get it from https://lmstudio.ai and run this again.")
    print("Opening LM Studio once so it can finish setting up...")
    subprocess.Popen([str(app)])
    for _ in range(180):
        if LMS.exists():
            return
        time.sleep(1)
    sys.exit("LM Studio hasn't finished setting up. Finish its first steps, then run this again.")


def model(url=f"https://huggingface.co/{REPO}/resolve/main/{FILE}", target=TARGET, size=SIZE, sha=SHA256):
    if target.exists():
        return print("The Poro 2 model is already here.")
    part = target.with_name(target.name + ".part")
    part.parent.mkdir(parents=True, exist_ok=True)
    have = part.stat().st_size if part.exists() else 0
    if shutil.disk_usage(part.parent).free < size - have + 2e9:
        sys.exit("Not enough free disk space for the model.")
    print(f"Downloading Poro 2 ({size / 1e9:.1f} GB) from Hugging Face...")
    tries = 0
    while have < size:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Range": f"bytes={have}-"}), timeout=60) as r:
                if r.status != 206:
                    have = 0
                with open(part, "ab" if have else "wb") as f:
                    while piece := r.read(1 << 20):
                        f.write(piece)
                        have += len(piece)
                        tries = 0
                        print(f"\r{have / size:6.1%}", end="", flush=True)
        except OSError:
            pass
        if have < size:
            tries += 1
            if tries > 8:
                sys.exit("\nThe download keeps stopping. Run this again to carry on.")
            time.sleep(3)
    print("\nChecking the file...")
    with open(part, "rb") as f:
        good = hashlib.file_digest(f, "sha256").hexdigest() == sha
    if not good:
        part.unlink()
        sys.exit("The file was damaged, so it was removed. Run this again.")
    part.replace(target)


if __name__ == "__main__":
    model()
    lm_studio()
    print("The free assistant is ready. In Lukija, press the speech bubble, then Start.")
