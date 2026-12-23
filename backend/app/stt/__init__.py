"""Speech-to-text behind one protocol, selected by ``STT_PROVIDER`` (STT-01, D-06).

``get_provider`` is the only entry point; adapters are imported lazily so the
default image never needs the optional ``local-stt`` extra.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from app.config import Settings
from app.stt.base import STTProvider

if TYPE_CHECKING:
    from app.stt.fake_provider import FakeProvider
    from app.stt.groq_provider import GroqProvider
    from app.stt.openai_provider import OpenAIProvider


def get_provider(settings: Settings) -> STTProvider:
    """Build the adapter named by ``settings.stt_provider`` (no code change per provider)."""
    match settings.stt_provider:
        case "groq":
            from app.stt.groq_provider import GroqProvider

            return GroqProvider(settings.groq_api_key, settings.groq_stt_model)
        case "openai":
            from app.stt.openai_provider import OpenAIProvider

            return OpenAIProvider(settings.openai_api_key, settings.openai_stt_model)
        case "faster-whisper-local":
            from app.stt.faster_whisper_provider import FasterWhisperProvider

            return FasterWhisperProvider(
                settings.local_whisper_model,
                settings.local_whisper_threads,
                download_root=str(_models_dir(settings)),
            )
        case "fake":
            from app.stt.fake_provider import FakeProvider

            return FakeProvider()
        case _:
            raise ValueError(f"unknown STT_PROVIDER: {settings.stt_provider!r}")


def _models_dir(settings: Settings) -> object:
    from pathlib import Path

    return Path(settings.audio_dir).parent / "models"


__all__ = ["get_provider", "STTProvider", "FakeProvider", "GroqProvider", "OpenAIProvider"]
