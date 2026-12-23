"""Test-only provider (D-14): canned PT-BR text with messy whitespace.

Selected by ``STT_PROVIDER=fake``; ``config.validate_runtime`` refuses it in
production so a copied ``.env`` can never "transcribe" every dictation to this.
"""

from __future__ import annotations

from app.stt.base import ProviderError, TranscriptionResult

FAKE_TRANSCRIPT = (
    "  Percebi que penso tanto   antes de agir\n\n\nque travo sempre que não tenho garantia.  "
)


class FakeProvider:
    name = "fake"
    model = "fake-pt-BR"

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        if not audio:
            raise ProviderError("empty audio")
        return TranscriptionResult(text=FAKE_TRANSCRIPT, model=self.model, duration_ms=None)
