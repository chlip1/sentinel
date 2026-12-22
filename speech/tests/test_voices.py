"""Voice names: only a Piper voice downloaded into models/piper, never a path to another file."""

import os
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from sentinel_speech import models


class VoiceNameTest(unittest.TestCase):
    def test_bare_names_are_valid(self):
        for name in ("pl_PL-mc_speech-medium", "en_US-john-medium", "my.voice-1"):
            self.assertTrue(models.valid_voice_name(name), name)

    def test_paths_and_odd_values_are_not(self):
        for name in ("../x", "..", "a/b", "a\\b", "/tmp/x", "C:x", ".hidden", "a..b", "", " x", "x\n", None, 1, ["x"]):
            self.assertFalse(models.valid_voice_name(name), repr(name))
        self.assertFalse(models.valid_voice_name("x" * 101))


class LoadVoiceTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = folder.name
        self.voices = os.path.join(self.root, "models", "piper")
        os.makedirs(self.voices)
        for name in ("pl_PL-gosia-medium", "bad name"):
            open(os.path.join(self.voices, f"{name}.onnx"), "wb").close()
        open(os.path.join(self.root, "outside.onnx"), "wb").close()
        self.loaded = []
        piper = types.SimpleNamespace(PiperVoice=types.SimpleNamespace(load=lambda path: self.loaded.append(path)))
        for p in (patch.object(models, "PIPER_DIR", self.voices), patch.dict(models._voices, clear=True)):
            p.start()
            self.addCleanup(p.stop)
        modules = patch.dict(sys.modules, {"piper": piper})
        modules.start()
        self.addCleanup(modules.stop)

    def test_lists_only_valid_names(self):
        self.assertEqual(models.piper_voices(), ["pl_PL-gosia-medium"])

    def test_loads_a_downloaded_voice_from_the_models_folder(self):
        models.load_voice("pl_PL-gosia-medium")
        self.assertEqual(self.loaded, [os.path.join(self.voices, "pl_PL-gosia-medium.onnx")])

    def test_refuses_a_path_to_another_file(self):
        for name in ("../../outside", os.path.join(self.root, "outside"), "../outside"):
            with self.assertRaises(ValueError, msg=name):
                models.load_voice(name)
        self.assertEqual(self.loaded, [])

    def test_a_voice_that_is_not_downloaded_is_not_found(self):
        with self.assertRaises(FileNotFoundError):
            models.load_voice("en_US-john-medium")
        self.assertEqual(self.loaded, [])


if __name__ == "__main__":
    unittest.main()
