"""Note persistence: thin query layer over the ORM (single-owner data).

Search (D-07) goes through ``notes_fts`` — the FTS5 table of migration 0001, diacritic-insensitive,
``rowid = notes.id`` — with every user token escaped into a prefix phrase; if the engine still
rejects the expression, a ``LIKE`` fallback keeps the endpoint answering (never 500).
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import (
    Column,
    Float,
    Integer,
    MetaData,
    Table,
    and_,
    func,
    or_,
    select,
    text,
)
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.models import Note, Tag, User
from app.tags.service import normalize_tag

# The FTS5 virtual table, declared for typing only: it lives outside Base.metadata so Alembic
# never tries to create it, and its ``rank`` (bm25, lower is better) orders the search results.
notes_fts = Table(
    "notes_fts",
    MetaData(),
    Column("rowid", Integer, primary_key=True),
    Column("rank", Float),
)


def fts_query(q: str) -> str:
    """Escape free text into FTS5 phrases: every whitespace token becomes ``"token"*``.

    Quotes are doubled, so a stray ``"`` or an ``AND``/``NEAR``/``-`` is just a token to match,
    never an operator.
    """
    return " ".join(f'"{token.replace(chr(34), chr(34) * 2)}"*' for token in q.split())


def _like_patterns(q: str) -> list[str]:
    """One escaped ``%token%`` pattern per token (``\\``, ``%`` and ``_`` stay literal)."""
    patterns = []
    for token in q.split():
        escaped = token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        patterns.append(f"%{escaped}%")
    return patterns


def newest_first() -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    """The client's instant (``julianday`` understands offsets), newest first; later id first."""
    return (func.julianday(Note.occurred_at).desc(), Note.id.desc())  # type: ignore[return-value]


def apply_filters(user: User, tag: str | None, status: str | None) -> list[ColumnElement[bool]]:
    """The tag and status conditions shared by the plain list, the FTS5 path and the fallback."""
    conditions: list[ColumnElement[bool]] = []
    if tag:
        conditions.append(
            Note.tags.any(and_(Tag.normalized == normalize_tag(tag), Tag.user_id == user.id))
        )
    if status:
        conditions.append(Note.status == status)
    return conditions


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


def list_for_user(
    db: Session,
    user: User,
    status: str | None = None,
    tag: str | None = None,
    q: str | None = None,
) -> list[Note]:
    """The user's notes, newest first; ``tag``, ``status`` and the FTS5 ``q`` narrow the list."""
    conditions = apply_filters(user, tag, status)
    if not q:
        stmt = select(Note).where(Note.user_id == user.id, *conditions).order_by(*newest_first())
        return list(db.scalars(stmt).all())
    return _search(db, user, conditions, q)


def _search(db: Session, user: User, conditions: list[ColumnElement[bool]], q: str) -> list[Note]:
    """FTS5 ``MATCH`` ranked by ``rank``; on an engine rejection, ``LIKE`` on title/body."""
    match = text("notes_fts MATCH :q").bindparams(q=fts_query(q))
    stmt = (
        select(Note, notes_fts.c.rank)
        .join(notes_fts, notes_fts.c.rowid == Note.id)
        .where(Note.user_id == user.id, *conditions, match)
        .order_by(notes_fts.c.rank, Note.id.desc())
    )
    try:
        return [row.Note for row in db.execute(stmt).all()]
    except OperationalError:
        # fts5: syntax error — the escaped tokens should prevent it; search still answers.
        tokens = [
            or_(
                Note.title.ilike(pattern, escape="\\"),
                Note.body.ilike(pattern, escape="\\"),
            )
            for pattern in _like_patterns(q)
        ]
        fallback = (
            select(Note)
            .where(Note.user_id == user.id, *conditions, and_(*tokens))
            .order_by(*newest_first())
        )
        return list(db.scalars(fallback).all())


def count_for_user(db: Session, user: User, status: str | None = None) -> int:
    stmt = select(func.count()).select_from(Note).where(Note.user_id == user.id)
    if status is not None:
        stmt = stmt.where(Note.status == status)
    value = db.scalar(stmt)
    return int(value or 0)
