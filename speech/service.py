"""Entry point: `python speech/service.py [port]` (the Sentinel server starts it from the project's .venv)."""

import socket
import sys

import uvicorn

from sentinel_speech.app import app


def port_taken(port):
    probe = socket.socket()
    try:
        probe.bind(("127.0.0.1", port))
        return False
    except OSError:
        return True
    finally:
        probe.close()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 7771
    if port_taken(port):
        print(f"port {port} in use: the speech service is already running", flush=True)
        sys.exit(0)
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")
