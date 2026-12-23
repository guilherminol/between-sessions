"""POST /api/transcriptions (STT-02, CAP-01): limits, allow-list, generic errors, no audio kept."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from app.stt import service
from app.stt.base import ProviderError, ProviderRejected, ProviderTimeout, TranscriptionResult
from tests.conftest import wav_bytes

EXPECTED_CLEAN = "Percebi que penso tanto antes de agir\n\nque travo sempre que não tenho garantia."


def _upload(client: TestClient, data: bytes, mime: str = "audio/webm", **form: str):
    return client.post(
        "/api/transcriptions",
        files={"file": ("audio.webm", data, mime)},
        data={"language": "pt", **form},
    )


def test_transcription_returns_verbatim_raw_and_cleaned_text(stt_client: TestClient) -> None:
    res = _upload(stt_client, wav_bytes(3), duration_ms="3000")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["raw_transcript"].startswith("  Percebi que penso tanto   antes de agir\n\n\n")
    assert body["cleaned_text"] == EXPECTED_CLEAN
    assert body["provider"] == "fake" and body["model"] == "fake-pt-BR"
    assert body["duration_ms"] == 3000
    assert res.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("mime", ["audio/webm", "audio/mp4", "audio/x-m4a", "audio/mpga"])
def test_both_phone_containers_are_accepted(stt_client: TestClient, mime: str) -> None:
    assert _upload(stt_client, wav_bytes(1), mime).status_code == 200


def test_non_audio_content_type_is_415(stt_client: TestClient) -> None:
    res = _upload(stt_client, b"hello", "text/plain")
    assert res.status_code == 415
    assert res.json() == {"detail": "transcription_unsupported"}


def test_empty_file_is_422(stt_client: TestClient) -> None:
    assert _upload(stt_client, b"").status_code == 422


def test_other_language_is_422(stt_client: TestClient) -> None:
    assert _upload(stt_client, wav_bytes(1), language="en").status_code == 422


def test_oversized_upload_is_413_without_reading_it_all(
    stt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    assert settings.max_audio_bytes == 20 * 1024 * 1024
    # 21 MB of zeros: the streamed reader stops with 413 before buffering everything.
    res = _upload(stt_client, b"\0" * (21 * 1024 * 1024))
    assert res.status_code == 413
    assert res.json() == {"detail": "audio too large"}


def test_default_path_writes_no_audio_file(stt_client: TestClient, audio_dir: Path) -> None:
    assert _upload(stt_client, wav_bytes(1)).status_code == 200
    assert not audio_dir.exists() or not any(audio_dir.iterdir())


def test_without_a_session_is_401(settings) -> None:  # type: ignore[no-untyped-def]
    from tests.conftest import _setup_owner  # noqa: F401

    with TestClient(create_app(settings)) as c:
        res = _upload(c, wav_bytes(1))
        assert res.status_code == 401


def test_config_endpoint_shape_and_401(stt_client: TestClient, settings) -> None:  # type: ignore[no-untyped-def]
    res = stt_client.get("/api/transcriptions/config")
    assert res.status_code == 200
    assert res.json() == {
        "provider": "fake",
        "model": "fake-pt-BR",
        "max_bytes": 20 * 1024 * 1024,
        "max_seconds": 600,
        "keep_audio_default": False,
    }
    with TestClient(create_app(settings)) as c:
        assert c.get("/api/transcriptions/config").status_code == 401


# --- fallback and error mapping (plan 02-01 Task 3) --------------------------------


class _RejectingProvider:
    """Rejects every container except audio/flac (stands in for a provider refusing fMP4)."""

    name = "double"
    model = "double-model"
    calls: list[tuple[str, str]] = []

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        type(self).calls.append((mime, filename))
        if mime != "audio/flac":
            raise ProviderRejected("container rejected", status_code=400)
        return TranscriptionResult(text="convertido com sucesso.", model=self.model)


class _Failing:
    name = "double"
    model = "m"

    def __init__(self, exc: Exception) -> None:
        self.exc = exc

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        raise self.exc


def test_rejected_container_is_converted_once_and_retried(
    stt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _RejectingProvider.calls = []
    monkeypatch.setattr(service, "get_provider", lambda s: _RejectingProvider())
    monkeypatch.setattr("app.stt.convert.ffmpeg_available", lambda bin: True)
    monkeypatch.setattr("app.stt.convert.to_flac", lambda data, **kw: b"fLaC" + data[:4])
    res = _upload(stt_client, wav_bytes(1), "audio/mp4")
    assert res.status_code == 200, res.text
    assert res.json()["raw_transcript"] == "convertido com sucesso."
    assert _RejectingProvider.calls == [("audio/mp4", "audio"), ("audio/flac", "audio.flac")]


def test_rejected_container_without_ffmpeg_is_502(
    stt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "get_provider", lambda s: _Failing(ProviderRejected("r", 400)))
    res = _upload(stt_client, wav_bytes(1), "audio/mp4")
    assert res.status_code == 502
    assert res.json() == {"detail": "transcription_rejected"}


def test_timeout_maps_to_504(stt_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "get_provider", lambda s: _Failing(ProviderTimeout("t", 504)))
    res = _upload(stt_client, wav_bytes(1))
    assert res.status_code == 504
    assert res.json() == {"detail": "transcription_timeout"}


def test_generic_provider_error_maps_to_502_without_the_body(
    stt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        service, "get_provider", lambda s: _Failing(ProviderError("secret body", 500))
    )
    res = _upload(stt_client, wav_bytes(1))
    assert res.status_code == 502
    assert res.json() == {"detail": "transcription_failed"}
    assert "secret" not in res.text


def test_too_long_audio_is_422_when_ffprobe_can_measure(
    stt_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.stt.convert.ffprobe_available", lambda bin: True)
    monkeypatch.setattr("app.stt.convert.duration_seconds", lambda data, bin="ffprobe": 601.0)
    res = _upload(stt_client, wav_bytes(1))
    assert res.status_code == 422
    assert res.json() == {"detail": "audio too long"}


def test_empty_transcript_is_422(stt_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    class _Blank:
        name = "double"
        model = "m"

        def transcribe(
            self, audio: bytes, *, mime: str, filename: str, language: str
        ) -> TranscriptionResult:
            return TranscriptionResult(text="   \n\n  ", model="m")

    monkeypatch.setattr(service, "get_provider", lambda s: _Blank())
    res = _upload(stt_client, wav_bytes(1))
    assert res.status_code == 422
    assert res.json() == {"detail": "empty transcript"}


@pytest.mark.parametrize(
    "mime", ["audio/webm;codecs=opus", "audio/mp4; codecs=mp4a.40.2", "AUDIO/WEBM"]
)
def test_container_parameters_are_stripped_before_the_allow_list(
    stt_client: TestClient, mime: str
) -> None:
    assert _upload(stt_client, wav_bytes(1), mime).status_code == 200
