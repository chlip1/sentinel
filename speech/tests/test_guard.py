"""The guard in front of the speech service: local Host, no foreign Origin, body limits (pure ASGI, no framework)."""

import asyncio
import unittest

from sentinel_speech.guard import MAX_JSON_BYTES, LocalOnly, refusal, split_host

PORT = 7781
OWN = f"127.0.0.1:{PORT}"


def call(headers, path="/tts", body=b"", chunks=None, port=PORT, kind="http"):
    """Runs one request through the guard around an app that reads the body and answers 200 with its length."""
    seen = {}

    async def app(scope, receive, send):
        size = 0
        while True:
            message = await receive()
            size += len(message.get("body", b""))
            if not message.get("more_body"):
                break
        seen["size"] = size
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    parts = chunks if chunks is not None else [body]
    messages = [
        {"type": "http.request", "body": part, "more_body": i < len(parts) - 1} for i, part in enumerate(parts)
    ]
    sent = []

    async def receive():
        return messages.pop(0)

    async def send(message):
        sent.append(message)

    scope = {
        "type": kind,
        "method": "POST",
        "path": path,
        "server": ("127.0.0.1", port),
        "headers": [(k.encode(), v.encode()) for k, v in (headers.items() if isinstance(headers, dict) else headers)],
    }
    asyncio.run(LocalOnly(app, log=lambda _text: None)(scope, receive, send))
    return sent, seen


def status(headers, **options):
    sent, _ = call(headers, **options)
    return sent[0].get("status") or sent[0]["type"]


class HostTest(unittest.TestCase):
    def test_splits_the_host_header(self):
        self.assertEqual(split_host("127.0.0.1:7771"), ("127.0.0.1", 7771))
        self.assertEqual(split_host("LocalHost"), ("localhost", None))
        self.assertEqual(split_host("[::1]:7771"), ("[::1]", 7771))
        for bad in ("", ":7771", "[::1", "127.0.0.1:x", "127.0.0.1:7771:1", "[::1]x"):
            self.assertIsNone(split_host(bad), bad)

    def test_lets_the_local_server_in(self):
        for host in (OWN, f"localhost:{PORT}", f"[::1]:{PORT}", f"LOCALHOST:{PORT}"):
            self.assertIsNone(refusal({"host": host}, PORT), host)
            self.assertEqual(status({"host": host}), 200)

    def test_refuses_dns_rebinding_and_other_hosts(self):
        for host in (f"evil.example:{PORT}", "evil.example", f"127.0.0.1.evil.example:{PORT}", f"0.0.0.0:{PORT}", ""):
            self.assertEqual(status({"host": host}), 403, host)
        self.assertEqual(status({}), 403)

    def test_refuses_another_port_or_none(self):
        self.assertEqual(status({"host": "127.0.0.1:7770"}), 403)
        self.assertEqual(status({"host": "127.0.0.1"}), 403)

    def test_a_repeated_header_cannot_hide_a_foreign_value(self):
        self.assertEqual(status([("host", OWN), ("host", "evil.example")]), 403)
        self.assertEqual(status([("host", OWN), ("Origin", f"http://{OWN}"), ("origin", "https://evil.example")]), 403)


class OriginTest(unittest.TestCase):
    def test_refuses_foreign_pages(self):
        for origin in ("https://evil.example", "null", "http://127.0.0.1:7770", "http://localhost", ""):
            self.assertEqual(status({"host": OWN, "origin": origin}), 403, origin)

    def test_allows_its_own_origin(self):
        self.assertEqual(status({"host": OWN, "origin": f"http://127.0.0.1:{PORT}"}), 200)
        self.assertEqual(status({"host": OWN, "origin": f"http://localhost:{PORT}/"}), 200)

    def test_refuses_cross_site_requests_without_an_origin(self):
        for site in ("cross-site", "same-site"):
            self.assertEqual(status({"host": OWN, "sec-fetch-site": site}), 403, site)
        for site in ("none", "same-origin"):
            self.assertEqual(status({"host": OWN, "sec-fetch-site": site}), 200, site)

    def test_closes_a_foreign_websocket(self):
        sent, _ = call({"host": "evil.example"}, kind="websocket")
        self.assertEqual(sent, [{"type": "websocket.close", "code": 1008}])

    def test_lets_lifespan_through(self):
        events = []

        async def app(scope, receive, send):
            events.append(scope["type"])

        asyncio.run(LocalOnly(app)({"type": "lifespan"}, None, None))
        self.assertEqual(events, ["lifespan"])


class BodyLimitTest(unittest.TestCase):
    def test_refuses_a_declared_body_over_the_limit(self):
        headers = {"host": OWN, "content-length": str(MAX_JSON_BYTES + 1)}
        sent, seen = call(headers)
        self.assertEqual(sent[0]["status"], 413)
        self.assertEqual(seen, {})
        self.assertEqual(status({"host": OWN, "content-length": "-1"}), 413)

    def test_stops_a_streamed_body_over_the_limit(self):
        chunk = b"x" * (MAX_JSON_BYTES // 2 + 1)
        sent, seen = call({"host": OWN}, chunks=[chunk, chunk])
        self.assertEqual(sent[0]["status"], 413)
        self.assertEqual(seen, {})

    def test_audio_gets_a_larger_limit(self):
        chunk = b"\0" * (MAX_JSON_BYTES + 4)
        sent, seen = call({"host": OWN}, path="/stt", body=chunk)
        self.assertEqual(sent[0]["status"], 200)
        self.assertEqual(seen["size"], len(chunk))


if __name__ == "__main__":
    unittest.main()
