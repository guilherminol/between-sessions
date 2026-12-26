"""Share links over ``shares``: create, list (with pruning), revoke, resolve, consume.

A link is a frozen ``ShareDocument`` snapshot behind a 256-bit token of which only the SHA-256
is stored (D-04). ``hours24`` links expire 24 h after creation; ``single_use`` links are
consumed by the first open through a guarded ``UPDATE … WHERE used_at IS NULL``; either is
invalidated at once by a revoke. The raw token leaves ``create_share`` only in its answer and
is never logged (D-13): ``GET /api/shares`` answers no url because the hash cannot be reversed.
Timestamps are naive UTC in the file (``_utcnow``) and aware UTC instants on the wire.
"""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, Literal, cast

from fastapi import HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import and_, delete, or_, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.auth.sessions import hash_token
from app.models import Share, User
from app.notes.service import as_utc
from app.share.documents import SharePayload, build_document

logger = logging.getLogger("between_sessions")

#: The two link modes of Sketch 005; the `text` mode never reaches the server (D-03).
MODES: tuple[str, ...] = ("hours24", "single_use")
ShareState = Literal["active", "consumed", "expired", "revoked"]
HOURS24 = timedelta(hours=24)
#: A revoked or expired link stays listed ("Revogado em …") this long, then its row goes.
PRUNE_AFTER = timedelta(days=7)


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _aware(value: datetime) -> datetime:
    """The wire form of a stored timestamp that is never null (``as_utc`` for a plain column)."""
    return value.replace(tzinfo=UTC)


class CreateShareRequest(SharePayload):
    """``POST /api/shares``: the preview payload plus the link mode.

    ``mode`` is a plain string checked by the service so that anything but ``MODES`` answers
    the code ``invalid_mode`` (a Pydantic ``Literal`` would answer a validation list instead).
    """

    mode: str


class ShareCreated(BaseModel):
    """201 of ``POST /api/shares``: the only answer that ever carries the token (in ``url``)."""

    model_config = ConfigDict(extra="forbid")

    id: int
    url: str
    mode: str
    created_at: datetime
    expires_at: datetime | None
    label: str
    note_count: int


class ShareListed(BaseModel):
    """One row of ``GET /api/shares``: validity and revoke data, never the token (``url`` is
    always null — the hash cannot be turned back into a link)."""

    model_config = ConfigDict(extra="forbid")

    id: int
    label: str
    mode: str
    created_at: datetime
    expires_at: datetime | None
    used_at: datetime | None
    revoked_at: datetime | None
    note_count: int
    url: None = None


def create_share(
    db: Session, user: User, request: CreateShareRequest, base_url: str
) -> ShareCreated:
    """Freeze the document of ``request`` behind a new link; the token is in the answer only."""
    if request.mode not in MODES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "invalid_mode")
    document = build_document(db, user, request)
    token = secrets.token_urlsafe(32)  # 256 bits, 43 URL-safe characters (R-1)
    now = _utcnow()
    share = Share(
        user_id=user.id,
        token_hash=hash_token(token),
        mode=request.mode,
        label=document.label or None,
        snapshot=document.model_dump_json(),
        note_count=len(document.notes),
        created_at=now,
        expires_at=now + HOURS24 if request.mode == "hours24" else None,
    )
    db.add(share)
    db.flush()
    logger.info("share_created id=%d mode=%s notes=%d", share.id, share.mode, share.note_count)
    return ShareCreated(
        id=share.id,
        url=f"{base_url}/s/{token}",
        mode=share.mode,
        created_at=_aware(share.created_at),
        expires_at=as_utc(share.expires_at),
        label=document.label,
        note_count=share.note_count,
    )


def _to_read(share: Share) -> ShareListed:
    return ShareListed(
        id=share.id,
        label=share.label or "",
        mode=share.mode,
        created_at=_aware(share.created_at),
        expires_at=as_utc(share.expires_at),
        used_at=as_utc(share.used_at),
        revoked_at=as_utc(share.revoked_at),
        note_count=share.note_count,
    )


def _prune(db: Session, user: User) -> None:
    """Drop the user's links revoked or expired for more than ``PRUNE_AFTER``.

    A consumed single-use link has nothing to expire and stays until it is revoked.
    """
    cutoff = _utcnow() - PRUNE_AFTER
    db.execute(
        delete(Share).where(
            Share.user_id == user.id,
            or_(
                and_(Share.revoked_at.is_not(None), Share.revoked_at < cutoff),
                and_(Share.expires_at.is_not(None), Share.expires_at < cutoff),
            ),
        )
    )


def list_shares(db: Session, user: User) -> list[ShareListed]:
    """The user's links, newest first (revoked and expired ones for a week), without tokens."""
    _prune(db, user)
    rows = db.scalars(
        select(Share)
        .where(Share.user_id == user.id)
        .order_by(Share.created_at.desc(), Share.id.desc())
    ).all()
    return [_to_read(row) for row in rows]


def revoke_share(db: Session, user: User, share_id: int) -> None:
    """Revoke one of the user's links; a second call changes nothing (idempotent)."""
    share = db.scalars(select(Share).where(Share.id == share_id, Share.user_id == user.id)).first()
    if share is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "share not found")
    if share.revoked_at is None:
        share.revoked_at = _utcnow()
        db.flush()
        logger.info("share_revoked id=%d mode=%s", share.id, share.mode)


def _state_of(share: Share, now: datetime) -> ShareState:
    """The state machine of the public page input, on the loaded row: a revoke wins over a
    consumed or expired link (R-15)."""
    if share.revoked_at is not None:
        return "revoked"
    if share.used_at is not None:
        return "consumed"
    if share.expires_at is not None and share.expires_at < now:
        return "expired"
    return "active"


def resolve(db: Session, token: str) -> tuple[Share, ShareState] | None:
    """The link behind a token and its state; None for an unknown token. Never consumes."""
    share = db.scalars(select(Share).where(Share.token_hash == hash_token(token))).first()
    if share is None:
        return None
    return share, _state_of(share, _utcnow())


def consume(db: Session, share: Share) -> bool:
    """Mark a single-use link read, exactly once: the ``UPDATE`` only matches a row whose
    ``used_at`` is still NULL, so two tabs cannot both read it. True when this call did it.

    The caller (the public route, plan 05-04) decides *whether* to consume: only a
    ``single_use`` link in the ``active`` state ever gets here.
    """
    result = cast(
        CursorResult[Any],
        db.execute(
            update(Share)
            .where(Share.id == share.id, Share.used_at.is_(None))
            .values(used_at=_utcnow())
        ),
    )
    return result.rowcount == 1
