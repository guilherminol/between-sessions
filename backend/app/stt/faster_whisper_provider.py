"""faster-whisper adapter (optional extra ``local-stt``) — filled in plan 02-01 Task 4."""

from __future__ import annotations

from app.stt.base import ProviderError, TranscriptionResult


class FasterWhisperProvider:
    name = "faster-whisper-local"
    model = "small"

    def __init__(self, model_name: str, threads: int, download_root: str) -> None:
        self.model = model_name

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        raise ProviderError("adapter not installed")
