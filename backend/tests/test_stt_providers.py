"""Provider factory (STT-01): selection by env, lazy imports, adapters (Task 3), local (Task 4)."""

from __future__ import annotations

import pytest

from app.config import Settings
from app.stt import get_provider
from app.stt.base import ProviderError, ProviderRejected, ProviderTimeout, TranscriptionResult
from app.stt.fake_provider import FAKE_TRANSCRIPT, FakeProvider
from tests.conftest import TEST_KEY


def _settings(**overrides: str) -> Settings:
    base = {
        "db_key": TEST_KEY,
        "setup_secret": "s",
        "stt_provider": "fake",
        "audio_dir": "/tmp/stt-tests-audio",
    }
    base.update(overrides)
    return Settings(**base)  # type: ignore[arg-type]


def test_factory_returns_the_fake_provider() -> None:
    provider = get_provider(_settings(stt_provider="fake"))
    assert isinstance(provider, FakeProvider)
    assert provider.name == "fake" and provider.model == "fake-pt-BR"


def test_factory_refuses_an_unknown_provider_bypassing_settings() -> None:
    """The exhaustive branch: a value pydantic never allows still fails fast."""
    bogus = Settings.model_construct(
        db_key=TEST_KEY, setup_secret="s", stt_provider="nope", audio_dir="/tmp/x"
    )
    with pytest.raises(ValueError, match="unknown STT_PROVIDER"):
        get_provider(bogus)


def test_fake_provider_returns_the_canned_text_and_refuses_empty_audio() -> None:
    provider = FakeProvider()
    result = provider.transcribe(b"abc", mime="audio/wav", filename="a.wav", language="pt")
    assert isinstance(result, TranscriptionResult)
    assert result.text == FAKE_TRANSCRIPT
    with pytest.raises(ProviderError, match="empty audio"):
        provider.transcribe(b"", mime="audio/wav", filename="a.wav", language="pt")


def test_error_hierarchy() -> None:
    assert issubclass(ProviderRejected, ProviderError)
    assert issubclass(ProviderTimeout, ProviderError)
    assert ProviderRejected("x", status_code=400).status_code == 400
