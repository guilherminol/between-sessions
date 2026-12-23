"""OpenAI adapter (whisper-1 by default) — filled in plan 02-01 Task 3."""

from __future__ import annotations

from app.stt.base import ProviderError, TranscriptionResult


class OpenAIProvider:
    name = "openai"
    model = "whisper-1"

    def __init__(self, api_key: str, model: str) -> None:
        self.model = model

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        raise ProviderError("adapter not installed")
