"""Note business rules: title derivation, idempotent creation, ordering, editing, kept audio."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, or_
from sqlalchemy.orm import Session

from app.audio.store import AudioStore
from app.config import Settings
from app.models import AudioFile, Note, User, note_connections
from app.notes import repository
from app.schemas import NoteCreate, NoteRead, NoteUpdate, TagRead, _first_line_title
from app.tags.service import SUGGESTED_KINDS, display_tag_name, resolve_tags

# The client's date is kept exactly, but only within a sanity window: offline notes may carry an
# old or slightly future timestamp, never before 2000 nor more than a year ahead.
EARLIEST_OCCURRED_AT = datetime(2000, 1, 1, tzinfo=UTC)


def validate_occurred_at(value: datetime) -> None:
    aware = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    if aware < EARLIEST_OCCURRED_AT or aware > datetime.now(UTC) + timedelta(days=365):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "occurred_at out of range")


def to_read(note: Note) -> NoteRead:
    return NoteRead(
        id=note.id,
        client_id=note.client_id,
        title=note.title,
        body=note.body,
        occurred_at=note.occurred_at,  # type: ignore[arg-type]
        status=note.status,  # type: ignore[arg-type]
        source=note.source,  # type: ignore[arg-type]
        raw_transcript=note.raw_transcript,
        tags=[
            TagRead(id=tag.id, name=display_tag_name(tag.name), kind=tag.kind)  # type: ignore[arg-type]
            for tag in note.tags
        ],
        has_audio=note.audio is not None,
        created_at=note.created_at,
        appointment_id=note.appointment_id,
        ai_questions=parse_ai_questions(note.ai_questions),
        ai_questions_at=as_utc(note.ai_questions_at),
        original_body=note.original_body,
    )


def parse_ai_questions(raw: str | None) -> list[str] | None:
    """``notes.ai_questions`` is a JSON list written by the AI module; anything else is None."""
    if not raw:
        return None
    try:
        value: object = json.loads(raw)
    except ValueError:
        return None
    return value if isinstance(value, list) else None


def as_utc(value: datetime | None) -> datetime | None:
    """Naive timestamps are stored in UTC (``_utcnow``); expose them as UTC instants."""
    return None if value is None else value.replace(tzinfo=UTC)


def create_note(db: Session, user: User, payload: NoteCreate) -> tuple[NoteRead, bool]:
    """Create a note; a repeated ``client_id`` returns the existing note (idempotent).

    Returns ``(note, created)`` — ``created`` is False when the client_id was already synced.
    """
    existing = repository.get_by_client_id(db, user, payload.client_id)
    if existing is not None:
        return to_read(existing), False

    validate_occurred_at(payload.occurred_at)

    note = Note(
        user_id=user.id,
        client_id=payload.client_id,
        title=_first_line_title(payload.body),
        body=payload.body,
        occurred_at=payload.occurred_at.isoformat(),  # client date preserved (D-05)
        status=payload.status,
        source=payload.source,
        raw_transcript=payload.raw_transcript,
    )
    repository.add(db, note)
    if payload.tags:
        note.tags = resolve_tags(db, user, payload.tags, SUGGESTED_KINDS)
        db.flush()
        db.refresh(note, attribute_names=["tags"])  # canonical order (lower(name), id)
    return to_read(note), True


def list_notes(
    db: Session,
    user: User,
    status: str | None = None,
    tag: str | None = None,
    q: str | None = None,
) -> list[NoteRead]:
    """The single reader behind ``GET /api/notes``; every Phase 3 filter is optional."""
    return [to_read(n) for n in repository.list_for_user(db, user, status, tag, q)]


def search_notes(
    db: Session, user: User, q: str | None, tag: str | None = None, status: str | None = None
) -> list[NoteRead]:
    """``GET /api/notes?q=&tag=&status=``: FTS5-ranked text search narrowed by tag and status."""
    return list_notes(db, user, status, tag, q)


def update_note(db: Session, user: User, note_id: int, payload: NoteUpdate) -> NoteRead:
    """Edit title, clean text, tags and status in any combination (D-04).

    ``raw_transcript`` never changes: the schema refuses the key (422) and nothing here writes it.
    An omitted key keeps its value; ``tags`` is replaced as a whole (``[]`` clears it).
    ``preserve_original`` (an AI accept on the sheet) snapshots the previous body of a typed
    note in ``original_body`` before the new one lands — once: the snapshot is immutable, and a
    voice note keeps none because ``raw_transcript`` already is its original.
    """
    note = repository.get_by_id(db, user, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    fields = payload.model_fields_set
    if "title" in fields and payload.title is not None:
        note.title = payload.title
    if "body" in fields and payload.body is not None:
        if (
            payload.preserve_original
            and note.source == "text"
            and note.original_body is None
            and note.body != payload.body
        ):
            note.original_body = note.body
        note.body = payload.body
    if "status" in fields and payload.status is not None:
        note.status = payload.status
    if "tags" in fields and payload.tags is not None:
        note.tags = resolve_tags(db, user, payload.tags, SUGGESTED_KINDS)
    note.updated_at = datetime.now(UTC).replace(tzinfo=None)  # a tag-only edit bumps it too
    db.flush()
    db.refresh(note, attribute_names=["tags"])  # canonical order (lower(name), id)
    return to_read(note)


def count_notes(db: Session, user: User, status: str | None = None) -> int:
    return repository.count_for_user(db, user, status)


def get_note(db: Session, user: User, note_id: int) -> NoteRead | None:
    note = repository.get_by_id(db, user, note_id)
    return to_read(note) if note is not None else None


def note_exists(db: Session, user: User, client_id: UUID) -> bool:
    return repository.get_by_client_id(db, user, client_id) is not None


def get_audio_store(settings: Settings) -> AudioStore:
    return AudioStore(settings)


def attach_audio(
    db: Session,
    settings: Settings,
    user: User,
    note_id: int,
    data: bytes,
    mime: str,
    duration_ms: int,
) -> NoteRead:
    """Opt-in "Guardar áudio" (D-02): encrypt and store the file next to the note."""
    note = repository.get_by_id(db, user, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    AudioStore(settings).save(db, user, note, data, mime, duration_ms)
    db.refresh(note, attribute_names=["audio"])
    return to_read(note)


def delete_note(db: Session, settings: Settings, user: User, note_id: int) -> bool:
    """Delete a note with its encrypted audio, tag links and connections; False when absent."""
    note = repository.get_by_id(db, user, note_id)
    if note is None:
        return False
    if note.audio is not None:
        AudioStore(settings).delete(db, note.audio)  # file first, then the row
    note.tags = []  # explicit link removal (the migration also declares ON DELETE CASCADE)
    nc = note_connections.c
    db.execute(
        delete(note_connections).where(or_(nc.note_a_id == note.id, nc.note_b_id == note.id))
    )
    db.flush()
    db.delete(note)
    db.flush()
    return True


# --- Phase 3: kept-audio playback and audio-only deletion (D-05) ----------------------


def read_audio_bytes(
    db: Session, settings: Settings, user: User, note_id: int
) -> tuple[AudioFile, bytes]:
    """Decrypt the kept audio in memory (404 when the note has none or is not the owner's)."""
    return AudioStore(settings).read(db, user, note_id)


def delete_audio_only(db: Session, settings: Settings, user: User, note_id: int) -> None:
    """`Apagar só o áudio`: remove the encrypted file and its row; the note text stays."""
    note = repository.get_by_id(db, user, note_id)
    if note is None or note.audio is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    AudioStore(settings).delete(db, note.audio)
    db.refresh(note, attribute_names=["audio"])


RANGE_HEADER = re.compile(r"^bytes=([0-9]*)-([0-9]*)$")


def parse_range(header: str | None, total: int) -> tuple[int, int] | None:
    """One ``bytes=start-end`` range → inclusive ``(start, end)``; anything else → None.

    Multiple ranges, other units, malformed or unsatisfiable headers return None so the route
    answers the full 200 body (RFC 9110 §14.2 lets a server ignore ``Range``). ``bytes=-N``
    means the last N bytes; ``bytes=N-`` runs to the end.
    """
    if total <= 0 or header is None:
        return None
    match = RANGE_HEADER.match(header)
    if match is None:
        return None
    start_text, end_text = match.group(1), match.group(2)
    if start_text == "":
        suffix = int(end_text) if end_text else 0
        return (max(total - suffix, 0), total - 1) if suffix > 0 else None
    start = int(start_text)
    if start >= total:
        return None
    end = min(int(end_text), total - 1) if end_text else total - 1
    return (start, end) if start <= end else None
