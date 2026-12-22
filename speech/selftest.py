"""Says a sentence with Piper and recognises it, in each language: `python speech/selftest.py [pl] [en]`.

The first run downloads the recognition model, and the voices that are not in models/piper yet.
"""

import io
import subprocess
import sys
import time

import numpy as np
import soundfile as sf

from sentinel_speech import locales, models
from sentinel_speech.settings import PIPER_DIR
from sentinel_speech.synthesis import piper_wav
from sentinel_speech.text import speakable

RATE = 16000
TIMES = 3


def spoken(phrase, voice):
    """The phrase in the voice, as the 16 kHz samples the window would send."""
    audio, rate = sf.read(io.BytesIO(piper_wav(phrase, voice, 1.0)), dtype="float32")
    at = np.arange(0, len(audio) / rate, 1 / RATE) * rate
    return np.interp(at, np.arange(len(audio)), audio).astype(np.float32)


def main(codes):
    from sentinel_speech.app import transcribe_pcm

    print(f"Python {sys.version.split()[0]} on {sys.platform}")
    t = time.time()
    models.load_stt()
    print(f"recognition: {models.stt_kind()}, loaded in {time.time() - t:.1f}s")
    for code in codes:
        language = locales.get(code)
        voice = language.FALLBACK_VOICE
        if voice not in models.piper_voices():
            command = [sys.executable, "-m", "piper.download_voices", "--download-dir", PIPER_DIR, voice]
            subprocess.run(command, check=True)
        phrase = " ".join(language.PRERENDER[:6])
        t = time.time()
        pcm = spoken(speakable(phrase, [], code), voice)
        said = time.time() - t
        transcribe_pcm(pcm, code)
        t = time.time()
        for _ in range(TIMES):
            heard = transcribe_pcm(pcm, code)
        print(f"\n[{code}] voice {voice}: {len(pcm) / RATE:.1f}s of speech made in {said:.2f}s")
        print(f"[{code}] said:  {phrase}")
        print(f"[{code}] heard: {heard}   ({(time.time() - t) / TIMES:.2f}s)")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(sys.argv[1:] or list(locales.LANGUAGES))
