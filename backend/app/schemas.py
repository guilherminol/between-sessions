"""Pydantic schemas for the API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

NOTE_STATUSES = ("para_levar",)
NoteStatus = Literal["para_levar"]
MAX_BODY_CHARS = 20000


def _first_line_title(body: str, max_chars: int = 80) -> str:
    """Title = first non-empty line, truncated to ``max_chars`` code points."""
    for line in body.splitlines():
        stripped = line.strip()
        if stripped:
            return stripped[:max_chars]
    return "Sem título"


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=MAX_BODY_CHARS)
    client_id: UUID
    occurred_at: datetime
    status: NoteStatus = "para_levar"

    @field_validator("body")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("body must not be blank")
        return value


class NoteRead(BaseModel):
    id: int
    client_id: UUID
    title: str
    body: str
    occurred_at: datetime
    status: NoteStatus
    created_at: datetime


class NoteCountResponse(BaseModel):
    count: int


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    db: Literal["ok", "error"]
