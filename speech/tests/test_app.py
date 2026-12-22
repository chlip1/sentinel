"""The HTTP routes behind the guard, called as ASGI with the models replaced (needs fastapi, not MLX or Piper)."""

import asyncio
import json
import os
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

try:
    from sentinel_speech import app as service
    from sentinel_speech import models
except ImportError as e:  # fastapi is not installed
    service = None
    missing = str(e)

PORT = 7782
LOCAL = {"host": f"127.0.0.1:{PORT}"}
JSON = {**LOCAL, "content-type": "application/json"}


def request(method, path, headers, body=b"", query=""):
    """(status, headers, body) of one request to the app, as uvicorn would pass it."""
    sent = []
    messages = [{"type": "http.request", "body": body, "more_body": False}]

    async def receive():
        return messages.pop(0) if messages else {"type": "http.disconnect"}

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": query.encode(),
        "root_path": "",
        "server": ("127.0.0.1", PORT),
        "client": ("127.0.0.1", 50000),
        "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
    }
    with patch("builtins.print"):
        asyncio.run(service.app(scope, receive, send))
    start = next(m for m in sent if m["type"] == "http.response.start")
    data = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return start["status"], {k.decode(): v.decode() for k, v in start["headers"]}, data


def post_json(path, data, headers=JSON):
    return request("POST", path, headers, json.dumps(data).encode())


@unittest.skipIf(service is None, "fastapi is not installed")
class RoutesTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        voices = os.path.join(folder.name, "piper")
        os.makedirs(voices)
        open(os.path.join(voices, "pl_PL-gosia-medium.onnx"), "wb").close()
        self.spoken = []
        replaced = [
            patch.object(models, "PIPER_DIR", voices),
            patch.dict(models._voices, clear=True),
            patch.object(models, "stt_kind", lambda: "stand-in"),
            patch.dict(sys.modules, {"piper": self.fake_piper()}),
            patch.object(service, "VOX_REFS", {"ann": os.path.join(folder.name, "ann.wav")}),
            patch.object(service, "vox_wav", lambda text, who: self.spoken.append(("vox", text, who)) or b"RIFF"),
            patch.object(service, "transcribe_pcm", lambda pcm, code: f"{len(pcm)} samples in {code}"),
        ]
        for p in replaced:
            p.start()
            self.addCleanup(p.stop)

    def fake_piper(self):
        """Piper's two names that synthesis uses; a loaded voice writes a short silence and records what it said."""
        spoken = self.spoken

        class Voice:
            def __init__(self, path):
                self.path = path

            def synthesize_wav(self, text, out, syn_config):
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(22050)
                out.writeframes(b"\0\0")
                spoken.append(("piper", text, os.path.basename(self.path), syn_config.length_scale))

        config = lambda length_scale: types.SimpleNamespace(length_scale=length_scale)  # noqa: E731
        return types.SimpleNamespace(PiperVoice=types.SimpleNamespace(load=Voice), SynthesisConfig=config)

    def test_health_lists_the_voices(self):
        status, _, body = request("GET", "/health", LOCAL)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["voices"], ["pl_PL-gosia-medium"])

    def test_the_guard_covers_every_route(self):
        rebinding = {"host": f"evil.example:{PORT}", "content-type": "application/json"}
        foreign = {**JSON, "origin": "https://evil.example"}
        for headers in (rebinding, foreign):
            for method, path in (("GET", "/health"), ("POST", "/warm"), ("POST", "/stt"), ("POST", "/tts")):
                status, _, _ = request(method, path, headers, b"{}")
                self.assertEqual(status, 403, f"{method} {path} {headers}")
        self.assertEqual(self.spoken, [])

    def test_speaks_with_a_downloaded_voice_or_a_known_sample(self):
        status, headers, body = post_json("/tts", {"text": "Good morning", "voice": "pl_PL-gosia-medium", "pace": 1})
        self.assertEqual((status, headers["content-type"], body[:4]), (200, "audio/wav", b"RIFF"))
        self.assertEqual(post_json("/tts", {"text": "Hej", "voice": "vox:ann"})[0], 200)
        self.assertEqual(
            self.spoken, [("piper", "Good morning", "pl_PL-gosia-medium.onnx", 1.0), ("vox", "Hej", "ann")]
        )

    def test_refuses_paths_and_unknown_voices(self):
        for voice in ("../../../tmp/x", "/tmp/x", "a/b", "..", 7, ["x"]):
            self.assertEqual(post_json("/tts", {"text": "Hej", "voice": voice})[0], 400, voice)
        self.assertEqual(post_json("/tts", {"text": "Hej", "voice": "en_US-john-medium"})[0], 404)
        for voice in ("vox:../ann", "vox:nobody", "vox:"):
            self.assertEqual(post_json("/tts", {"text": "Hej", "voice": voice})[0], 404, voice)
        self.assertEqual(self.spoken, [])

    def test_answers_400_on_malformed_requests(self):
        for data in ({"text": 5}, {"text": "x", "pace": "fast"}, {"text": "x", "pace": 50}, {"text": "x", "pace": True}):
            self.assertEqual(post_json("/tts", data)[0], 400, data)
        for data in ({"text": 5}, {"text": "x", "language": ["pl"]}, [], "text", None):
            self.assertEqual(post_json("/tts", data)[0], 400, data)
            self.assertEqual(post_json("/speakable", data)[0], 400, data)
        self.assertEqual(request("POST", "/tts", JSON, b"{")[0], 400)
        self.assertEqual(request("POST", "/speakable", JSON, b"\xff")[0], 400)

    def test_wants_its_own_content_types(self):
        simple = {**LOCAL, "content-type": "text/plain"}
        self.assertEqual(request("POST", "/tts", simple, b'{"text":"Hej"}')[0], 415)
        self.assertEqual(request("POST", "/speakable", LOCAL, b'{"text":"Hej"}')[0], 415)
        self.assertEqual(request("POST", "/stt", simple, b"\0" * 6400)[0], 415)

    def test_recognises_float_samples(self):
        audio = {**LOCAL, "content-type": "application/octet-stream"}
        status, _, body = request("POST", "/stt", audio, b"\0" * 6400, "language=en")
        self.assertEqual((status, json.loads(body)["text"]), (200, "1600 samples in en"))
        self.assertEqual(request("POST", "/stt", audio, b"\0" * 6401)[0], 400)

    def test_speakable_preview(self):
        status, _, body = post_json("/speakable", {"text": "**Done**", "language": "en"})
        self.assertEqual((status, json.loads(body)), (200, {"text": "Done"}))


if __name__ == "__main__":
    unittest.main()
