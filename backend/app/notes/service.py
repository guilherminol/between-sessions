"""Note business rules: title derivation, idempotent creation, ordering."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.orm import Session

from app.models import Note, User
from app.notes import repository
from app.schemas import NoteCreate, NoteRead, _first_line_title


def to_read(note: Note) -> NoteRead:
    return NoteRead(
        id=note.id,
        client_id=note.client_id,
        title=note.title,
        body=note.body,
        occurred_at=note.occurred_at,  # type: ignore[arg-type]
        status=note.status,  # type: ignore[arg-type]
        created_at=note.created_at,
    )


def create_note(db: Session, user: User, payload: NoteCreate) -> tuple[NoteRead, bool]:
    """Create a note; a repeated ``client_id`` returns the existing note (idempotent).

    Returns ``(note, created)`` — ``created`` is False when the client_id was already synced.
    """
    existing = repository.get_by_client_id(db, user, payload.client_id)
    if existing is not None:
        return to_read(existing), False

    note = Note(
        user_id=user.id,
        client_id=payload.client_id,
        title=_first_line_title(payload.body),
        body=payload.body,
        occurred_at=payload.occurred_at.isoformat(),
        status=payload.status,
    )
    repository.add(db, note)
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
