#!/usr/bin/env python3
"""Pre-render narrator MP3 clips into assets/voice/ (tools/build_narration.py).

The game ships fixed narration lines (6 intro beats + 3 tribe introductions),
so they are synthesized once with Piper TTS and bundled as MP3s instead of
depending on each player's browser speechSynthesis voice. Registration lives
in src/core.js (BC.NARRATION_CLIPS); keep LINES in sync with src/data.js
(INTRO voices and TRIBES threats) when editing those lines.

Requirements: `pip install piper-tts` (provides the `piper` CLI, or set
PIPER_BIN) and ffmpeg. The en_GB-alan-medium voice model (~63 MB) is
downloaded once into $BC_PIPER_CACHE (default ~/.cache/beast-crimson-piper).

Usage: python3 tools/build_narration.py
"""
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "voice"
MODEL_NAME = "en_GB-alan-medium"
MODEL_BASE = (
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
    "en/en_GB/alan/medium/en_GB-alan-medium"
)
LENGTH_SCALE = os.environ.get("BC_NARRATION_LENGTH_SCALE", "1.2")

# clip key -> (filename, spoken text, beat seconds or None)
# Keys must match BC.narrate(text, key) call sites in src/ui-intro.js / src/ui-menu.js.
LINES = {
    "intro:0": ("narrator-intro-0.mp3", "Collectors came at the end of the harvest.", 4.0),
    "intro:1": ("narrator-intro-1.mp3", "They drowned the ones who could not pay.", 4.0),
    "intro:2": ("narrator-intro-2.mp3", "The river kept everything.", 4.0),
    "intro:3": ("narrator-intro-3.mp3", "Now the tribes gather.", 4.5),
    "intro:4": ("narrator-intro-4.mp3", "The common folk against the crown.", 4.5),
    "intro:5": ("narrator-intro-5.mp3", "Three tribes. One rebellion.", 4.0),
    "tribe:offense": (
        "narrator-tribe-offense.mp3",
        "Bloodfang. Every ember here was once a village. Feed the fire or become it.",
        None,
    ),
    "tribe:defense": (
        "narrator-tribe-defense.mp3",
        "Guardvaw. The river remembers every body it carried. Stand, or join them.",
        None,
    ),
    "tribe:greed": (
        "narrator-tribe-greed.mp3",
        "Goldclaw. They taxed your dead. Now you will tax theirs.",
        None,
    ),
}

TRIM = (
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04:detection=peak,"
    "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04:detection=peak,"
    "areverse,loudnorm=I=-18:TP=-2:LRA=11"
)


def ensure_model(cache: Path) -> tuple[Path, Path]:
    cache.mkdir(parents=True, exist_ok=True)
    onnx, cfg = cache / f"{MODEL_NAME}.onnx", cache / f"{MODEL_NAME}.onnx.json"
    for path in (onnx, cfg):
        if not path.exists():
            url = f"{MODEL_BASE}.onnx" if path.suffix == ".onnx" else f"{MODEL_BASE}.onnx.json"
            print(f"Downloading {url} ...")
            urllib.request.urlretrieve(url, path)
    return onnx, cfg


def wav_duration(path: Path) -> float:
    with wave.open(str(path)) as wf:
        return wf.getnframes() / wf.getframerate()


def main() -> int:
    piper = os.environ.get("PIPER_BIN") or shutil.which("piper")
    if not piper:
        print("piper CLI not found: pip install piper-tts (or set PIPER_BIN)", file=sys.stderr)
        return 1
    if not shutil.which("ffmpeg"):
        print("ffmpeg not found on PATH", file=sys.stderr)
        return 1
    cache = Path(os.environ.get("BC_PIPER_CACHE", Path.home() / ".cache" / "beast-crimson-piper"))
    onnx, cfg = ensure_model(cache)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    failures = 0
    with tempfile.TemporaryDirectory(prefix="bc-narration-") as tmp:
        for key, (filename, text, beat) in LINES.items():
            raw = Path(tmp) / (Path(filename).stem + ".wav")
            subprocess.run(
                [piper, "-m", str(onnx), "-c", str(cfg), "--length-scale", LENGTH_SCALE, "-f", str(raw)],
                input=text.encode(), check=True, stdout=subprocess.DEVNULL,
            )
            trimmed = Path(tmp) / (Path(filename).stem + "-norm.wav")
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af", TRIM, str(trimmed)],
                check=True,
            )
            dur = wav_duration(trimmed)
            out = OUT_DIR / filename
            fade_start = max(0.0, dur - 0.12)
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-i", str(trimmed),
                    "-af", f"afade=t=in:st=0:d=0.06,afade=t=out:st={fade_start:.3f}:d=0.12",
                    "-ar", "44100", "-ac", "1", "-b:a", "128k", str(out),
                ],
                check=True,
            )
            note = ""
            if beat is not None and dur > beat:
                note = f"  <-- exceeds {beat}s intro beat"
                if dur > beat + 1.0:
                    failures += 1
            print(f"{key:16s} {out.name:28s} {dur:5.2f}s{note}")
    if failures:
        print(f"{failures} clip(s) exceed their intro beat by over 1s; shorten the line or raise --length-scale headroom", file=sys.stderr)
        return 1
    print("[OK] Narration clips written to assets/voice/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
