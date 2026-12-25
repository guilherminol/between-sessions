"""Pydantic schemas for the API."""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

#: Note statuses on the agenda (D-03): pending until the post-session triage or the sheet moves it.
NOTE_STATUSES = ("para_levar", "citado", "rola", "nao_rolar")
NoteStatus = Literal["para_levar", "citado", "rola", "nao_rolar"]
#: A note always arrives pending; the other statuses only come from PATCH or the triage (AGD-02).
NoteCreateStatus = Literal["para_levar"]
NoteSource = Literal["text", "voice"]
MAX_BODY_CHARS = 20000
MAX_TAGS_PER_NOTE = 10
MAX_TAG_CHARS = 40
MAX_SEARCH_CHARS = 200  # T-03-03: the FTS5 expression is bounded before it is escaped
TagKind = Literal["emotion", "trigger", "custom"]


def _first_line_title(body: str, max_chars: int = 80) -> str:
    """Title = first non-empty line, truncated to ``max_chars`` code points."""
    for line in body.splitlines():
        stripped = line.strip()
        if stripped:
            return stripped[:max_chars]
    return "Sem título"


class TagRead(BaseModel):
    id: int
    name: str
    kind: TagKind


class TagWithCount(TagRead):
    usage_count: int


def _validate_tag_names(names: list[str]) -> list[str]:
    """Trim each tag; reject blank names and names over ``MAX_TAG_CHARS`` code points."""
    cleaned: list[str] = []
    for name in names:
        stripped = name.strip()
        if not stripped:
            raise ValueError("tag must not be blank")
        if len(stripped) > MAX_TAG_CHARS:
            raise ValueError(f"tag must have at most {MAX_TAG_CHARS} characters")
        cleaned.append(stripped)
    return cleaned


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=MAX_BODY_CHARS)
    client_id: UUID
    occurred_at: datetime
    status: NoteCreateStatus = "para_levar"
    # Phase 2 (voice): optional; a text note from Phase 1 sends none of these.
    source: NoteSource = "text"
    raw_transcript: str | None = Field(default=None, max_length=MAX_BODY_CHARS)
    tags: list[str] = Field(default_factory=list, max_length=MAX_TAGS_PER_NOTE)

    @field_validator("body")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("body must not be blank")
        return value

    @field_validator("tags")
    @classmethod
    def _tags_valid(cls, value: list[str]) -> list[str]:
        return _validate_tag_names(value)


