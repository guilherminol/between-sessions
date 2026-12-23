"""Note persistence: thin query layer over the ORM (single-owner data)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Note, User


def get_by_client_id(db: Session, user: User, client_id: UUID) -> Note | None:
    stmt = select(Note).where(Note.user_id == user.id, Note.client_id == client_id)
    return db.scalars(stmt).first()


def get_by_id(db: Session, user: User, note_id: int) -> Note | None:
    stmt = select(Note).where(Note.user_id == user.id, Note.id == note_id)
    return db.scalars(stmt).first()


def add(db: Session, note: Note) -> Note:
    db.add(note)
    db.flush()
    db.refresh(note)
    return note


def list_for_user(db: Session, user: User, status: str | None = None) -> list[Note]:
    """Notes ordered by the client's instant (``julianday`` understands offsets), newest first."""
    stmt = select(Note).where(Note.user_id == user.id)
    if status is not None:
        stmt = stmt.where(Note.status == status)
    stmt = stmt.order_by(func.julianday(Note.occurred_at).desc(), Note.id.desc())
    return list(db.scalars(stmt).all())


def count_for_user(db: Session, user: User, status: str | None = None) -> int:
    stmt = select(func.count()).select_from(Note).where(Note.user_id == user.id)
    if status is not None:
        stmt = stmt.where(Note.status == status)
    value = db.scalar(stmt)
    return int(value or 0)
