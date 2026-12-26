"""The public share page (``/s``): the only routes without a session (ACC-02, D-04).

``GET /s/{token}`` answers the neutral gate of a live link — built from the row's metadata,
never from the snapshot — or its expired / consumed / revoked page. The snapshot is revealed
only by ``POST /s/{token}/open``, the human click on ``Abrir resumo``, which consumes a
``single_use`` link exactly once through the guarded ``UPDATE`` of ``service.consume``. Nothing
here reads or sets a cookie or depends on ``current_user``; every answer is uncached HTML
(``Cache-Control: no-store``) that is never indexed (``X-Robots-Tag: noindex, nofollow``),
and the Origin check on the POST comes from the global middleware (a same-origin form passes,
a cross-site one is refused before anything is consumed). The catch-all answers the invalid
page so ``/s/*`` never reaches the SPA, and every request is rate limited per client IP before
anything is looked up (``rate_limit``, 30 / minute). Nothing is logged with the token or the
content (D-13): ``share_opened`` / ``share_refused`` carry ids and counts.
"""

from __future__ import annotations

import logging
from collections.abc import Callable

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Share
from app.share import pages
from app.share.documents import ShareDocument
from app.share.rate_limit import check_public_rate_limit
from app.share.service import consume, resolve

logger = logging.getLogger("between_sessions")

router = APIRouter(prefix="/s", tags=["share-public"])

#: The page of a link that exists but no longer opens; an unknown token is the invalid page.
STATE_PAGES: dict[str, Callable[[], str]] = {
    "expired": pages.expired_page,
    "consumed": pages.consumed_page,
    "revoked": pages.revoked_page,
}


def _answer(builder: Callable[[], str], status_code: int = status.HTTP_200_OK) -> Response:
    """One public answer: standalone HTML, never cached, never indexed."""
    return Response(
        builder(),
        status_code=status_code,
        media_type="text/html; charset=utf-8",
        headers=pages.PUBLIC_HEADERS,
    )


def _openable(db: Session, token: str) -> Share | Response:
    """The share behind an active link, or the page that answers anything else (D-04: a
    revoke, a consume or an expiry invalidates at once; an unknown token is a 404)."""
    resolved = resolve(db, token)
    if resolved is None:
        return _answer(pages.invalid_page, status.HTTP_404_NOT_FOUND)
    share, state = resolved
    if state != "active":
        logger.info("share_refused id=%d reason=%s", share.id, state)
        return _answer(STATE_PAGES[state])
    return share


@router.get("/{token}")
def share_gate(token: str, request: Request, db: Session = Depends(get_db)) -> Response:
    """The neutral card of a live link (no note), or the page of its state; 404 when unknown."""
    check_public_rate_limit(request)
    found = _openable(db, token)
    if isinstance(found, Response):
        return found
    return _answer(
        lambda: pages.gate_page(found.label or "", token, found.mode, created_at=found.created_at)
    )


@router.post("/{token}/open")
def open_share(token: str, request: Request, db: Session = Depends(get_db)) -> Response:
    """Reveal the frozen snapshot; a single-use link is consumed here, exactly once."""
    check_public_rate_limit(request)
    found = _openable(db, token)
    if isinstance(found, Response):
        return found
    share = found
    if share.mode == "single_use" and not consume(db, share):
        # Another tab spent the read between our lookup and the guarded UPDATE.
        return _answer(pages.consumed_page)
    document = ShareDocument.model_validate_json(share.snapshot)
    logger.info("share_opened id=%d mode=%s notes=%d", share.id, share.mode, share.note_count)
    return _answer(
        lambda: pages.open_page(document, pages.open_footer(share.mode, share.expires_at))
    )


@router.get("/{path:path}")
def unknown_link(path: str) -> Response:
    """Anything else under ``/s/`` is an invalid link — the SPA mount never sees it."""
    return _answer(pages.invalid_page, status.HTTP_404_NOT_FOUND)
