"""Privacy & data rights (Phase 5, D-05, D-06; LGPD Art. 18): the data summary, the complete text
exports and the typed delete-all that keeps the account.

The exports are built from explicit fields only — the patient's text, tags, connections,
sessions, commitments and the consent instant — and never read the password hash column, the
WebAuthn user handle, the credential / session / challenge tables, the key or an audio byte
(T-05-14). Kept audio files are deliberately excluded and only counted (D-05). Both serializers
read one collected snapshot of the user's rows (``_collect``), so the JSON and the Markdown
always carry the same records in the same order.

``erase`` is the one-way door of D-06: the exact typed word, then — in the request's single
transaction — every encrypted audio file first, then every patient table, while ``users``,
``credentials`` and ``sessions`` stay so the login and the passkeys survive. Its log line
carries counts only (D-13).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from fastapi import HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import Delete, Select, delete, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.appointments.service import to_appointment_read
from app.audio.store import AudioStore
from app.config import Settings
from app.models import (
    Appointment,
    AudioFile,
    Commitment,
    Note,
    Share,
    Tag,
    User,
    note_connections,
    note_tags,
)
from app.notes.repository import newest_first
from app.notes.service import to_read
from app.schemas import AppointmentRead
from app.share.service import _state_of

logger = logging.getLogger("between_sessions")

ExportKind = Literal["json", "md"]

#: The PT-BR app name on the export header and the stem of the download filename (D-10).
APP_NAME = "Entre Sessões"
FILENAME_STEM = "entre-sessoes"

#: The exact word the patient types to open the one-way door (D-06); anything else is 422.
ERASE_WORD = "APAGAR"

#: The patient tables ``erase`` empties, in deletion order (foreign-key safe). ``users``,
#: ``credentials`` and ``sessions`` are deliberately absent: the login and the passkeys survive.
#: ``audio_files`` goes with its files through ``AudioStore.delete`` before any of these.
ERASED_TABLES: tuple[str, ...] = (
    "note_tags",
    "note_connections",
    "notes",
    "tags",
    "commitments",
    "appointments",
    "shares",
)


@dataclass(frozen=True)
class EraseCounts:
    """What one erase removed: the counts of the log line (never a text, D-13)."""

    notes: int
    audio: int
    sessions: int
    shares: int


class DataSummary(BaseModel):
    """``GET /api/data``: the counts behind the audio notice and the erase dialog (R-14)."""

    model_config = ConfigDict(extra="forbid")

    notes: int
    audio_files: int
    tags: int
    sessions: int
    commitments: int
    active_links: int


@dataclass(frozen=True)
class _Link:
    """One manual connection: both ends as ``client_id`` (the note's portable key) and titles."""

    a: UUID
    b: UUID
    title_a: str
    title_b: str


@dataclass(frozen=True)
class _Collected:
    """One read of everything the user owns that the exports render and the erase counts."""

    notes: list[Note]  # newest first
    tags: list[Tag]  # by name
    connections: list[_Link]
    sessions: list[Appointment]  # by number, oldest first
    audios: list[AudioFile]  # the kept audio rows, excluded from every export
    shares: list[Share]
    active_links: int
    ai_consent_at: datetime | None


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def utc_today() -> date:
    """The server's UTC calendar date: what dates a download filename (the service functions
    take ``today`` so a test or a caller can pin it)."""
    return datetime.now(UTC).date()


def _iso(value: datetime | None) -> str | None:
    """A timestamp on the wire as the API serializes it: an unambiguous ISO-8601 instant,
    ``Z`` for UTC and the client's own offset otherwise. Naive values are stored UTC
    (``_utcnow`` columns such as ``users.ai_consent_at``); aware ones are the client's
    instants (``occurred_at``, ``held_on``), whose offset is kept, never applied.
    """
    if value is None:
        return None
    aware = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    if aware.utcoffset() == timedelta(0):
        return aware.replace(tzinfo=None).isoformat() + "Z"
    return aware.isoformat()


def export_filename(kind: ExportKind, today: date) -> str:
    """``entre-sessoes-YYYY-MM-DD.json`` / ``.md``: the ``Content-Disposition`` filename."""
    return f"{FILENAME_STEM}-{today.isoformat()}.{kind}"


def _generated_at() -> str:
    """When the export was produced, at second resolution (both serializers stamp the same way)."""
    return datetime.now(UTC).replace(microsecond=0, tzinfo=None).isoformat() + "Z"


# --- one collector behind the summary counts, both exports and the erase ---------------------


def _count(db: Session, stmt: Select[Any]) -> int:
    value = db.scalar(stmt)
    return int(value or 0)


def _count_active(shares: list[Share], now: datetime) -> int:
    """Links still valid by the share service's own state machine (revoked / consumed / expired
    are listed by ``GET /api/shares`` but are not active)."""
    return sum(1 for share in shares if _state_of(share, now) == "active")


def _user_shares(db: Session, user: User) -> list[Share]:
    return list(db.scalars(select(Share).where(Share.user_id == user.id)).all())


def _collect(db: Session, user: User) -> _Collected:
    """Read every row of the user the exports need, once, in a stable order.

    Notes come newest first (the API's ordering), tags by name, connections in creation order
    with both ends as ``client_id`` (no internal id in a portable document), sessions by number.
    """
    notes = list(
        db.scalars(select(Note).where(Note.user_id == user.id).order_by(*newest_first())).all()
    )
    tags = list(
        db.scalars(
            select(Tag).where(Tag.user_id == user.id).order_by(func.lower(Tag.name), Tag.id)
        ).all()
    )
    other = aliased(Note)
    nc = note_connections.c
    connections = [
        _Link(a=client_a, b=client_b, title_a=title_a, title_b=title_b)
        for client_a, client_b, title_a, title_b in db.execute(
            select(Note.client_id, other.client_id, Note.title, other.title)
            .join(note_connections, nc.note_a_id == Note.id)
            .join(other, other.id == nc.note_b_id)
            .where(Note.user_id == user.id, other.user_id == user.id)
            .order_by(nc.created_at, nc.note_a_id, nc.note_b_id)
        ).all()
    ]
    sessions = list(
        db.scalars(
            select(Appointment).where(Appointment.user_id == user.id).order_by(Appointment.number)
        ).all()
    )
    shares = _user_shares(db, user)
    return _Collected(
        notes=notes,
        tags=tags,
        connections=connections,
        sessions=sessions,
        audios=[note.audio for note in notes if note.audio is not None],
        shares=shares,
        active_links=_count_active(shares, _utcnow()),
        ai_consent_at=user.ai_consent_at,
    )


def summary(db: Session, user: User) -> DataSummary:
    """``{notes, audio_files, tags, sessions, commitments, active_links}`` of the user."""
    return DataSummary(
        notes=_count(db, select(func.count()).select_from(Note).where(Note.user_id == user.id)),
        audio_files=_count(
            db,
            select(func.count())
            .select_from(AudioFile)
            .join(Note, Note.id == AudioFile.note_id)
            .where(Note.user_id == user.id),
        ),
        tags=_count(db, select(func.count()).select_from(Tag).where(Tag.user_id == user.id)),
        sessions=_count(
            db,
            select(func.count()).select_from(Appointment).where(Appointment.user_id == user.id),
        ),
        commitments=_count(
            db,
            select(func.count()).select_from(Commitment).where(Commitment.user_id == user.id),
        ),
        active_links=_count_active(_user_shares(db, user), _utcnow()),
    )


# --- the JSON export (D-05, PRV-01) --------------------------------------------------------------


def _note_json(note: Note) -> dict[str, Any]:
    """One note exactly as the API serializes it (``to_read``), keyed by ``client_id``; the
    note's integer id is not part of a portable document."""
    read = to_read(note)
    return {
        "client_id": str(read.client_id),
        "title": read.title,
        "body": read.body,
        "raw_transcript": read.raw_transcript,
        "original_body": read.original_body,
        "occurred_at": _iso(read.occurred_at),  # the client's instant, offset kept (D-05)
        "status": read.status,
        "source": read.source,
        "tags": [tag.name for tag in read.tags],
        "ai_questions": read.ai_questions,
        "has_audio": read.has_audio,
        "appointment_id": read.appointment_id,
    }


def _session_json(
    db: Session, appointment: Appointment, client_ids: dict[int, str]
) -> dict[str, Any]:
    """One closed session through the API's serializer; the notes it moved as ``client_id``s.
    ``id`` is kept so ``notes[].appointment_id`` resolves inside the document."""
    read = to_appointment_read(db, appointment)
    return {
        "id": read.id,
        "number": read.number,
        "held_on": _iso(read.held_on),
        "resonated": read.resonated,
        "mood": read.mood,
        "commitments": [{"text": row.text, "done": row.done} for row in read.commitments],
        "notes": [client_ids[ref.id] for ref in read.notes if ref.id in client_ids],
    }


def export_json(db: Session, user: User) -> dict[str, Any]:
    """The complete JSON export: every note with its originals, the tags, the connections as
    ``client_id`` pairs, the sessions with their commitments, the consent instant and how many
    kept audio files are deliberately not in the package (D-05). No secret, no id of a note,
    no audio byte."""
    data = _collect(db, user)
    client_ids = {note.id: str(note.client_id) for note in data.notes}
    return {
        "generated_at": _generated_at(),
        "app": {"name": APP_NAME},
        "notes": [_note_json(note) for note in data.notes],
        "tags": [{"name": tag.name, "kind": tag.kind} for tag in data.tags],
        "connections": [{"a": str(link.a), "b": str(link.b)} for link in data.connections],
        "sessions": [_session_json(db, row, client_ids) for row in data.sessions],
        "consent": {"ai_consent_at": _iso(data.ai_consent_at)},
        "audio_files_excluded": len(data.audios),
    }


# --- the Markdown export (D-05, PRV-01): a hand-written serializer, no package (D-11) --------

#: The twelve PT-BR month names of the title and the headings ("26 de dezembro de 2026").
MONTHS_LONG: tuple[str, ...] = (
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
)
#: The PT-BR reading of the stored codes: the JSON keeps the codes, the Markdown is for reading.
STATUS_PT: dict[str, str] = {
    "para_levar": "Para levar",
    "citado": "Citado",
    "rola": "Rola",
    "nao_rolar": "Não rolar",
}
MOOD_PT: dict[str, str] = {
    "mais_leve": "Mais leve",
    "pensativo": "Pensativo",
    "mexido": "Mexido",
    "cansado": "Cansado",
}
KIND_PT: dict[str, str] = {"emotion": "emoção", "trigger": "gatilho", "custom": "livre"}
#: The inline Markdown control characters escaped in a label. ``#`` is not one of them: inside
#: a heading line it is plain text, and the plan keeps it so.
_MD_CONTROL = str.maketrans({char: "\\" + char for char in "\\`*_[]<>~"})
RAW_LABEL = "Texto bruto"
ORIGINAL_LABEL = "Texto original"


def _md_title(value: str) -> str:
    """A title (or any label) as one safe line: whitespace — newlines included — collapsed to
    single spaces, then every inline control character backslash-escaped."""
    return " ".join(value.split()).translate(_MD_CONTROL)


def _md_quote(text: str) -> str:
    """A verbatim original as a block quote: every line under ``> ``, nothing escaped inside
    (the patient's words leave byte for byte)."""
    return "\n".join("> " + line if line else ">" for line in text.split("\n"))


def _md_date(moment: date) -> str:
    """``26 de dezembro de 2026`` on the client's own calendar (a ``datetime`` keeps its
    offset, so the date is the one she lived, never the UTC one)."""
    return f"{moment.day} de {MONTHS_LONG[moment.month - 1]} de {moment.year}"


def _plural(count: int, one: str, other: str) -> str:
    return f"{count} {one if count == 1 else other}"


def _session_md(read: AppointmentRead) -> list[str]:
    """One closed session: its mood, what resonated, the commitments, the notes it moved."""
    lines = [f"### Sessão #{read.number} · {_md_date(read.held_on)}", ""]
    if read.mood is not None:
        lines += [f"_Humor:_ {MOOD_PT.get(read.mood, read.mood)}", ""]
    if read.resonated:
        lines += ["**O que ficou ressoando**", "", _md_quote(read.resonated), ""]
    if read.commitments:
        lines += ["**Combinados**", "", *(f"- {row.text}" for row in read.commitments), ""]
    if read.notes:
        lines += [
            "**Notas da sessão**",
            "",
            *(
                f"- {_md_title(ref.title)} (_{STATUS_PT.get(ref.status, ref.status)}_)"
                for ref in read.notes
            ),
            "",
        ]
    return lines


def _note_md(note: Note) -> list[str]:
    """One note: the heading line, the date with its tags (and the audio notice when a file is
    kept), the reviewed text, then each original under its label as a quoted block."""
    read = to_read(note)
    meta = [_md_date(read.occurred_at)]
    if read.tags:
        meta.append(", ".join(_md_title(tag.name) for tag in read.tags))
    if read.has_audio:
        meta.append("áudio não incluído")
    lines = [f"### {_md_title(read.title)}", "", "_" + " · ".join(meta) + "_", "", read.body, ""]
    if read.raw_transcript:
        lines += [f"> **{RAW_LABEL}**", _md_quote(read.raw_transcript), ""]
    if read.original_body:
        lines += [f"> **{ORIGINAL_LABEL}**", _md_quote(read.original_body), ""]
    return lines


def export_markdown(db: Session, user: User, *, today: date | None = None) -> str:
    """The complete Markdown export: a title with the date, ``## Sessões`` with every session and
    its commitments, ``## Notas`` with one heading per note (newest first) carrying the date, the
    tags, the reviewed text and the originals as quoted blocks, then the tags, the connections
    and the consent state. Text only: no secret, no audio byte (D-05)."""
    data = _collect(db, user)
    day = today or utc_today()
    counts = " · ".join(
        (
            _plural(len(data.notes), "nota", "notas"),
            _plural(len(data.tags), "tag", "tags"),
            _plural(len(data.sessions), "sessão", "sessões"),
            _plural(len(data.connections), "conexão", "conexões"),
        )
    )
    lines: list[str] = [
        f"# {APP_NAME} — exportação de {_md_date(day)}",
        "",
        f"_Gerado em {_generated_at()} · {counts}_",
        "",
        "## Sessões",
        "",
    ]
    for appointment in data.sessions:
        lines += _session_md(to_appointment_read(db, appointment))
    lines += ["## Notas", ""]
    for note in data.notes:
        lines += _note_md(note)
    lines += ["## Tags", ""]
    lines += [f"- {_md_title(tag.name)} (_{KIND_PT.get(tag.kind, tag.kind)}_)" for tag in data.tags]
    lines += ["", "## Conexões", ""]
    lines += [
        f"- {_md_title(link.title_a)} ↔ {_md_title(link.title_b)}" for link in data.connections
    ]
    consent = f"dado em {_iso(data.ai_consent_at)}" if data.ai_consent_at else "não dado"
    lines += ["", "## Consentimento", "", f"- Consentimento de IA: {consent}.", ""]
    if len(data.audios) == 1:
        lines += ["_1 arquivo de áudio guardado não entra nesta exportação de texto._", ""]
    elif data.audios:
        lines += [
            f"_{len(data.audios)} arquivos de áudio guardados não entram nesta exportação "
            "de texto._",
            "",
        ]
    return "\n".join(lines).rstrip("\n") + "\n"


# --- the erase (D-06, PRV-02; LGPD Art. 18 IV / VI / VIII) -----------------------------------


def _delete_user_rows(db: Session, stmt: Delete) -> None:
    """Run an ORM-level ``DELETE`` scoped to one user, synchronizing the session (``fetch``) so
    the rows ``_collect`` read a moment earlier never resurface in the identity map."""
    db.execute(stmt.execution_options(synchronize_session="fetch"))


def erase(db: Session, settings: Settings, user: User, confirm: str) -> EraseCounts:
    """Remove everything of the user but the account: 422 unless ``confirm`` is exactly
    ``ERASE_WORD``.

    Runs in the caller's transaction. Every kept audio file goes first — through
    ``AudioStore.delete``, file then row — so no row ever points at a missing file (T-05-16);
    then the tables of ``ERASED_TABLES`` in order; then the AI consent and the next appointment
    date are cleared (the revocation of Art. 18 VIII). ``users``, ``credentials`` and
    ``sessions`` are never touched: the same session and the passkeys keep working. Idempotent.
    """
    if confirm != ERASE_WORD:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "confirm_mismatch")
    data = _collect(db, user)
    counts = EraseCounts(
        notes=len(data.notes),
        audio=len(data.audios),
        sessions=len(data.sessions),
        shares=len(data.shares),
    )
    for audio in data.audios:
        AudioStore(settings).delete(db, audio)  # file first, then the row
    note_ids = select(Note.id).where(Note.user_id == user.id)
    nc = note_connections.c
    db.execute(delete(note_tags).where(note_tags.c.note_id.in_(note_ids)))
    db.execute(
        delete(note_connections).where(or_(nc.note_a_id.in_(note_ids), nc.note_b_id.in_(note_ids)))
    )
    # Then every table of ERASED_TABLES, in its order, scoped to the user.
    _delete_user_rows(db, delete(Note).where(Note.user_id == user.id))
    _delete_user_rows(db, delete(Tag).where(Tag.user_id == user.id))
    _delete_user_rows(db, delete(Commitment).where(Commitment.user_id == user.id))
    _delete_user_rows(db, delete(Appointment).where(Appointment.user_id == user.id))
    _delete_user_rows(db, delete(Share).where(Share.user_id == user.id))
    user.ai_consent_at = None
    user.next_appointment_on = None
    db.flush()
    logger.info(
        "data erased notes=%d audio=%d sessions=%d shares=%d",
        counts.notes,
        counts.audio,
        counts.sessions,
        counts.shares,
    )
    return counts
