"""``current_user``: the dependency every notes route depends on.

Skeleton version (plan 01-01): in ``ENV=development`` it resolves the fixed
development owner so the tracer can run before access control exists; in any
other environment it refuses with 503 until plan 01-02 installs the real
session check.
"""

from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_db
from app.models import User

DEVELOPMENT_USERNAME = "owner"


def _development_owner(db: Session) -> User:
    user = db.scalars(select(User).where(User.username == DEVELOPMENT_USERNAME)).first()
    if user is None:
        user = User(username=DEVELOPMENT_USERNAME, password_hash="!")
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def current_user(
    request: Request,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User:
    if settings.env == "development":
        return _development_owner(db)
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "auth not configured")
