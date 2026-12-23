"""Transcription service: provider call, error mapping and the one-shot container fallback (STT-02).

The default path never writes audio to disk (D-02): bytes go from the upload to the
provider and are dropped. Errors map to generic codes; provider bodies are never
surfaced or logged (T-02-02).
"""

from __future__ import annotations

import logging

from fastapi import HTTPException, status

from app.config import Settings
from app.schemas import TranscriptionConfig
from app.stt import get_provider
from app.stt.base import ProviderError, ProviderRejected, ProviderTimeout, TranscriptionResult

logger = logging.getLogger("between_sessions.stt")


def transcription_config(settings: Settings) -> TranscriptionConfig:
    provider = get_provider(settings)
    return TranscriptionConfig(
        provider=provider.name,
        model=provider.model,
        max_bytes=settings.max_audio_bytes,
        max_seconds=settings.max_audio_seconds,
        keep_audio_default=False,
    )


def _check_duration(settings: Settings, data: bytes) -> None:
    """Refuse audio longer than the limit when ffprobe can measure it (size-only otherwise)."""
    from app.stt.convert import duration_seconds, ffprobe_available

    if not ffprobe_available(settings.ffprobe_bin):
        return
    seconds = duration_seconds(data, settings.ffprobe_bin)
    if seconds is not None and seconds > settings.max_audio_seconds:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "audio too long")


def transcribe_upload(
    settings: Settings, data: bytes, *, mime: str, filename: str
) -> TranscriptionResult:
    """Transcribe ``data`` once; on a container rejection convert to FLAC and retry once."""
    _check_duration(settings, data)
    provider = get_provider(settings)
    language = settings.stt_language
    try:
        return provider.transcribe(data, mime=mime, filename=filename, language=language)
    except ProviderRejected as exc:
        from app.stt.convert import ffmpeg_available, to_flac

        if not ffmpeg_available(settings.ffmpeg_bin):
            logger.warning(
                "provider rejected the container and ffmpeg is unavailable (%s)", exc.status_code
            )
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "transcription_rejected") from exc
        try:
            flac = to_flac(data, tmp_dir="/tmp", ffmpeg_bin=settings.ffmpeg_bin)
        except Exception as exc2:  # ConversionError or timeout: nothing to retry with
            logger.warning("ffmpeg conversion failed (%s)", type(exc2).__name__)
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "transcription_rejected") from exc2
        try:
            return provider.transcribe(
                flac, mime="audio/flac", filename="audio.flac", language=language
            )
        except ProviderTimeout as exc3:
            raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, "transcription_timeout") from exc3
        except ProviderError as exc3:
            logger.warning("provider rejected the converted audio too (%s)", exc3.status_code)
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "transcription_rejected") from exc3
    except ProviderTimeout as exc:
        raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, "transcription_timeout") from exc
    except ProviderError as exc:
        logger.warning("provider error (%s)", exc.status_code)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "transcription_failed") from exc
