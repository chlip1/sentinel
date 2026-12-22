"""The engine choice and the adapters, with stand-ins for the model packages."""

import os
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

import numpy as np
import soundfile as sf

from sentinel_speech.engines import cpu, engine, mlx


class EngineTest(unittest.TestCase):
    def test_mac_uses_mlx(self):
        self.assertIs(engine("darwin"), mlx)

    def test_windows_uses_the_processor(self):
        self.assertIs(engine("win32"), cpu)

    def test_other_systems_have_no_engine(self):
        with self.assertRaisesRegex(RuntimeError, "linux"):
            engine("linux")

    def test_parakeet(self):
        model = types.SimpleNamespace(transcribe=lambda path: types.SimpleNamespace(text=f"heard {path}"))
        fake = types.SimpleNamespace(from_pretrained=lambda _name: model)
        with patch.dict(sys.modules, {"parakeet_mlx": fake}):
            kind, transcribe = mlx.load_stt("parakeet")
        self.assertEqual((kind, transcribe("a.wav", "pl", None)), ("parakeet", "heard a.wav"))

    def test_whisper_gets_the_language_and_the_prompt(self):
        calls = []

        def run(path, **options):
            calls.append((path, options["language"], options["initial_prompt"]))
            return {"text": "heard"}

        with patch.dict(sys.modules, {"mlx_whisper": types.SimpleNamespace(transcribe=run)}):
            kind, transcribe = mlx.load_stt("whisper")
        self.assertEqual((kind, transcribe("a.wav", "pl", "hint")), ("whisper", "heard"))
        self.assertEqual(calls, [("a.wav", "pl", "hint")])


class CpuEngineTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = os.path.join(folder.name, "a.wav")
        sf.write(self.path, np.zeros(1600, dtype=np.float32), 16000)

    def test_parakeet_gets_the_samples(self):
        model = types.SimpleNamespace(recognize=lambda pcm, sample_rate: f"heard {pcm.dtype} {len(pcm)} {sample_rate}")
        fake = types.SimpleNamespace(load_model=lambda name, quantization, providers: model)
        with patch.dict(sys.modules, {"onnx_asr": fake}):
            kind, transcribe = cpu.load_stt("parakeet")
        self.assertEqual((kind, transcribe(self.path, "pl", None)), ("parakeet", "heard float32 1600 16000"))

    def test_whisper_gets_the_language_and_the_prompt(self):
        calls = []

        class Model:
            def __init__(self, name, device, compute_type):
                calls.append((name, device, compute_type))

            def transcribe(self, pcm, language, initial_prompt, beam_size):
                calls.append((len(pcm), language, initial_prompt, beam_size))
                return iter([types.SimpleNamespace(text=" heard"), types.SimpleNamespace(text=" it")]), None

        with patch.dict(sys.modules, {"faster_whisper": types.SimpleNamespace(WhisperModel=Model)}):
            kind, transcribe = cpu.load_stt("whisper")
        self.assertEqual((kind, transcribe(self.path, "pl", "hint")), ("whisper", "heard it"))
        self.assertEqual(calls, [("small", "cpu", "int8"), (1600, "pl", "hint", 1)])

    def test_there_are_no_cloned_voices(self):
        with self.assertRaisesRegex(RuntimeError, "Apple Silicon"):
            cpu.load_vox("any")


if __name__ == "__main__":
    unittest.main()
