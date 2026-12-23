"""Provider factory (STT-01): selection by env, lazy imports, adapters (Task 3), local (Task 4)."""

from __future__ import annotations

from pathlib import Path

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


# --- cloud adapters (plan 02-01 Task 3): documented SDK calls with mocked clients ----------


class _FakeTranscriptions:
    def __init__(self, result_text: str = "  olá   mundo\n", exc: Exception | None = None) -> None:
        self.calls: list[dict[str, object]] = []
        self.result_text = result_text
        self.exc = exc

    def create(self, **kwargs: object) -> object:
        self.calls.append(kwargs)
        if self.exc is not None:
            raise self.exc
        return type("Transcription", (), {"text": self.result_text})()


class _FakeClient:
    def __init__(self, transcriptions: _FakeTranscriptions, **kwargs: object) -> None:
        self.kwargs = kwargs
        self.audio = type("Audio", (), {"transcriptions": transcriptions})()


def test_groq_adapter_calls_the_documented_sdk_method(monkeypatch: pytest.MonkeyPatch) -> None:
    import groq

    fake = _FakeTranscriptions("texto do groq")
    monkeypatch.setattr(groq, "Groq", lambda **kw: _FakeClient(fake, **kw))
    from app.stt.groq_provider import GroqProvider

    provider = GroqProvider("key", "whisper-large-v3-turbo")
    result = provider.transcribe(b"abc", mime="audio/webm", filename="audio.webm", language="pt")
    assert result.text == "texto do groq" and result.model == "whisper-large-v3-turbo"
    call = fake.calls[0]
    assert call["model"] == "whisper-large-v3-turbo"
    assert call["file"] == ("audio.webm", b"abc", "audio/webm")
    assert call["language"] == "pt"
    assert call["response_format"] == "json" and call["temperature"] == 0.0


def test_openai_adapter_calls_the_documented_sdk_method(monkeypatch: pytest.MonkeyPatch) -> None:
    import openai

    fake = _FakeTranscriptions("texto da openai")
    monkeypatch.setattr(openai, "OpenAI", lambda **kw: _FakeClient(fake, **kw))
    from app.stt.openai_provider import OpenAIProvider

    provider = OpenAIProvider("key", "whisper-1")
    result = provider.transcribe(b"abc", mime="audio/mp4", filename="audio.mp4", language="pt")
    assert result.text == "texto da openai" and result.model == "whisper-1"
    call = fake.calls[0]
    assert call["model"] == "whisper-1"
    assert call["file"] == ("audio.mp4", b"abc", "audio/mp4")
    assert call["language"] == "pt"
    assert (
        "response_format" not in call
    )  # json is the default and the only format every model takes


