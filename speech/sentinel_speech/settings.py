"""Paths, environment and the extras the Sentinel server passes in (recognition fixes, pronunciation, voices)."""

import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PIPER_DIR = os.path.join(ROOT, "models", "piper")
TTS_CACHE = os.path.join(ROOT, "data", "tts-cache")

STT_MODEL = os.environ.get("SENTINEL_STT", "parakeet")
LANGUAGE = os.environ.get("SENTINEL_LANGUAGE", "pl")
DEFAULT_VOICE = os.environ.get("SENTINEL_VOICE", "pl_PL-mc_speech-medium")
VOX_REPO = os.environ.get("SENTINEL_VOX", "mlx-community/VoxCPM2-4bit")
VOX_STEPS = int(os.environ.get("SENTINEL_VOX_STEPS", "10"))


def load_extra():
    """config.speech from the server plus voiceDirs, written to the file named by SENTINEL_SPEECH_CONFIG."""
    path = os.environ.get("SENTINEL_SPEECH_CONFIG")
    if not path or not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"speech config: {e}", flush=True)
        return {}


def find_voice_refs(extra):
    """Voice samples for cloning: <name>.wav in the voice folders becomes the voice "vox:<name>" (first folder wins)."""
    refs = {}
    for d in extra.get("voiceDirs") or [os.path.join(ROOT, "voices")]:
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if f.endswith(".wav"):
                    refs.setdefault(f[:-4], os.path.join(d, f))
    return refs


EXTRA = load_extra()
VOX_REFS = find_voice_refs(EXTRA)
