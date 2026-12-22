"""Model loading. The engine's models (MLX on a Mac) run one at a time, so recognition and voice cloning share a lock."""

import os
import re
import threading
import time

from .engines import engine
from .settings import PIPER_DIR, STT_MODEL, VOX_REPO

# A voice is a bare name: letters, digits, "_", "-" and inner dots (pl_PL-mc_speech-medium), never a path.
VOICE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$")

model_lock = threading.Lock()
_stt = {}
_voices = {}
_vox = {}


def stt_kind():
    return _stt.get("kind")


def load_stt():
    """Parakeet (default) or Whisper (SENTINEL_STT=whisper), loaded once."""
    if "transcribe" in _stt:
        return
    _stt["kind"], _stt["transcribe"] = engine().load_stt(STT_MODEL)


def transcribe_file(path, code, whisper_prompt=None):
    """Parakeet detects the language itself; Whisper is told which one to expect."""
    with model_lock:
        return _stt["transcribe"](path, code, whisper_prompt)


def valid_voice_name(name):
    return isinstance(name, str) and bool(VOICE_NAME.fullmatch(name)) and ".." not in name


def load_voice(name):
    """A Piper voice from models/piper/<name>.onnx, loaded once.

    Only a voice listed in models/piper: ValueError for a name that is not a bare name (a path, "..", a separator),
    FileNotFoundError for a voice that is not downloaded.
    """
    if name not in _voices:
        if not valid_voice_name(name):
            raise ValueError(f"not a voice name: {name!r}")
        if name not in piper_voices():
            raise FileNotFoundError(f"voice {name} is not in models/piper")
        from piper import PiperVoice

        _voices[name] = PiperVoice.load(os.path.join(PIPER_DIR, f"{name}.onnx"))
    return _voices[name]


def piper_voices():
    """The downloaded Piper voices: <name>.onnx files in models/piper whose name is a valid voice name."""
    if not os.path.isdir(PIPER_DIR):
        return []
    names = (f[:-5] for f in os.listdir(PIPER_DIR) if f.endswith(".onnx"))
    return sorted(n for n in names if valid_voice_name(n))


def load_vox():
    """VoxCPM for cloned voices; call with model_lock held."""
    if "model" not in _vox:
        t = time.time()
        _vox["model"] = engine().load_vox(VOX_REPO)
        print(f"voxcpm loaded in {time.time() - t:.1f}s", flush=True)
    return _vox["model"]
