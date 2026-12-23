"""Notes API. Every route depends on ``current_user`` (ACC-01 prerequisite)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.db import get_db
from app.models import User
from app.notes import service
from app.schemas import NOTE_STATUSES, NoteCountResponse, NoteCreate, NoteRead

router = APIRouter(prefix="/api/notes", dependencies=[Depends(current_user)], tags=["notes"])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=NoteRead)
def create_note(
    payload: NoteCreate,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> NoteRead:
    note, created = service.create_note(db, user, payload)
    if not created:
        # Repeated client_id: the note already exists, answer 200 with it (idempotent sync).
        response.status_code = status.HTTP_200_OK
    return note


@router.get("", response_model=None)
def list_notes(
    status_filter: str | None = Query(None, alias="status"),
    count_only: int = Query(0, ge=0, le=1),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[NoteRead] | NoteCountResponse:
    """Notes newest first; `?status=para_levar&count_only=1` answers `{count}` (Sessões tab)."""
    if status_filter is not None and status_filter not in NOTE_STATUSES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown status")
    if count_only:
        return NoteCountResponse(count=service.count_notes(db, user, status_filter))
    return service.list_notes(db, user, status_filter)


@router.get("/{note_id}", response_model=NoteRead)
def get_note(
    note_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> NoteRead:
    note = service.get_note(db, user, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    return note
