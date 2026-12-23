"""Groq adapter (whisper-large-v3-turbo) — filled in plan 02-01 Task 3."""

from __future__ import annotations

from app.stt.base import ProviderError, TranscriptionResult


class GroqProvider:
    name = "groq"
    model = "whisper-large-v3-turbo"

    def __init__(self, api_key: str, model: str) -> None:
        self.model = model

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        raise ProviderError("adapter not installed")