class NoteUpdate(BaseModel):
    """``PATCH /api/notes/{id}``: any combination of title, clean text, tags and status (D-04).

    ``raw_transcript`` is write-once: the key is refused with a clear 422 instead of being
    silently ignored, and unknown keys are refused altogether. ``preserve_original`` is the
    Phase 4 polish flag of an AI accept (✦ Reescrever / ✦ Organizar texto): with a new ``body``,
    the server snapshots the previous body of a typed note once in ``original_body``.
    """

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=80)
    body: str | None = Field(default=None, min_length=1, max_length=MAX_BODY_CHARS)
    tags: list[str] | None = Field(default=None, max_length=MAX_TAGS_PER_NOTE)
    status: NoteStatus | None = None
    preserve_original: bool = False

    @model_validator(mode="before")
    @classmethod
    def _raw_transcript_immutable(cls, value: object) -> object:
        if isinstance(value, dict) and "raw_transcript" in value:
            raise ValueError("raw_transcript is immutable")
        return value

    @model_validator(mode="after")
    def _preserve_original_needs_a_body(self) -> NoteUpdate:
        """The flag only makes sense with a new body: anything else is a 422, not a silent no-op."""
        if self.preserve_original and self.body is None:
            raise ValueError("preserve_original requires body")
        return self

    @field_validator("title", "body")
    @classmethod
    def _not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("must not be blank")
        return value

    @field_validator("tags")
    @classmethod
    def _tags_valid(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _validate_tag_names(value)


class NoteRead(BaseModel):
    id: int
    client_id: UUID
    title: str
    body: str
    occurred_at: datetime
    status: NoteStatus
    source: NoteSource
    raw_transcript: str | None
    tags: list[TagRead]
    has_audio: bool
    created_at: datetime
    # Phase 3: the session that last moved this note on the agenda (rolled or triaged), else None.
    appointment_id: int | None = None
    # Phase 4: the last reflective questions saved by the on-demand AI (D-05), else None.
    ai_questions: list[str] | None = None
    ai_questions_at: datetime | None = None
    # Phase 4 polish: the typed note's body before its first AI accept (never on a voice note).
    original_body: str | None = None


class AudioAttachResponse(BaseModel):
    has_audio: Literal[True]


# --- Phase 3: connections (AGD-04) -------------------------------------------------------

MAX_CANDIDATE_LIMIT = 20


class ConnectionCreate(BaseModel):
    other_id: int = Field(gt=0)


class ConnectionRead(BaseModel):
    """A note linked to another one (listed on both sheets)."""

    id: int
    title: str
    occurred_at: datetime
    status: NoteStatus
    source: NoteSource


class CandidateRead(BaseModel):
    """A local suggestion for ``+ Conectar``: ``snippet`` is set only when the query matched."""

    id: int
    title: str
    occurred_at: datetime
    source: NoteSource
    shared_tags: int
    snippet: str | None


# --- Phase 3: therapy sessions (AGD-01…AGD-03, PST-01) --------------------------------

Mood = Literal["mais_leve", "pensativo", "mexido", "cansado"]  # translated in the UI
TriageStatus = Literal["citado", "rola", "nao_rolar"]
MAX_TRIAGE_ITEMS = 200
MAX_RESONATED_CHARS = 2000
MAX_COMMITMENTS = 10
MAX_COMMITMENT_CHARS = 120
DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _commitment_text(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("commitment must not be blank")
    if len(stripped) > MAX_COMMITMENT_CHARS:
        raise ValueError(f"commitment must have at most {MAX_COMMITMENT_CHARS} characters")
    return stripped


def _resonated(value: str | None) -> str | None:
    """Whitespace-only text counts as "nothing resonated"."""
    return value.strip() or None if value is not None else None


class TriageItem(BaseModel):
    note_id: int = Field(gt=0)
    status: TriageStatus


class AppointmentCreate(BaseModel):
    """``POST /api/appointments``: close a session (every step but the date is optional)."""

    held_on: datetime  # ISO 8601 with offset; the service applies the notes' sanity window
    triage: list[TriageItem] = Field(default_factory=list, max_length=MAX_TRIAGE_ITEMS)
    resonated: str | None = Field(default=None, max_length=MAX_RESONATED_CHARS)
    mood: Mood | None = None
    commitments: list[str] = Field(default_factory=list, max_length=MAX_COMMITMENTS)

    @field_validator("commitments")
    @classmethod
    def _commitments_valid(cls, value: list[str]) -> list[str]:
        return [_commitment_text(v) for v in value]

    @field_validator("resonated")
    @classmethod
    def _resonated_trimmed(cls, value: str | None) -> str | None:
        return _resonated(value)


class CommitmentInput(BaseModel):
    """One entry of the commitments list on a later edit; ``id`` keeps an existing row."""

    id: int | None = Field(default=None, gt=0)
    text: str = Field(min_length=1, max_length=MAX_COMMITMENT_CHARS)
    done: bool = False
    position: int | None = Field(default=None, ge=0)

    @field_validator("text")
    @classmethod
    def _text_valid(cls, value: str) -> str:
        return _commitment_text(value)


class AppointmentUpdate(BaseModel):
    """``PATCH /api/appointments/{id}``: present keys change; ``commitments`` replaces the list.

    ``resonated``/``mood`` accept null to clear. Keys of the creation payload are refused.
    """

    model_config = ConfigDict(extra="forbid")

    resonated: str | None = Field(default=None, max_length=MAX_RESONATED_CHARS)
    mood: Mood | None = None
    commitments: list[CommitmentInput] | None = Field(default=None, max_length=MAX_COMMITMENTS)

    @field_validator("resonated")
    @classmethod
    def _resonated_trimmed(cls, value: str | None) -> str | None:
        return _resonated(value)


class CommitmentDone(BaseModel):
    done: bool


class NextDateUpdate(BaseModel):
    """``PATCH /api/appointments/next``: ``YYYY-MM-DD`` or null (the key is required)."""

    next_appointment_on: str | None

    @field_validator("next_appointment_on")
    @classmethod
    def _calendar_date(cls, value: str | None) -> str | None:
        if value is not None:
            if not DATE_PATTERN.match(value):
                raise ValueError("next_appointment_on must be YYYY-MM-DD")
            date.fromisoformat(value)  # rejects 2027-02-30
        return value


class CommitmentRead(BaseModel):
    id: int
    text: str
    done: bool


class TriageCounts(BaseModel):
    citado: int = 0
    rola: int = 0
    nao_rolar: int = 0


class SessionNoteRef(BaseModel):
    """A note moved by a session (rolled or triaged), listed on the session card."""

    id: int
    title: str
    status: NoteStatus


class AppointmentRead(BaseModel):
    id: int
    number: int
    held_on: datetime
    resonated: str | None
    mood: Mood | None
    triage: TriageCounts
    commitments: list[CommitmentRead]
    notes: list[SessionNoteRef]


class AgendaRead(BaseModel):
    """``GET /api/appointments/next``: pending items first, then the rola ones; last commitments."""

    number: int
    next_appointment_on: str | None
    commitments: list[CommitmentRead]
    items: list[NoteRead]
    rolled_from: int | None


class NextDateResponse(BaseModel):
    next_appointment_on: str | None


class TimelineRead(BaseModel):
    """``GET /api/appointments``: sessions newest first and the notes since the latest one."""

    sessions: list[AppointmentRead]
    notes_since: list[NoteRead]
    last_held_on: datetime | None


#: Containers accepted for kept audio (same family the phone records).
ALLOWED_AUDIO_MIMES: tuple[str, ...] = ("audio/webm", "audio/mp4", "audio/x-m4a", "audio/mpga")
AUDIO_MAX_DURATION_MS = 10 * 60 * 1000


class TranscriptionConfig(BaseModel):
    provider: str
    model: str
    max_bytes: int
    max_seconds: int
    keep_audio_default: Literal[False] = False


class TranscriptionResponse(BaseModel):
    raw_transcript: str
    cleaned_text: str
    provider: str
    model: str
    duration_ms: int | None


class NoteCountResponse(BaseModel):
    count: int


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    db: Literal["ok", "error"]
