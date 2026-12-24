"""Therapy sessions (AGD-01…AGD-03, PST-01): next agenda, close a session, timeline, editing.

The record lives in ``appointments`` (``sessions`` is the auth table). Closing a session runs in
the request's single transaction: every ``para_levar`` note of the user rolls to ``rola`` with
``appointment_id`` = the new session, then the triage items take their chosen status. "Latest
appointment" means the highest ``number`` (the most recently closed one).
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import Select, case, func, select, update
from sqlalchemy.orm import Session

from app.models import Appointment, Commitment, Note, User
from app.notes.repository import newest_first
from app.notes.service import to_read, validate_occurred_at
from app.schemas import (
    AgendaRead,
    AppointmentCreate,
    AppointmentRead,
    AppointmentUpdate,
    CommitmentInput,
    CommitmentRead,
    NextDateResponse,
    NextDateUpdate,
    SessionNoteRef,
    TimelineRead,
    TriageCounts,
)

PENDING = "para_levar"
ROLLED = "rola"


def _latest(db: Session, user: User) -> Appointment | None:
    stmt = (
        select(Appointment)
        .where(Appointment.user_id == user.id)
        .order_by(Appointment.number.desc())
        .limit(1)
    )
    return db.scalars(stmt).first()


def _owned(db: Session, user: User, appointment_id: int) -> Appointment:
    appointment = db.scalars(
        select(Appointment).where(Appointment.id == appointment_id, Appointment.user_id == user.id)
    ).first()
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "appointment not found")
    return appointment


def _commitment_read(commitment: Commitment) -> CommitmentRead:
    return CommitmentRead(id=commitment.id, text=commitment.text, done=commitment.done)


def to_appointment_read(db: Session, appointment: Appointment) -> AppointmentRead:
    """The single serializer behind POST, PATCH and GET."""
    counts = dict(
        db.execute(
            select(Note.status, func.count())
            .where(Note.appointment_id == appointment.id)
            .group_by(Note.status)
        ).all()
    )
    notes = db.scalars(select(Note).where(Note.appointment_id == appointment.id).order_by(Note.id))
    return AppointmentRead(
        id=appointment.id,
        number=appointment.number,
        held_on=appointment.held_on,  # type: ignore[arg-type]
        resonated=appointment.resonated,
        mood=appointment.mood,  # type: ignore[arg-type]
        triage=TriageCounts(
            citado=int(counts.get("citado", 0)),
            rola=int(counts.get(ROLLED, 0)),
            nao_rolar=int(counts.get("nao_rolar", 0)),
        ),
        commitments=[_commitment_read(c) for c in appointment.commitments],
        notes=[SessionNoteRef(id=n.id, title=n.title, status=n.status) for n in notes],  # type: ignore[arg-type]
    )


def next_agenda(db: Session, user: User) -> AgendaRead:
    """The living agenda: pending items (date desc) then the rola ones; the last commitments."""
    latest = _latest(db, user)
    pending_first = case((Note.status == PENDING, 0), else_=1)
    stmt: Select[Note] = (
        select(Note)
        .where(Note.user_id == user.id, Note.status.in_([PENDING, ROLLED]))
        .order_by(pending_first, *newest_first())
    )
    owner = db.get(User, user.id)
    return AgendaRead(
        number=(latest.number + 1) if latest is not None else 1,
        next_appointment_on=owner.next_appointment_on if owner is not None else None,
        commitments=[_commitment_read(c) for c in latest.commitments] if latest else [],
        items=[to_read(n) for n in db.scalars(stmt).all()],
        rolled_from=latest.number if latest is not None else None,
    )


def set_next_date(db: Session, user: User, payload: NextDateUpdate) -> NextDateResponse:
    """Store (or clear with null) the optional date of the next appointment (D-02)."""
    owner = db.get(User, user.id)
    if owner is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "user not found")
    owner.next_appointment_on = payload.next_appointment_on
    db.flush()
    return NextDateResponse(next_appointment_on=owner.next_appointment_on)


def close_session(db: Session, user: User, payload: AppointmentCreate) -> AppointmentRead:
    """Record a closed session: number it, roll pending notes, apply the triage, commitments."""
    validate_occurred_at(payload.held_on)
    triage_ids = [item.note_id for item in payload.triage]
    if len(set(triage_ids)) != len(triage_ids):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "duplicate note in triage")
    if triage_ids:
        owned = set(
            db.scalars(
                select(Note.id).where(Note.user_id == user.id, Note.id.in_(triage_ids))
            ).all()
        )
        if owned != set(triage_ids):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "unknown note in triage")

    latest = _latest(db, user)
    appointment = Appointment(
        user_id=user.id,
        number=(latest.number + 1) if latest is not None else 1,
        held_on=payload.held_on.isoformat(),  # offset preserved, like notes.occurred_at
        resonated=payload.resonated,
        mood=payload.mood,
    )
    db.add(appointment)
    db.flush()
    # Pending items roll automatically (AGD-02), before the triage overrides their status.
    db.execute(
        update(Note)
        .where(Note.user_id == user.id, Note.status == "para_levar")
        .values(status=ROLLED, appointment_id=appointment.id)
        .execution_options(synchronize_session="fetch")
    )
    for item in payload.triage:
        db.execute(
            update(Note)
            .where(Note.id == item.note_id, Note.user_id == user.id)
            .values(status=item.status, appointment_id=appointment.id)
            .execution_options(synchronize_session="fetch")
        )
    for position, text in enumerate(payload.commitments):
        db.add(
            Commitment(
                user_id=user.id,
                appointment_id=appointment.id,
                text=text,
                done=False,
                position=position,
            )
        )
    db.flush()
    db.refresh(appointment, attribute_names=["commitments"])  # ordered by position
    return to_appointment_read(db, appointment)


def timeline(db: Session, user: User) -> TimelineRead:
    """Sessions newest first plus the notes dated after the latest ``held_on``."""
    sessions = db.scalars(
        select(Appointment)
        .where(Appointment.user_id == user.id)
        .order_by(Appointment.number.desc())
    ).all()
    last_held_on = db.scalar(
        select(Appointment.held_on)
        .where(Appointment.user_id == user.id)
        .order_by(func.julianday(Appointment.held_on).desc())
        .limit(1)
    )
    stmt: Select[Note] = select(Note).where(Note.user_id == user.id)
    if last_held_on is not None:
        stmt = stmt.where(func.julianday(Note.occurred_at) > func.julianday(last_held_on))
    stmt = stmt.order_by(*newest_first())
    return TimelineRead(
        sessions=[to_appointment_read(db, s) for s in sessions],
        notes_since=[to_read(n) for n in db.scalars(stmt).all()],
        last_held_on=last_held_on,  # type: ignore[arg-type]
    )


def edit_session(
    db: Session, user: User, appointment_id: int, payload: AppointmentUpdate
) -> AppointmentRead:
    """Edit what resonated, the mood and (as a full replace) the commitments of a closed session."""
    appointment = _owned(db, user, appointment_id)
    fields = payload.model_fields_set
    if "resonated" in fields:
        appointment.resonated = payload.resonated
    if "mood" in fields:
        appointment.mood = payload.mood
    if "commitments" in fields and payload.commitments is not None:
        _replace_commitments(db, user, appointment, payload.commitments)
    db.flush()
    db.refresh(appointment, attribute_names=["commitments"])
    return to_appointment_read(db, appointment)


def _replace_commitments(
    db: Session, user: User, appointment: Appointment, items: list[CommitmentInput]
) -> None:
    """Full replace in list order; an entry carrying one of this session's ``id`` keeps its row."""
    existing = {c.id: c for c in appointment.commitments}
    kept_ids = {i.id for i in items if i.id is not None and i.id in existing}
    kept = [row for row in existing.values() if row.id in kept_ids]
    # Park the kept rows on negative positions: (appointment_id, position) is unique.
    for offset, row in enumerate(kept):
        row.position = -(offset + 1)
    db.flush()
    for row in existing.values():
        if row.id not in kept_ids:
            db.delete(row)
    db.flush()
    # An explicit ``position`` sorts before a list index of the same value; otherwise list order.
    order = sorted(
        range(len(items)),
        key=lambda i: (items[i].position, 0) if items[i].position is not None else (i, 1),
    )
    for position, index in enumerate(order):
        item = items[index]
        if item.id is not None and item.id in existing:
            row = existing[item.id]
            row.text, row.done, row.position = item.text, item.done, position
        else:
            db.add(
                Commitment(
                    user_id=user.id,
                    appointment_id=appointment.id,
                    text=item.text,
                    done=item.done,
                    position=position,
                )
            )
    db.flush()


def set_commitment_done(db: Session, user: User, commitment_id: int, done: bool) -> bool:
    """Tick a commitment for the week; False when it is not the user's."""
    row = db.scalars(
        select(Commitment).where(Commitment.id == commitment_id, Commitment.user_id == user.id)
    ).first()
    if row is None:
        return False
    row.done = done
    db.flush()
    return True
