"""The model runtime of the system: recognition and voice cloning. Piper runs everywhere and needs no engine.

An engine module has load_stt(name) -> (kind, transcribe(path, language, prompt) -> text) and load_vox(repo) -> model.
"""

import sys


def engine(system=sys.platform):
    if system == "darwin":
        from . import mlx

        return mlx
    if system == "win32":
        from . import cpu

        return cpu
    raise RuntimeError(f"no speech engine for {system} (docs/platforms.md)")
