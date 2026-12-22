"""HTTP API for the Sentinel server: /health, /warm, /stt (16 kHz float PCM), /tts (WAV) and /speakable.

Every route sits behind the guard in guard.py (local Host, no foreign Origin, body limits). A voice is either a
Piper voice downloaded into models/piper or `vox:<name>` for a sample in the voice folders; never a path.
"""

import os
import re
import tempfile
import threading
import time
from contextlib import asynccontextmanager

import numpy as np
import soundfile as sf
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

from . import locales, models
from .guard import LocalOnly
from .settings import DEFAULT_VOICE, EXTRA, LANGUAGE, VOX_REFS
from .synthesis import piper_wav, prepare_vox, vox_wav
from .text import build_fixes, build_say, fix_text, owner_prompt, speakable

FIXES = {code: build_fixes(EXTRA, code) for code in locales.LANGUAGES}
SAY = {code: build_say(EXTRA, code) for code in locales.LANGUAGES}
WHISPER_PROMPT = {code: owner_prompt(EXTRA, code) for code in locales.LANGUAGES}
MIN_SAMPLES = 1600
MIN_PACE, MAX_PACE = 0.3, 3.0


class BadRequest(Exception):
    def __init__(self, status, reason):
        super().__init__(reason)
        self.status = status
        self.reason = reason


def transcribe_pcm(pcm, code=LANGUAGE):
    with tempfile.TemporaryDirectory(prefix="sentinel-") as folder:
        path = os.path.join(folder, "speech.wav")
        sf.write(path, pcm, 16000)
        return models.transcribe_file(path, code, WHISPER_PROMPT.get(code))


def warm():
    """Loads the voice and the recogniser and runs one silent recognition, so the first question is fast."""
    t = time.time()
    voice = locales.get(LANGUAGE).FALLBACK_VOICE if DEFAULT_VOICE.startswith("vox:") else DEFAULT_VOICE
    try:
        models.load_voice(voice)
    except FileNotFoundError:
        print(f"voice {voice} is not in models/piper yet", flush=True)
    models.load_stt()
    transcribe_pcm(np.zeros(16000, dtype=np.float32))
    print(f"speech ready in {time.time() - t:.1f}s (stt={models.stt_kind()}, voice={DEFAULT_VOICE})", flush=True)
    if DEFAULT_VOICE.startswith("vox:"):
        threading.Thread(target=prepare_vox, daemon=True).start()


@asynccontextmanager
async def lifespan(_app):
    warm()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(LocalOnly)


@app.exception_handler(BadRequest)
async def bad_request(_request, e):
    return JSONResponse({"error": e.reason}, status_code=e.status)


def media_type(request):
    return request.headers.get("content-type", "").split(";")[0].strip().lower()


async def json_body(request):
    """The JSON object of the request; 415 without `Content-Type: application/json`, 400 for anything else."""
    if media_type(request) != "application/json":
        raise BadRequest(415, "expected application/json")
    try:
        data = await request.json()
    except ValueError:
        raise BadRequest(400, "invalid JSON") from None
    if not isinstance(data, dict):
        raise BadRequest(400, "expected a JSON object")
    return data


def language_of(data):
    value = data.get("language", LANGUAGE)
    if not isinstance(value, str):
        raise BadRequest(400, "language must be text")
    return locales.get(value).CODE


def text_of(data):
    value = data.get("text", "")
    if not isinstance(value, str):
        raise BadRequest(400, "text must be text")
    return value


def pace_of(data):
    value = data.get("pace", 0.92)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not MIN_PACE <= value <= MAX_PACE:
        raise BadRequest(400, f"pace must be a number from {MIN_PACE} to {MAX_PACE}")
    return float(value)


def voice_of(data):
    """("vox", name) for a known voice sample, ("piper", name) for a valid Piper name; 400 or 404 otherwise."""
    name = data.get("voice") or DEFAULT_VOICE
    if not isinstance(name, str):
        raise BadRequest(400, "voice must be text")
    if name.startswith("vox:"):
        who = name.split(":", 1)[1]
        if who not in VOX_REFS:
            raise BadRequest(404, "no such voice sample")
        return "vox", who
    if not models.valid_voice_name(name):
        raise BadRequest(400, "not a voice name")
    return "piper", name


@app.get("/health")
def health():
    return {"ok": True, "stt": models.stt_kind(), "voices": models.piper_voices(), "vox": sorted(VOX_REFS)}


@app.post("/warm")
async def warm_up():
    t = time.time()
    transcribe_pcm((np.random.randn(8000) * 0.001).astype(np.float32))
    return {"ms": round((time.time() - t) * 1000)}


@app.post("/stt")
async def transcribe(request: Request, language: str = LANGUAGE):
    if media_type(request) != "application/octet-stream":
        raise BadRequest(415, "expected application/octet-stream")
    code = locales.get(language).CODE
    body = await request.body()
    if len(body) % 4:
        raise BadRequest(400, "expected 32-bit float samples")
    pcm = np.frombuffer(body, dtype=np.float32)
    if pcm.size < MIN_SAMPLES:
        return {"text": "", "ms": 0}
    t = time.time()
    text = transcribe_pcm(pcm, code)
    return {"text": fix_text(text, FIXES[code]), "ms": round((time.time() - t) * 1000)}


@app.post("/tts")
async def tts(request: Request):
    data = await json_body(request)
    code = language_of(data)
    kind, name = voice_of(data)
    pace = pace_of(data)
    text = speakable(text_of(data), SAY[code], code)
    if not text:
        return Response(status_code=204)
    if kind == "vox":
        wav = await run_in_threadpool(vox_wav, text, name)
        return Response(content=wav, media_type="audio/wav")
    try:
        wav = piper_wav(text, name, pace)
    except FileNotFoundError:
        return Response(content=f"voice {name} is not downloaded", status_code=404)
    return Response(content=wav, media_type="audio/wav", headers={"X-Spoken": re.sub(r"[^\x20-\x7e]", "?", text[:200])})


@app.post("/speakable")
async def preview(request: Request):
    data = await json_body(request)
    code = language_of(data)
    return JSONResponse({"text": speakable(text_of(data), SAY[code], code)})
