"""Per-IP request budget of the public share routes: 30 requests / minute, in memory (R-8).

The public page is the only route anybody can hit without a session, so its namespace gets a
throttle against token guessing and flooding: every request to ``/s/*`` — the gate, the open,
an unknown token — counts against its client IP, and the 31st within a minute answers 429.
The existing ``RateLimiter`` (the login one) does the bookkeeping; the key is the client
address uvicorn derives from the trusted local proxy (``--proxy-headers``), never a header read
here. Like the login throttle this is process memory: no service, no table (D-12).
"""

from __future__ import annotations

from fastapi import HTTPException, Request, status

from app.auth.rate_limit import RateLimiter
from app.config import get_settings
from app.share.pages import PUBLIC_HEADERS

DEFAULT_RATE_LIMIT_PER_MINUTE = 30
WINDOW_SECONDS = 60
TOO_MANY_REQUESTS = "too_many_requests"
#: The process-wide limiter of the public routes; tests clear it through an autouse fixture.
public_limiter = RateLimiter(
    max_attempts=DEFAULT_RATE_LIMIT_PER_MINUTE, window_seconds=WINDOW_SECONDS
)


def check_public_rate_limit(request: Request, limiter: RateLimiter | None = None) -> None:
    """Count one public request against its client IP; past the minute budget, raise 429.

    Every request counts (a successful one too): the budget limits requests, not failures.
    ``SHARE_RATE_LIMIT_PER_MINUTE`` (default 30) is read lazily, so importing this module
    never needs a configured environment. The refusal is itself a public answer — uncached,
    never indexed — and carries ``Retry-After``.
    """
    limiter = limiter or public_limiter
    budget = get_settings().share_rate_limit_per_minute or DEFAULT_RATE_LIMIT_PER_MINUTE
    if limiter.max_attempts != budget:
        limiter.max_attempts = budget
    ip = request.client.host if request.client else "unknown"
    wait = limiter.blocked_for(ip)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            TOO_MANY_REQUESTS,
            headers={"Retry-After": str(wait), **PUBLIC_HEADERS},
        )
    limiter.record_failure(ip)
