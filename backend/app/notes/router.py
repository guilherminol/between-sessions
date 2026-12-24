"""Notes API. Every route depends on ``current_user`` (ACC-01 prerequisite)."""

from __future__ import annotations

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.config import Settings, get_settings
from app.db import get_db
from app.models import User
from app.notes import service
from app.schemas import (
    ALLOWED_AUDIO_MIMES,
    AUDIO_MAX_DURATION_MS,
    MAX_SEARCH_CHARS,
    MAX_TAG_CHARS,
    NOTE_STATUSES,
    AudioAttachResponse,
    NoteCountResponse,
    NoteCreate,
    NoteRead,
    NoteUpdate,
)
from app.stt.base import normalize_mime, read_up_to

router = APIRouter(prefix="/api/notes", dependencies=[Depends(current_user)], tags=["notes"])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=NoteRead)
def create_note(
    payload: NoteCreate,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> NoteRead:
    note, created = service.create_note(db, user, payload)
    if not created:
        # Repeated client_id: the note already exists, answer 200 with it (idempotent sync).
        response.status_code = status.HTTP_200_OK
    return note


@router.get("", response_model=None)
def list_notes(
    q: str | None = Query(None, max_length=MAX_SEARCH_CHARS),
    tag: str | None = Query(None, max_length=MAX_TAG_CHARS),
    status_filter: str | None = Query(None, alias="status", max_length=32),
    count_only: int = Query(0, ge=0, le=1),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[NoteRead] | NoteCountResponse:
    """Notes newest first. `q` (FTS5), `tag` and `status` narrow the list; without them the
    Phase 2 list is unchanged. `?status=para_levar&count_only=1` answers `{count}` (Sessões tab)."""
    status_filter = status_filter or None
    if status_filter is not None and status_filter not in NOTE_STATUSES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown status")
    if count_only:
        return NoteCountResponse(count=service.count_notes(db, user, status_filter))
    return service.search_notes(
        db,
        user,
        q.strip() or None if q else None,
        tag.strip() or None if tag else None,
        status_filter,
    )


@router.patch("/{note_id}", response_model=NoteRead)
def update_note(
    note_id: int,
    payload: NoteUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> NoteRead:
    """Edit title, clean text, tags and status; the raw transcript is immutable (422)."""
    return service.update_note(db, user, note_id, payload)


@router.get("/{note_id}", response_model=NoteRead)
def get_note(
    note_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> NoteRead:
    note = service.get_note(db, user, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    return note


@router.post(
    "/{note_id}/audio", response_model=AudioAttachResponse, status_code=status.HTTP_201_CREATED
)
def attach_audio(
    note_id: int,
    file: UploadFile = File(...),
    mime: str = Form(...),
    duration_ms: int = Form(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AudioAttachResponse:
    """Opt-in kept audio (D-02): encrypted with AES-256-GCM, deleted together with the note."""
    mime = normalize_mime(mime)
    if mime not in ALLOWED_AUDIO_MIMES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "transcription_unsupported")
    if duration_ms < 0 or duration_ms > AUDIO_MAX_DURATION_MS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "duration out of range")
    data = read_up_to(file, settings.max_audio_bytes)  # 413 beyond the cap
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "audio empty")
    service.attach_audio(db, settings, user, note_id, data, mime, duration_ms)
    return AudioAttachResponse(has_audio=True)


@router.get("/{note_id}/audio")
def get_audio(
    note_id: int,
    request: Request,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Kept-audio playback (D-05): decrypted in memory per request, streamed, never cached.

    One valid ``bytes=start-end`` range answers 206 with ``Content-Range``; an unsatisfiable,
    multiple or malformed header answers the full 200 body (the server may ignore ``Range``).
    """
    audio, data = service.read_audio_bytes(db, settings, user, note_id)
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Disposition": "inline",
    }
    total = len(data)
    byte_range = service.parse_range(request.headers.get("Range"), total)
    if byte_range is None:
        return StreamingResponse(
            iter([data]), media_type=audio.mime, headers={**headers, "Content-Length": str(total)}
        )
    start, end = byte_range
    chunk = data[start : end + 1]
    return StreamingResponse(
        iter([chunk]),
        status_code=status.HTTP_206_PARTIAL_CONTENT,
        media_type=audio.mime,
        headers={
            **headers,
            "Content-Range": f"bytes {start}-{end}/{total}",
            "Content-Length": str(len(chunk)),
        },
    )


@router.delete("/{note_id}/audio", status_code=status.HTTP_204_NO_CONTENT)
def delete_audio(
    note_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """`Apagar só o áudio` (D-05): the encrypted file and its row go; the note text stays."""
    service.delete_audio_only(db, settings, user, note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(
    note_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Remove a note; its encrypted audio file goes first. A second call answers 404."""
    if not service.delete_note(db, settings, user, note_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
