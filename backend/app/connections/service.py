"""Manual bidirectional connections (AGD-04): one canonical row per pair, reads in both directions.

Storage: ``note_connections(note_a_id, note_b_id)`` with ``a < b`` (``canonical_pair``), so a
pair exists once and the CHECK constraint guards the order. Reads union both directions through
explicit SQL (no ORM relationship; RESEARCH R-3). Candidates (D-08) are ranked 100% locally by
shared tags, then FTS5 ``rank`` when a query is given, then date — nothing leaves the server.
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import (
    Select,
    and_,
    delete,
    func,
    insert,
    literal,
    literal_column,
    or_,
    select,
    text,
    union,
)
from sqlalchemy.orm import Session

from app.models import Note, User, note_connections, note_tags
from app.notes.repository import fts_query, newest_first, notes_fts
from app.schemas import CandidateRead, ConnectionRead

DEFAULT_CANDIDATE_LIMIT = 6
MAX_CANDIDATE_LIMIT = 20
SNIPPET_TOKENS = 8
SNIPPET_MAX_CHARS = 120
# Plain-text excerpt of the first match: no markers, the ellipsis in the middle, 8 tokens around it.
_SNIPPET_SQL = f"snippet(notes_fts, -1, '', '', '…', {SNIPPET_TOKENS})"


def canonical_pair(a: int, b: int) -> tuple[int, int]:
    """The storage order of a pair: always ``(smaller, larger)``."""
    return (a, b) if a < b else (b, a)


def _owned_note(db: Session, user: User, note_id: int) -> Note:
    note = db.scalars(select(Note).where(Note.id == note_id, Note.user_id == user.id)).first()
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    return note


def _to_connection(note: Note) -> ConnectionRead:
    return ConnectionRead(
        id=note.id,
        title=note.title,
        occurred_at=note.occurred_at,  # type: ignore[arg-type]
        status=note.status,  # type: ignore[arg-type]
        source=note.source,  # type: ignore[arg-type]
    )


def _pair(db: Session, a: int, b: int) -> int | None:
    """``note_a_id`` of the stored pair, or None when the two notes are not linked."""
    return db.scalars(
        select(note_connections.c.note_a_id).where(
            note_connections.c.note_a_id == a, note_connections.c.note_b_id == b
        )
    ).first()


def link(db: Session, user: User, note_id: int, other_id: int) -> tuple[list[ConnectionRead], bool]:
    """Link two of the user's notes; ``created`` is False when the pair was already linked."""
    if note_id == other_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "cannot connect a note to itself")
    note = _owned_note(db, user, note_id)
    _owned_note(db, user, other_id)
    a, b = canonical_pair(note.id, other_id)
    created = _pair(db, a, b) is None
    if created:
        db.execute(insert(note_connections).values(note_a_id=a, note_b_id=b))
        db.flush()
    return list_connections(db, user, note.id), created


def unlink(db: Session, user: User, note_id: int, other_id: int) -> bool:
    """Remove the pair from either side; False when the two notes were not linked."""
    note = _owned_note(db, user, note_id)
    a, b = canonical_pair(note.id, other_id)
    if _pair(db, a, b) is None:
        return False
    db.execute(
        delete(note_connections).where(
            note_connections.c.note_a_id == a, note_connections.c.note_b_id == b
        )
    )
    db.flush()
    return True


def list_connections(db: Session, user: User, note_id: int) -> list[ConnectionRead]:
    """The notes linked to ``note_id`` in both directions, newest first."""
    note = _owned_note(db, user, note_id)
    nc = note_connections.c
    stmt: Select[Note] = (
        select(Note)
        .join(
            note_connections,
            or_(
                and_(nc.note_a_id == note.id, nc.note_b_id == Note.id),
                and_(nc.note_b_id == note.id, nc.note_a_id == Note.id),
            ),
        )
        .where(Note.user_id == user.id)
        .order_by(*newest_first())
    )
    return [_to_connection(n) for n in db.scalars(stmt).all()]


def candidates(
    db: Session,
    user: User,
    note_id: int,
    q: str | None = None,
    limit: int = DEFAULT_CANDIDATE_LIMIT,
) -> list[CandidateRead]:
    """The owner's other notes ranked by shared tags, then FTS5 ``rank`` (when ``q``), then date.

    Self and already-linked notes never appear. ``snippet`` is a plain-text excerpt of the
    match when the note matched ``q``, else None.
    """
    note = _owned_note(db, user, note_id)
    nc = note_connections.c
    linked = union(
        select(nc.note_b_id.label("nid")).where(nc.note_a_id == note.id),
        select(nc.note_a_id).where(nc.note_b_id == note.id),
    )
    my_tags = select(note_tags.c.tag_id).where(note_tags.c.note_id == note.id)
    shared = (
        select(note_tags.c.note_id, func.count().label("shared"))
        .where(note_tags.c.tag_id.in_(my_tags))
        .group_by(note_tags.c.note_id)
        .cte("shared")
    )
    shared_count = func.coalesce(shared.c.shared, 0).label("shared_tags")
    base = (
        select(Note.id, Note.title, Note.occurred_at, Note.source, shared_count)
        .outerjoin(shared, shared.c.note_id == Note.id)
        .where(Note.user_id == user.id, Note.id != note.id, Note.id.not_in(linked))
    )
    if q:
        # The FTS5 match lives in a CTE so non-matching notes keep their place (rank NULL → last).
        match = (
            select(
                notes_fts.c.rowid.label("nid"),
                notes_fts.c.rank.label("rank"),
                literal_column(_SNIPPET_SQL).label("snippet"),
            )
            .where(text("notes_fts MATCH :q").bindparams(q=fts_query(q)))
            .cte("match")
        )
        stmt = (
            base.add_columns(match.c.rank, match.c.snippet)
            .outerjoin(match, match.c.nid == Note.id)
            .order_by(shared_count.desc(), match.c.rank.asc().nulls_last(), *newest_first())
        )
    else:
        stmt = base.add_columns(
            literal(None).label("rank"), literal(None).label("snippet")
        ).order_by(shared_count.desc(), *newest_first())
    return [
        CandidateRead(
            id=row.id,
            title=row.title,
            occurred_at=row.occurred_at,
            source=row.source,
            shared_tags=int(row.shared_tags),
            snippet=None if row.snippet is None else str(row.snippet)[:SNIPPET_MAX_CHARS],
        )
        for row in db.execute(stmt.limit(limit)).all()
    ]
