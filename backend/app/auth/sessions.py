"""Opaque server-side sessions: a 256-bit random token in an HttpOnly cookie.

Only the SHA-256 of the token is stored (in the encrypted database). A token is
rotated on every login, expires server-side after ``session_ttl_seconds`` and
can be revoked individually (logout) or all at once (Ajustes).
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import Depends, Request, Response
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.db import get_db
from app.models import Session as SessionRow
from app.models import User

COOKIE_NAME = "session"


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class SessionService:
    def __init__(self, db: Session, settings: Settings) -> None:
        self.db = db
        self.settings = settings

    def create(self, user: User, ttl_seconds: int | None = None) -> str:
        token = secrets.token_urlsafe(32)  # 256 bits
        ttl = ttl_seconds if ttl_seconds is not None else self.settings.session_ttl_seconds
        row = SessionRow(
            token_hash=hash_token(token),
            user_id=user.id,
            expires_at=_utcnow() + timedelta(seconds=ttl),
        )
        self.db.add(row)
        self.db.flush()
        return token

    def resolve(self, token: str) -> User | None:
        row = self.db.scalars(
            select(SessionRow).where(SessionRow.token_hash == hash_token(token))
        ).first()
        if row is None or row.expires_at <= _utcnow():
            return None
        return self.db.get(User, row.user_id)

    def revoke(self, token: str) -> None:
        self.db.execute(delete(SessionRow).where(SessionRow.token_hash == hash_token(token)))

    def revoke_all(self, user: User) -> int:
        rows = self.db.scalars(select(SessionRow).where(SessionRow.user_id == user.id)).all()
        for row in rows:
            self.db.delete(row)
        return len(rows)

    def set_challenge(self, token: str, challenge: bytes) -> None:
        self.db.execute(
            update(SessionRow)
            .where(SessionRow.token_hash == hash_token(token))
            .values(challenge=challenge)
        )

    def pop_challenge(self, token: str) -> bytes | None:
        row = self.db.scalars(
            select(SessionRow).where(SessionRow.token_hash == hash_token(token))
        ).first()
        if row is None or row.challenge is None:
            return None
        self.db.execute(
            update(SessionRow)
            .where(SessionRow.token_hash == hash_token(token))
            .values(challenge=None)
        )
        self.db.flush()
        return bytes(row.challenge)

    # --- cookie helpers (the only place the cookie is written) ---
    def set_cookie(self, response: Response, token: str) -> None:
        response.set_cookie(
            key=COOKIE_NAME,
            value=token,
            max_age=self.settings.session_ttl_seconds,
            path="/",
            httponly=True,
            secure=self.settings.cookie_secure,
            samesite="lax",
        )

    def clear_cookie(self, response: Response) -> None:
        response.delete_cookie(
            key=COOKIE_NAME,
            path="/",
            secure=self.settings.cookie_secure,
            httponly=True,
            samesite="lax",
        )


def get_session_service(
    request: Request,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> SessionService:
    return SessionService(db, settings)
