"""Contained AI API under ``/api/ai`` (D-01…D-07): ``GET /api/ai/status``, ``POST``/``DELETE
``/api/ai/consent``, ``POST /api/ai/notes/{id}/{organize,rewrite,tags,connections,patterns,
questions}``, ``GET /api/ai/notes/{id}/patterns``, ``POST /api/ai/agenda/themes`` and — Phase 5
(D-02, D-14) — ``POST /api/ai/share/opening``.

Every route depends on ``current_user``; ``GET /status`` and ``GET …/patterns`` are the only
ones without consent. Mutations go through the Origin check middleware like every other
POST/DELETE. Routes are plain ``def`` so the blocking provider call runs in the threadpool;
``Cache-Control: no-store`` comes from ``SecurityHeadersMiddleware``. A crisis signal answers
HTTP 200 ``{"crisis": true}`` with no other key; a twice-refused output answers 422
``ai_output_refused`` (``ai_output_refused_handler``, registered in ``main.py``).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.ai import service
from app.ai.guardrails import AIOutputRefused
from app.ai.schemas import (
    ConnectionsResponse,
    CrisisResponse,
    LocalPatternsResponse,
    OpeningRequest,
    OpeningResponse,
    OrganizeRequest,
    OrganizeResponse,
    PatternsResponse,
    QuestionsResponse,
    RewriteRequest,
    RewriteResponse,
    TagsResponse,
    ThemesResponse,
)
from app.auth.dependencies import current_user
from app.config import Settings, get_settings
from app.db import get_db
from app.models import User

router = APIRouter(prefix="/api/ai", dependencies=[Depends(current_user)], tags=["ai"])

CONSENT_REQUIRED = "ai_consent_required"
OUTPUT_REFUSED = "ai_output_refused"


async def ai_output_refused_handler(request: Request, exc: Exception) -> JSONResponse:
    """422 ``ai_output_refused``: the output broke the rules twice and is never shown."""
    assert isinstance(exc, AIOutputRefused)
    return JSONResponse(
        {"detail": OUTPUT_REFUSED}, status_code=status.HTTP_422_UNPROCESSABLE_ENTITY
    )


def require_ai_consent(user: User = Depends(current_user)) -> User:
    """403 ``ai_consent_required`` while consent is null (D-06, PRV-05).

    Returns the same user row ``current_user`` resolved (FastAPI caches the dependency per
    request) so the service never re-queries; the row is re-read from the database on every
    request, so a revocation takes effect on the very next AI call.
    """
    if user.ai_consent_at is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, CONSENT_REQUIRED)
    return user


@router.get("/status")
def ai_status(
    user: User = Depends(current_user), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    ai = service.build_status(settings, user)
    payload = ai.model_dump(mode="json", exclude={"calls"})
    if ai.calls is not None:
        payload["calls"] = ai.calls  # development + fake only
    return payload


@router.post("/consent", status_code=status.HTTP_204_NO_CONTENT)
def give_consent(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """Record the highlighted LGPD consent (D-06); 204, idempotent."""
    service.give_consent(db, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/consent", status_code=status.HTTP_204_NO_CONTENT)
def revoke_consent(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """Revoke it (Ajustes › IA): the next AI call answers 403 ``ai_consent_required``."""
    service.revoke_consent(db, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- the note features (consent required) --------------------------------------------------


@router.post("/notes/{note_id}/organize", response_model=CrisisResponse | OrganizeResponse)
def organize(
    note_id: int,
    payload: OrganizeRequest,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{body}``: a comparable preview of the text; nothing is written (Aceitar PATCHes)."""
    return service.organize(settings, db, user, note_id, payload.text)


@router.post("/notes/{note_id}/rewrite", response_model=CrisisResponse | RewriteResponse)
def rewrite(
    note_id: int,
    payload: RewriteRequest,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{body}``: the same idea reformulated in the first person (✦ Reescrever); preview only —
    Aceitar PATCHes ``body`` with ``preserve_original`` so the typed note keeps its original."""
    return service.rewrite(settings, db, user, note_id, payload.text)


@router.post("/notes/{note_id}/tags", response_model=CrisisResponse | TagsResponse)
def tags(
    note_id: int,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{tags}``: ≤ 5 capitalized suggestions minus the note's own tags."""
    return service.suggest_tags(settings, db, user, note_id)


@router.post("/notes/{note_id}/connections", response_model=CrisisResponse | ConnectionsResponse)
def connections(
    note_id: int,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{suggestions: [{note_id, reason}]}`` chosen among the local candidates only."""
    return service.suggest_connections(settings, db, user, note_id)


@router.get("/notes/{note_id}/patterns", response_model=LocalPatternsResponse)
def local_patterns(
    note_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    """``{local}`` from SQL only: the radar on open, no provider call, no consent needed."""
    return {"local": [item.model_dump() for item in service.local_patterns(db, user, note_id)]}


@router.post("/notes/{note_id}/patterns", response_model=CrisisResponse | PatternsResponse)
def patterns(
    note_id: int,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{local, synth, note_ids}``: the on-demand synthesis over the local recurrences."""
    return service.synthesize_patterns(settings, db, user, note_id)


@router.post("/notes/{note_id}/questions", response_model=CrisisResponse | QuestionsResponse)
def questions(
    note_id: int,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{questions}``: 1–2 reflective questions, saved on the note (a second call overwrites)."""
    return service.ask_questions(settings, db, user, note_id)


@router.post("/agenda/themes", response_model=CrisisResponse | ThemesResponse)
def themes(
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{groups: [{title, note_ids}]}``: the current agenda read server-side, partitioned."""
    return service.group_themes(settings, db, user)


@router.post("/share/opening", response_model=CrisisResponse | OpeningResponse)
def share_opening(
    payload: OpeningRequest,
    user: User = Depends(require_ai_consent),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """``{opening}``: 2–3 first-person lines over the selected notes (✦ Sintetizar abertura,
    Phase 5 D-02). Preview text only — nothing is stored by this route."""
    return service.synthesize_opening(settings, db, user, payload)
