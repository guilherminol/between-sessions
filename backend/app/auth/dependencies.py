"""``current_user``: the dependency every notes route depends on.

Resolves the opaque ``session`` cookie against the server-side session table
(ACC-01). Without a valid session every protected route answers 401.
"""

from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status

from app.auth.sessions import SessionService, get_session_service
from app.models import User


def resolve_user(request: Request, service: SessionService) -> User | None:
    token = request.cookies.get("session")
    if not token:
        return None
    return service.resolve(token)


def current_user(request: Request, service: SessionService = Depends(get_session_service)) -> User:
    user = resolve_user(request, service)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "not authenticated")
    return user


def optional_user(
    request: Request, service: SessionService = Depends(get_session_service)
) -> User | None:
    return resolve_user(request, service)
