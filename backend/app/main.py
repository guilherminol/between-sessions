"""Application factory: routers, middleware, migrations and the SPA mount.

One process serves ``/api/*`` and the built SPA. uvicorn runs with
``--proxy-headers --forwarded-allow-ips 127.0.0.1`` so forwarded headers are
trusted only from the local TLS proxy.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy.exc import SQLAlchemyError

from app import health
from app.ai import router as ai_router
from app.ai.guardrails import AIOutputRefused
from app.appointments import router as appointments
from app.auth import router as auth_router
from app.auth.origin import OriginCheckMiddleware
from app.config import Settings, get_settings
from app.connections import router as connections
from app.db import engine_factory, make_session_factory, run_migrations
from app.notes import router as notes_router
from app.privacy import router as privacy_router
from app.security_headers import SecurityHeadersMiddleware
from app.share import public_router
from app.share import router as share_router
from app.share.logging_filter import install_access_log_filter
from app.spa import mount_spa
from app.stt import router as stt_router
from app.tags import router as tags_router

logger = logging.getLogger("between_sessions")

# The uvicorn access log stays on (the owner reads it); the share token in ``/s/<token>`` never
# reaches it (D-13). Installed at import, so no request is logged before the filter is in place.
install_access_log_filter()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = engine_factory(settings.db_path, settings.db_key)
    session_factory = make_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.db_error = False
        try:
            run_migrations(settings)
        except SQLAlchemyError as exc:
            # Never log the key; a wrong DB_KEY surfaces as "file is not a database".
            logger.error(
                "Database migration failed (%s); /api/health will report db=error",
                type(exc).__name__,
            )
            app.state.db_error = True
        else:
            # Encrypted audio consistency: drop *.bin files without a ready row (D-02, T-02-04).
            from sqlalchemy.orm import Session as OrmSession

            from app.audio.store import AudioStore

            with OrmSession(engine) as sweep_session:
                removed = AudioStore(settings).sweep_orphans(sweep_session)
                sweep_session.commit()
            if removed:
                logger.info("audio orphan sweep removed %d file(s)", removed)
        yield
        engine.dispose()

    app = FastAPI(
        title=settings.app_name,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.settings = settings
    app.state.db_error = False

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(OriginCheckMiddleware, allowed_origins=settings.allowed_origins)
    app.include_router(health.router)
    app.include_router(auth_router.router)
    app.include_router(notes_router.router)
    app.include_router(connections.router)
    app.include_router(appointments.router)
    app.include_router(appointments.commitments_router)
    app.include_router(tags_router.router)
    app.include_router(stt_router.router)
    app.include_router(ai_router.router)
    # A twice-refused AI output answers 422 ai_output_refused; the output itself is never shown.
    app.add_exception_handler(AIOutputRefused, ai_router.ai_output_refused_handler)
    # Phase 5: the private share API, then the privacy scaffold plan 05-05 fills, then the public
    # share page (/s/{token}) — the only routes without a session, mounted before the SPA so a
    # link never receives the app shell.
    app.include_router(share_router.router)
    app.include_router(privacy_router.router)
    app.include_router(public_router.router)

    mount_spa(app, settings.static_dir)
    return app


app = create_app()
