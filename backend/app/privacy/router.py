"""Privacy & data API scaffold (``/api/data``): no route yet — plan 05-05 fills it.

The router is included by ``main.py`` since plan 05-01 so that file has one owner per wave.
Every route added here depends on ``current_user`` through the router-level dependency; the
Origin check on mutations and ``Cache-Control: no-store`` come from the middleware.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.auth.dependencies import current_user

router = APIRouter(prefix="/api/data", dependencies=[Depends(current_user)], tags=["privacy"])
