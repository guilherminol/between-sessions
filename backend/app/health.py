"""Health probe: process is up and the encrypted database opens."""

from __future__ import annotations

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse, Response

from app.db import check_connection
from app.schemas import HealthResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
@router.head("/health", include_in_schema=False)
def health(request: Request) -> Response:
    engine = request.app.state.engine
    if check_connection(engine) is None:
        # A wrong DB_KEY (or a damaged file) must never serve data: report, do not exit.
        return JSONResponse(
            {"status": "error", "db": "error"}, status_code=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    return JSONResponse(HealthResponse(status="ok", db="ok").model_dump())
