"""Transcription API (STT-01, STT-02): config for the badge, multipart upload for dictation.

Every route depends on ``current_user``. The upload is streamed with a 20 MB cap
(413), a MIME allow-list (415), and the audio is dropped as soon as the provider
answered — nothing is written to disk in this router (D-02). Routes are plain
``def`` so FastAPI runs the blocking provider call in the threadpool.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.auth.dependencies import current_user
from app.config import Settings, get_settings
from app.models import User
from app.schemas import TranscriptionConfig, TranscriptionResponse
from app.stt import get_provider, service
from app.stt.base import ALLOWED_MIMES, normalize_mime, read_up_to
from app.stt.cleanup import light_clean

router = APIRouter(
    prefix="/api/transcriptions", dependencies=[Depends(current_user)], tags=["transcriptions"]
)


@router.get("/config", response_model=TranscriptionConfig)
def get_config(
    user: User = Depends(current_user), settings: Settings = Depends(get_settings)
) -> TranscriptionConfig:
    return service.transcription_config(settings)


@router.post("", response_model=TranscriptionResponse)
def transcribe(
    file: UploadFile = File(...),
    language: str = Form("pt"),
    duration_ms: int | None = Form(None),
    user: User = Depends(current_user),
    settings: Settings = Depends(get_settings),
) -> TranscriptionResponse:
    if language != settings.stt_language:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unsupported language")
    mime = normalize_mime(file.content_type or "application/octet-stream")
    if mime not in ALLOWED_MIMES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "transcription_unsupported")
    data = read_up_to(file, settings.max_audio_bytes)  # 413 beyond the cap
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "audio empty")

    result = service.transcribe_upload(settings, data, mime=mime, filename="audio")
    cleaned = light_clean(result.text)
    if not cleaned:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "empty transcript")
    return TranscriptionResponse(
        raw_transcript=result.text,
        cleaned_text=cleaned,
        provider=get_provider(settings).name,
        model=result.model,
        duration_ms=duration_ms if duration_ms is not None else result.duration_ms,
    )
