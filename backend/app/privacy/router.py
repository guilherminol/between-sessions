"""Privacy & data API (``/api/data``, Phase 5 D-05 / D-06; LGPD Art. 18).

The scaffold was included by ``main.py`` in plan 05-01 (one owner per wave); plan 05-05 adds
the routes. Every route depends on ``current_user`` through the router-level dependency;
``Cache-Control: no-store`` on ``/api`` and the Origin check on mutations come from the
middleware. The two downloads are attachments named by the server's UTC date and carry text
only: no secret, no audio byte.
"""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import current_user
from app.config import Settings, get_settings
from app.db import get_db
from app.models import User
from app.privacy import service

router = APIRouter(prefix="/api/data", dependencies=[Depends(current_user)], tags=["privacy"])


class EraseRequest(BaseModel):
    """``POST /api/data/erase``: the word the patient typed (D-06). The service compares it to
    ``ERASE_WORD``; a missing, empty or over-long value is a plain validation error."""

    confirm: str = Field(min_length=1, max_length=16)


def _attachment(content: str, media_type: str, kind: service.ExportKind) -> Response:
    filename = service.export_filename(kind, service.utc_today())
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("")
def get_summary(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> service.DataSummary:
    """The counts behind the audio notice and the erase dialog (R-14): notes, kept audio files,
    tags, sessions, commitments and the links still active."""
    return service.summary(db, user)


@router.get("/export.json")
def export_json(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """The complete JSON export as an attachment (D-05): UTF-8, ``no-store``, text only."""
    document = service.export_json(db, user)
    return _attachment(
        json.dumps(document, ensure_ascii=False, indent=2),
        "application/json; charset=utf-8",
        "json",
    )


@router.get("/export.md")
def export_markdown(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """The complete Markdown export as an attachment (D-05): readable, UTF-8, ``no-store``,
    text only — the originals kept as quoted blocks, no audio byte."""
    return _attachment(service.export_markdown(db, user), "text/markdown; charset=utf-8", "md")


@router.post("/erase", status_code=status.HTTP_204_NO_CONTENT)
def erase(
    payload: EraseRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """`Apagar todos os meus dados` (D-06): every note, original, tag, connection, session,
    commitment, shared link and encrypted audio file goes — the account and the passkeys stay.
    422 ``confirm_mismatch`` unless the body carries exactly ``APAGAR``; 204 when done."""
    service.erase(db, settings, user, payload.confirm)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
