"""Speech synthesis: Piper voices, and cloned voices (VoxCPM) cached on disk for short phrases."""

import hashlib
import io
import os
import time
import wave

import numpy as np
import soundfile as sf

from . import locales
from .models import load_voice, load_vox, model_lock
from .settings import DEFAULT_VOICE, LANGUAGE, TTS_CACHE, VOX_REFS, VOX_REPO, VOX_STEPS

CACHE_MAX_CHARS = 60


def piper_wav(text, name, pace):
    from piper import SynthesisConfig

    voice = load_voice(name)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        voice.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=float(pace)))
    return buf.getvalue()


def vox_wav(text, who):
    """A cloned voice from voices/<who>.wav (or the first sample there is), normalised to -0.4 dB."""
    ref = VOX_REFS.get(who) or next(iter(VOX_REFS.values()), None)
    if not ref:
        raise RuntimeError("no voice sample in voices/<name>.wav")
    key = hashlib.sha1(f"{VOX_REPO}|{who}|{VOX_STEPS}|{text}".encode()).hexdigest()
    path = os.path.join(TTS_CACHE, key + ".wav")
    if os.path.exists(path):
        with open(path, "rb") as f:
            return f.read()
    with model_lock:
        model = load_vox()
        parts, rate = [], 24000
        for r in model.generate(text=text, ref_audio=ref, inference_timesteps=VOX_STEPS):
            parts.append(np.array(r.audio, dtype=np.float32).flatten())
            rate = r.sample_rate
    audio = np.concatenate(parts) if parts else np.zeros(1, dtype=np.float32)
    peak = float(np.max(np.abs(audio))) or 1.0
    audio = audio * min(1.0, 0.95 / peak)
    buf = io.BytesIO()
    sf.write(buf, audio, rate, format="WAV", subtype="PCM_16")
    data = buf.getvalue()
    if len(text) <= CACHE_MAX_CHARS:
        os.makedirs(TTS_CACHE, exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
    return data


def prepare_vox():
    """Renders the acknowledgement phrases in the default cloned voice (in a background thread at startup)."""
    try:
        who = DEFAULT_VOICE.split(":", 1)[1]
        t = time.time()
        for phrase in locales.get(LANGUAGE).PRERENDER:
            vox_wav(phrase, who)
        print(f"vox ready ({who}) in {time.time() - t:.1f}s", flush=True)
    except Exception as e:
        print(f"vox failed: {e}", flush=True)
