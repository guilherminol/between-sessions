"""The share document: what the therapist reads, built deterministically from the note ids.

The preview (``POST /api/shares/preview``) and the link (``POST /api/shares``) both call
``build_document``: the selected notes in the order the client sent them — read on the server,
never trusted from the body — plus, when asked, the commitments of the last session, the
optional alias and the optional opening note (D-01, D-02). Nothing else enters: no raw
transcript, no original body, no audio, no AI question and no internal id. A link stores the
document as a frozen snapshot (D-04), so this module only reads and never writes a note.
"""

from __future__ import annotations

from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.appointments.service import _latest  # the last closed session (its commitments)
from app.models import Note, User
from app.tags.service import display_tag_name

#: Caps of one share (05-RESEARCH.md § 6): at most 40 notes, a 40-char alias, a 600-char opening.
MAX_SHARE_NOTES = 40
MAX_LABEL_CHARS = 40
MAX_INTRO_CHARS = 600

#: The PT-BR copy of the document (the therapist-facing text lives in the backend, D-10).
DOCUMENT_TITLE = "Resumo para a sessão"
SUBTITLE_PREFIX = "Resumo pré-sessão · "
ANONYMOUS = "Anônimo"
COMMITMENTS_HEADING = "Combinados da semana:"

#: The twelve PT-BR month abbreviations, lowercase with the trailing period ("26 de dez.").
MONTHS: tuple[str, ...] = (
    "jan.",
    "fev.",
    "mar.",
    "abr.",
    "mai.",
    "jun.",
    "jul.",
    "ago.",
    "set.",
    "out.",
    "nov.",
    "dez.",
)


class SharePayload(BaseModel):
    """``POST /api/shares/preview`` body: the note ids in the client's order, the optional
    commitments block, the optional alias and the optional opening note (D-01, D-02).

    Unknown keys are refused: the document comes from the server's notes, never from the body.
    """

    model_config = ConfigDict(extra="forbid")

    note_ids: list[int] = Field(min_length=1)  # > MAX_SHARE_NOTES answers 422 too_many_notes
    include_commitments: bool = False
    label: str = Field(default="", max_length=MAX_LABEL_CHARS)
    intro: str = Field(default="", max_length=MAX_INTRO_CHARS)


class ShareNote(BaseModel):
    """One selected note as the therapist reads it: no id, no status, no source, no audio."""

    model_config = ConfigDict(extra="forbid")

    title: str
    body: str
    date: str
    tags: list[str]


class ShareDocument(BaseModel):
    """The document and its single plain-text rendering; ``shares.snapshot`` is its JSON."""

    model_config = ConfigDict(extra="forbid")

    title: str
    subtitle: str
    label: str
    intro: str
    notes: list[ShareNote]
    commitments: list[str]
    text: str


def format_short_date(iso: str) -> str:
    """``2026-12-26T10:00:00-03:00`` -> ``26 de dez.``

    The client's own calendar date: the offset is never applied (a note written at 22:00 in
    São Paulo is still "26 de dez." although it is already the 27th in UTC).
    """
    moment = datetime.fromisoformat(iso)
    return f"{moment.day} de {MONTHS[moment.month - 1]}"


def to_text(document: ShareDocument) -> str:
    """The one plain-text rendering (the `Só texto` mode copies it): the title and the byline,
    the opening note, every note as title + body, then the commitments list; blank lines
    between blocks."""
    blocks = [f"{document.title}\nDe {document.label or ANONYMOUS}"]
    if document.intro:
        blocks.append(document.intro)
    blocks.extend(f"{note.title}\n{note.body}" for note in document.notes)
    if document.commitments:
        blocks.append(
            "\n".join((COMMITMENTS_HEADING, *(f"- {text}" for text in document.commitments)))
        )
    return "\n\n".join(blocks)


def _owned_notes(db: Session, user: User, ids: list[int]) -> list[Note]:
    """The user's notes behind ``ids``, in that order; any other id is refused (unknown_note)."""
    rows = db.scalars(select(Note).where(Note.user_id == user.id, Note.id.in_(ids))).all()
    by_id = {note.id: note for note in rows}
    if len(by_id) != len(ids):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown_note")
    return [by_id[note_id] for note_id in ids]


def build_document(
    db: Session, user: User, payload: SharePayload, *, today: date | None = None
) -> ShareDocument:
    """The document of one share: deterministic, from the ids only, in the client's order.

    ``today`` (the server's calendar date unless given) dates the subtitle. The commitments are
    those of the last closed session, as text and in order, only when asked for.
    """
    if len(payload.note_ids) > MAX_SHARE_NOTES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "too_many_notes")
    ids = list(dict.fromkeys(payload.note_ids))  # a repeated id is still one note
    notes = [
        ShareNote(
            title=note.title,
            body=note.body,
            date=format_short_date(note.occurred_at),
            tags=[display_tag_name(tag.name) for tag in note.tags],
        )
        for note in _owned_notes(db, user, ids)
    ]
    latest = _latest(db, user) if payload.include_commitments else None
    commitments = [row.text for row in latest.commitments] if latest is not None else []
    document = ShareDocument(
        title=DOCUMENT_TITLE,
        subtitle=SUBTITLE_PREFIX
        + format_short_date((today or datetime.now(UTC).date()).isoformat()),
        label=payload.label.strip(),
        intro=payload.intro.strip(),
        notes=notes,
        commitments=commitments,
        text="",
    )
    return document.model_copy(update={"text": to_text(document)})
