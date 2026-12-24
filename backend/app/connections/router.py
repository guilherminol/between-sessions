"""Connections API under ``/api/notes/{id}/connections``; every route needs ``current_user``."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.connections import service
from app.db import get_db
from app.models import User
from app.schemas import (
    MAX_CANDIDATE_LIMIT,
    MAX_SEARCH_CHARS,
    CandidateRead,
    ConnectionCreate,
    ConnectionRead,
)

router = APIRouter(prefix="/api/notes", dependencies=[Depends(current_user)], tags=["connections"])


@router.get("/{note_id}/connections/candidates", response_model=list[CandidateRead])
def candidates(
    note_id: int,
    q: str | None = Query(None, max_length=MAX_SEARCH_CHARS),
    limit: int = Query(6, ge=1, le=MAX_CANDIDATE_LIMIT),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[CandidateRead]:
    """Local suggestions (D-08): shared tags first, then FTS5 rank, then date."""
    return service.candidates(db, user, note_id, q.strip() or None if q else None, limit)


@router.get("/{note_id}/connections", response_model=list[ConnectionRead])
def list_connections(
    note_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> list[ConnectionRead]:
    return service.list_connections(db, user, note_id)


@router.post(
    "/{note_id}/connections",
    response_model=list[ConnectionRead],
    status_code=status.HTTP_201_CREATED,
)
def link(
    note_id: int,
    payload: ConnectionCreate,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> list[ConnectionRead]:
    """Link in one tap (201); an existing pair answers 200 with the same list (idempotent)."""
    connections, created = service.link(db, user, note_id, payload.other_id)
    if not created:
        response.status_code = status.HTTP_200_OK
    return connections


@router.delete("/{note_id}/connections/{other_id}", status_code=status.HTTP_204_NO_CONTENT)
def unlink(
    note_id: int,
    other_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Unlink from either side; 404 when the two notes were not linked."""
    if not service.unlink(db, user, note_id, other_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "connection not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
