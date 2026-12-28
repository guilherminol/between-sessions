"""Origin check on mutating methods (CSRF defense next to SameSite=Lax cookies)."""

from __future__ import annotations

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

MUTATING = {"POST", "PUT", "PATCH", "DELETE"}


class OriginCheckMiddleware:
    def __init__(self, app: ASGIApp, allowed_origins: tuple[str, ...]) -> None:
        self.app = app
        self.allowed = set(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope.get("method") in MUTATING:
            headers = scope.get("headers") or []
            origin = next((v.decode("latin-1") for k, v in headers if k == b"origin"), None)
            fetch_site = next(
                (v.decode("latin-1") for k, v in headers if k == b"sec-fetch-site"), None
            )
            # A page served with `Referrer-Policy: no-referrer` (the public therapist page) makes
            # the browser serialize `Origin` as `null` on a form POST (Fetch, "append a request
            # Origin header"). The browser's own Fetch Metadata — not scriptable — still attests
            # the request is same-origin; every other `null` stays refused.
            null_origin_attested = origin == "null" and fetch_site == "same-origin"
            if (
                origin is not None and origin not in self.allowed and not null_origin_attested
            ) or fetch_site == "cross-site":
                response = JSONResponse({"detail": "origin not allowed"}, status_code=403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
