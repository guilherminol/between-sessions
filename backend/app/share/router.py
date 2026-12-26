"""Share API (``/api/shares``). Every route depends on ``current_user``; the Origin check on
mutations and ``Cache-Control: no-store`` come from the middleware.

``POST /preview`` answers the document without writing anything (the `Só texto` mode copies its
``text`` and never calls ``POST``); ``POST`` freezes that document behind a new link and is the
only answer that carries the token; ``GET`` lists the links without their tokens; ``DELETE``
revokes. The public page that opens a link is plan 05-04 (``/s/{token}``).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.config import Settings, get_settings
from app.db import get_db
from app.models import User
from app.share import service
from app.share.documents import ShareDocument, SharePayload, build_document
from app.share.service import CreateShareRequest, ShareCreated, ShareListed

router = APIRouter(prefix="/api/shares", dependencies=[Depends(current_user)], tags=["shares"])


@router.post("/preview", response_model=ShareDocument)
def preview(
    payload: SharePayload,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> ShareDocument:
    """The exact document a link would freeze — built from the ids only; nothing is written."""
    return build_document(db, user, payload)


@router.post("", response_model=ShareCreated, status_code=status.HTTP_201_CREATED)
def create_share(
    payload: CreateShareRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ShareCreated:
    """Freeze the document of ``payload`` behind a new link; the token is in this answer only."""
    return service.create_share(db, user, payload, settings.share_base_url)


@router.get("")
def list_shares(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> list[ShareListed]:
    """The user's links, newest first and without their tokens; prunes the dead ones."""
    return service.list_shares(db, user)


@router.delete("/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_share(
    share_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Revoke a link. Idempotent: a revoked link answers 204 again; another user's is a 404."""
    service.revoke_share(db, user, share_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
