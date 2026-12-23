"""Pydantic schemas for the API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

NOTE_STATUSES = ("para_levar",)
NoteStatus = Literal["para_levar"]
NoteSource = Literal["text", "voice"]
MAX_BODY_CHARS = 20000
MAX_TAGS_PER_NOTE = 10
MAX_TAG_CHARS = 40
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
    status: NoteStatus = "para_levar"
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


class AudioAttachResponse(BaseModel):
    has_audio: Literal[True]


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
