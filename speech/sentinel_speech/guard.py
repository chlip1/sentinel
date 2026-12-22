"""The service's own guard, in front of every route (pure ASGI, so it is tested without the web framework).

The speech service listens on 127.0.0.1 and has one client: the Sentinel server, which sends neither an `Origin`
nor `Sec-Fetch-*` headers. A browser on the same Mac can still reach 127.0.0.1, so the guard refuses:

- a `Host` other than 127.0.0.1, localhost or [::1] on the service's own port (DNS rebinding: a foreign domain that
  resolves to 127.0.0.1 keeps its own name in `Host`),
- an `Origin` other than the service's own address, `null` included (another page in the browser),
- `Sec-Fetch-Site` other than `none` or `same-origin` (a request a foreign page started without an `Origin`),
- a body larger than the route allows (413), so a client that does get in cannot fill the memory.

A process of the same user can forge every header; that is outside the threat model (SECURITY.md).
"""

import json

LOCAL_HOSTS = ("127.0.0.1", "localhost", "[::1]")
SAFE_FETCH_SITES = ("none", "same-origin")
# 16 kHz float32 audio: 4 bytes a sample, at most ten minutes in one utterance.
MAX_AUDIO_BYTES = 16000 * 4 * 600
MAX_JSON_BYTES = 1024 * 1024
BODY_LIMITS = {"/stt": MAX_AUDIO_BYTES}


class BodyTooLarge(Exception):
    pass


def split_host(value):
    """(name, port) of a Host header; the port is None when missing, and the whole value is None when malformed."""
    value = (value or "").strip().lower()
    if value.startswith("["):
        end = value.find("]")
        if end < 0:
            return None
        name, rest = value[: end + 1], value[end + 1 :]
    else:
        name, _, port = value.partition(":")
        rest = f":{port}" if _ else ""
    if not name:
        return None
    if not rest:
        return name, None
    if not rest.startswith(":") or not rest[1:].isdigit():
        return None
    return name, int(rest[1:])


def refusal(headers, server_port):
    """None when the request may go on, otherwise the reason. `headers` maps lower-case names to text."""
    host = split_host(headers.get("host"))
    if host is None or host[0] not in LOCAL_HOSTS:
        return "foreign host"
    if server_port is not None and (host[1] or 80) != server_port:
        return "foreign port"
    origin = headers.get("origin")
    if origin is not None:
        own = {f"http://{name}:{server_port}" for name in LOCAL_HOSTS} if server_port else set()
        if origin.strip().lower().rstrip("/") not in own:
            return "foreign origin"
    site = headers.get("sec-fetch-site")
    if site is not None and site.strip().lower() not in SAFE_FETCH_SITES:
        return "cross-site request"
    return None


def body_limit(path):
    return BODY_LIMITS.get(path, MAX_JSON_BYTES)


def _headers(scope):
    """Header names in lower case; a repeated header is joined, so it cannot hide behind its first copy."""
    out = {}
    for name, value in scope.get("headers") or []:
        key = name.decode("latin-1").lower()
        text = value.decode("latin-1")
        out[key] = f"{out[key]}, {text}" if key in out else text
    return out


async def _refuse(send, status, reason):
    body = json.dumps({"error": reason}).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
        }
    )
    await send({"type": "http.response.body", "body": body})


class LocalOnly:
    """ASGI middleware: lets through only the local Sentinel server, as described in the module docstring."""

    def __init__(self, app, port=None, log=None):
        self.app = app
        self.port = port
        self.log = log or (lambda text: print(text, flush=True))

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        headers = _headers(scope)
        server = scope.get("server")
        port = self.port if self.port is not None else (server[1] if server else None)
        reason = refusal(headers, port)
        if reason:
            self.log(f"[guard] refused {scope.get('method', 'WS')} {scope.get('path')}: {reason}")
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 1008})
            return await _refuse(send, 403, reason)
        if scope["type"] == "websocket":
            return await self.app(scope, receive, send)
        limit = body_limit(scope.get("path", ""))
        length = headers.get("content-length")
        if length is not None and (not length.strip().isdigit() or int(length) > limit):
            return await _refuse(send, 413, "body too large")
        received = 0
        started = False

        async def limited():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise BodyTooLarge()
            return message

        async def tracked(message):
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, limited, tracked)
        except BodyTooLarge:
            if not started:
                await _refuse(send, 413, "body too large")
