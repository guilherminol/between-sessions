"""Note business rules: title derivation, idempotent creation, ordering."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import Note, User
from app.notes import repository
from app.schemas import NoteCreate, NoteRead, TagRead, _first_line_title
from app.tags.service import SUGGESTED_KINDS, resolve_tags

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
        tags=[TagRead(id=tag.id, name=tag.name, kind=tag.kind) for tag in note.tags],  # type: ignore[arg-type]
        has_audio=note.audio is not None,
        created_at=note.created_at,
    )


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


def list_notes(db: Session, user: User, status: str | None = None) -> list[NoteRead]:
    return [to_read(n) for n in repository.list_for_user(db, user, status)]


def count_notes(db: Session, user: User, status: str | None = None) -> int:
    return repository.count_for_user(db, user, status)


def get_note(db: Session, user: User, note_id: int) -> NoteRead | None:
    note = repository.get_by_id(db, user, note_id)
    return to_read(note) if note is not None else None


def note_exists(db: Session, user: User, client_id: UUID) -> bool:
    return repository.get_by_client_id(db, user, client_id) is not None
