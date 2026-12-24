"""Appointments API (``/api/appointments``) plus the commitments toggle (``/api/commitments``)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.appointments import service
from app.auth.dependencies import current_user
from app.db import get_db
from app.models import User
from app.schemas import (
    AgendaRead,
    AppointmentCreate,
    AppointmentRead,
    AppointmentUpdate,
    CommitmentDone,
    NextDateResponse,
    NextDateUpdate,
    TimelineRead,
)

router = APIRouter(
    prefix="/api/appointments", dependencies=[Depends(current_user)], tags=["appointments"]
)
commitments_router = APIRouter(
    prefix="/api/commitments", dependencies=[Depends(current_user)], tags=["commitments"]
)


@router.get("/next", response_model=AgendaRead)
def next_agenda(user: User = Depends(current_user), db: Session = Depends(get_db)) -> AgendaRead:
    """The agenda of the next session: number, optional date, commitments, items, rolled_from."""
    return service.next_agenda(db, user)


@router.patch("/next", response_model=NextDateResponse)
def set_next_date(
    payload: NextDateUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> NextDateResponse:
    """Set (``YYYY-MM-DD``) or clear (null) the date of the next appointment."""
    return service.set_next_date(db, user, payload)


@router.get("", response_model=TimelineRead)
def timeline(user: User = Depends(current_user), db: Session = Depends(get_db)) -> TimelineRead:
    """Sessions newest first, the notes since the latest one and its date."""
    return service.timeline(db, user)


@router.post("", response_model=AppointmentRead, status_code=status.HTTP_201_CREATED)
def close_session(
    payload: AppointmentCreate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> AppointmentRead:
    """Close a session: triage, what resonated, mood, commitments; pending items roll."""
    return service.close_session(db, user, payload)


@router.patch("/{appointment_id}", response_model=AppointmentRead)
def edit_session(
    appointment_id: int,
    payload: AppointmentUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> AppointmentRead:
    """Edit a closed session later from the timeline (D-09)."""
    return service.edit_session(db, user, appointment_id, payload)


@commitments_router.patch("/{commitment_id}", status_code=status.HTTP_204_NO_CONTENT)
def set_commitment_done(
    commitment_id: int,
    payload: CommitmentDone,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Tick (or untick) a commitment of the week; the state lives on the server (D-09)."""
    if not service.set_commitment_done(db, user, commitment_id, payload.done):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "commitment not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