def test_openai_adapter_uses_httpx2_timeouts(monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx2
    import openai

    captured: dict[str, object] = {}

    class _Client:
        def __init__(self, **kw: object) -> None:
            captured.update(kw)
            self.audio = type("Audio", (), {"transcriptions": _FakeTranscriptions("x")})()

    monkeypatch.setattr(openai, "OpenAI", _Client)
    from app.stt.openai_provider import OpenAIProvider

    OpenAIProvider("key", "whisper-1").transcribe(
        b"a", mime="audio/mp4", filename="a", language="pt"
    )
    assert isinstance(captured["timeout"], httpx2.Timeout)
    assert captured["max_retries"] == 2 and captured["api_key"] == "key"


def test_groq_adapter_uses_httpx_timeouts(monkeypatch: pytest.MonkeyPatch) -> None:
    import groq
    import httpx

    captured: dict[str, object] = {}

    class _Client:
        def __init__(self, **kw: object) -> None:
            captured.update(kw)
            self.audio = type("Audio", (), {"transcriptions": _FakeTranscriptions("x")})()

    monkeypatch.setattr(groq, "Groq", _Client)
    from app.stt.groq_provider import GroqProvider

    GroqProvider("key", "m").transcribe(b"a", mime="audio/webm", filename="a", language="pt")
    assert isinstance(captured["timeout"], httpx.Timeout)


@pytest.mark.parametrize(
    "status,expected",
    [
        (400, ProviderRejected),
        (415, ProviderRejected),
        (422, ProviderRejected),
        (500, ProviderError),
        (504, ProviderTimeout),
    ],
)
def test_groq_status_errors_map_without_the_body(
    monkeypatch: pytest.MonkeyPatch, status: int, expected: type[Exception]
) -> None:
    import groq
    import httpx

    exc = groq.APIStatusError(
        "secret body",
        response=httpx.Response(status, request=httpx.Request("POST", "https://x")),
        body={"error": "secret"},
    )
    monkeypatch.setattr(groq, "Groq", lambda **kw: _FakeClient(_FakeTranscriptions(exc=exc), **kw))
    from app.stt.groq_provider import GroqProvider

    with pytest.raises(expected) as info:
        GroqProvider("key", "m").transcribe(b"a", mime="audio/webm", filename="a", language="pt")
    assert "secret" not in str(info.value)
    assert getattr(info.value, "status_code", None) == status


@pytest.mark.parametrize(
    "status,expected", [(400, ProviderRejected), (500, ProviderError), (408, ProviderTimeout)]
)
def test_openai_status_errors_map(
    monkeypatch: pytest.MonkeyPatch, status: int, expected: type[Exception]
) -> None:
    import httpx2
    import openai

    exc = openai.APIStatusError(
        "secret body",
        response=httpx2.Response(status, request=httpx2.Request("POST", "https://x")),
        body={"error": "secret"},
    )
    monkeypatch.setattr(
        openai, "OpenAI", lambda **kw: _FakeClient(_FakeTranscriptions(exc=exc), **kw)
    )
    from app.stt.openai_provider import OpenAIProvider

    with pytest.raises(expected):
        OpenAIProvider("key", "m").transcribe(b"a", mime="audio/mp4", filename="a", language="pt")


def test_transport_timeouts_and_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    import groq
    import httpx
    import httpx2
    import openai

    monkeypatch.setattr(
        groq,
        "Groq",
        lambda **kw: _FakeClient(_FakeTranscriptions(exc=httpx.ReadTimeout("t")), **kw),
    )
    monkeypatch.setattr(
        openai,
        "OpenAI",
        lambda **kw: _FakeClient(_FakeTranscriptions(exc=httpx2.ConnectError("c")), **kw),
    )
    from app.stt.groq_provider import GroqProvider
    from app.stt.openai_provider import OpenAIProvider

    with pytest.raises(ProviderTimeout):
        GroqProvider("key", "m").transcribe(b"a", mime="audio/webm", filename="a", language="pt")
    with pytest.raises(ProviderError) as info:
        OpenAIProvider("key", "m").transcribe(b"a", mime="audio/mp4", filename="a", language="pt")
    assert not isinstance(info.value, ProviderTimeout)


def test_empty_key_is_a_clear_provider_error_not_a_crash() -> None:
    from app.stt.groq_provider import GroqProvider
    from app.stt.openai_provider import OpenAIProvider

    for provider in (GroqProvider("", "m"), OpenAIProvider("", "m")):
        assert provider.name  # the badge can still read name/model
        with pytest.raises(ProviderError, match="api key not configured"):
            provider.transcribe(b"a", mime="audio/webm", filename="a", language="pt")


def test_factory_builds_the_cloud_adapters_from_settings() -> None:
    groq_provider = get_provider(
        _settings(stt_provider="groq", groq_api_key="k", groq_stt_model="whisper-large-v3")
    )
    assert groq_provider.name == "groq" and groq_provider.model == "whisper-large-v3"
    openai_provider = get_provider(
        _settings(
            stt_provider="openai", openai_api_key="k", openai_stt_model="gpt-4o-mini-transcribe"
        )
    )
    assert openai_provider.name == "openai" and openai_provider.model == "gpt-4o-mini-transcribe"


# --- faster-whisper-local (plan 02-01 Task 4) ---------------------------------------


def test_local_adapter_without_the_extra_is_a_clear_error() -> None:
    pytest.importorskip("app.stt.faster_whisper_provider")
    from app.stt.faster_whisper_provider import FasterWhisperProvider, reset_model_cache_for_tests

    reset_model_cache_for_tests()
    provider = FasterWhisperProvider("small", 2, "/tmp/stt-models-test")
    assert provider.name == "faster-whisper-local" and provider.model == "small"
    try:
        import faster_whisper  # noqa: F401

        installed = True
    except ImportError:
        installed = False
    if not installed:
        with pytest.raises(ProviderError, match="local-stt extra not installed"):
            provider.transcribe(b"abc", mime="audio/webm", filename="a", language="pt")
    reset_model_cache_for_tests()


def test_local_adapter_transcribes_through_a_model_double(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """With the extra "installed" (a stub module), the adapter builds WhisperModel once."""
    import sys
    import types

    from app.stt.faster_whisper_provider import FasterWhisperProvider, reset_model_cache_for_tests

    reset_model_cache_for_tests()
    calls: list[dict[str, object]] = []

    class _Model:
        def __init__(self, name: str, **kwargs: object) -> None:
            calls.append({"ctor": (name, kwargs)})

        def transcribe(self, src: object, *, language: str, beam_size: int) -> object:
            calls.append({"transcribe": (language, beam_size)})
            segments = [
                types.SimpleNamespace(text="Percebi que "),
                types.SimpleNamespace(text="penso muito."),
            ]
            info = types.SimpleNamespace(duration=1.5)
            return iter(segments), info

    stub = types.ModuleType("faster_whisper")
    stub.WhisperModel = _Model  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "faster_whisper", stub)
    root = tmp_path / "models"
    provider = FasterWhisperProvider("small", 2, str(root))
    result = provider.transcribe(b"abc", mime="audio/mp4", filename="a.mp4", language="pt")
    assert result.text == "Percebi que penso muito." and result.model == "small"
    assert result.duration_ms == 1500
    ctor_name, kwargs = calls[0]["ctor"]  # type: ignore[index]
    assert ctor_name == "small"
    assert kwargs["device"] == "cpu" and kwargs["compute_type"] == "int8"
    assert kwargs["cpu_threads"] == 2 and kwargs["download_root"] == str(root)
    assert calls[1]["transcribe"] == ("pt", 5)  # type: ignore[comparison-overlap]
    # Second call reuses the cached model (no second constructor call).
    provider.transcribe(b"abc", mime="audio/mp4", filename="a.mp4", language="pt")
    assert len([c for c in calls if "ctor" in c]) == 1
    reset_model_cache_for_tests()


def test_factory_builds_the_local_adapter_from_settings() -> None:
    provider = get_provider(
        _settings(
            stt_provider="faster-whisper-local",
            local_whisper_model="base",
            local_whisper_threads="3",
            audio_dir="/tmp/stt-local/audio",
        )
    )
    assert provider.name == "faster-whisper-local" and provider.model == "base"
