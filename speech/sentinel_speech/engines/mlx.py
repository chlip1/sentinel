"""Apple Silicon: Parakeet, Whisper and VoxCPM on MLX. The packages are imported only when their model is needed."""


def load_stt(name):
    if name == "whisper":
        import mlx_whisper

        def transcribe(path, language, prompt):
            r = mlx_whisper.transcribe(
                path,
                path_or_hf_repo="mlx-community/whisper-large-v3-turbo",
                language=language,
                initial_prompt=prompt,
            )
            return r["text"]

        return "whisper", transcribe

    from parakeet_mlx import from_pretrained

    model = from_pretrained("mlx-community/parakeet-tdt-0.6b-v3")
    return "parakeet", lambda path, language, prompt: model.transcribe(path).text


def load_vox(repo):
    from mlx_audio.tts.utils import load

    return load(repo)
