"""Windows: Parakeet on ONNX Runtime (the model the Mac uses) or Whisper on CTranslate2, both on the processor."""

import os

import soundfile as sf

WHISPER = os.environ.get("SENTINEL_WHISPER", "small")


def load_stt(name):
    """The packages are imported only when their model is needed. They get samples: their own WAV readers are pickier."""
    if name == "whisper":
        from faster_whisper import WhisperModel

        whisper = WhisperModel(WHISPER, device="cpu", compute_type="int8")

        def transcribe(path, language, prompt):
            segments, _ = whisper.transcribe(samples(path), language=language, initial_prompt=prompt, beam_size=1)
            return "".join(s.text for s in segments).strip()

        return "whisper", transcribe

    import onnx_asr

    model = onnx_asr.load_model("nemo-parakeet-tdt-0.6b-v3", quantization="int8", providers=["CPUExecutionProvider"])
    return "parakeet", lambda path, language, prompt: model.recognize(samples(path), sample_rate=16000)


def samples(path):
    return sf.read(path, dtype="float32")[0]


def load_vox(repo):
    raise RuntimeError("cloned voices need Apple Silicon (docs/platforms.md)")
