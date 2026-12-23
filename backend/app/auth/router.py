"""Access API: owner bootstrap, password login, passkeys, session and credential management.

Every response is `Cache-Control: no-store` (the security headers middleware covers /api).
Secrets (passwords, tokens, keys, challenges) never appear in responses or logs.
"""

from __future__ import annotations

import base64
import hmac
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import webauthn
from app.auth.dependencies import current_user, optional_user
from app.auth.passwords import DUMMY_HASH, hash_password, needs_rehash, verify_password
from app.auth.rate_limit import login_limiter
from app.auth.sessions import COOKIE_NAME, SessionService, get_session_service, hash_token
from app.config import Settings, get_settings
from app.db import get_db
from app.models import Credential, User, WebauthnChallenge

router = APIRouter(prefix="/api/auth", tags=["auth"])

logger = logging.getLogger("between_sessions.auth")

CHALLENGE_COOKIE = "wu_challenge"
CHALLENGE_TTL_SECONDS = 5 * 60
MIN_PASSWORD = 10
MAX_PASSWORD = 200
WRONG_PASSWORD = "Senha incorreta."
PASSKEY_FAILED = "passkey verification failed"


# --- request / response models -------------------------------------------------


class SetupRequest(BaseModel):
    setup_secret: str = Field(min_length=1)
    password: str = Field(min_length=MIN_PASSWORD, max_length=MAX_PASSWORD)


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=MAX_PASSWORD)


class PasswordRequest(BaseModel):
    current: str = Field(min_length=1, max_length=MAX_PASSWORD)
    new: str = Field(min_length=MIN_PASSWORD, max_length=MAX_PASSWORD)


class LogoutRequest(BaseModel):
    all: bool = False


class AuthStatus(BaseModel):
    setup_required: bool
    has_password: bool
    has_passkey: bool
    authenticated: bool


class CredentialRead(BaseModel):
    id: int
    name: str
    created_at: datetime


class OkResponse(BaseModel):
    ok: Literal[True] = True


# --- helpers --------------------------------------------------------------------


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def get_owner(db: Session) -> User | None:
    return db.scalars(select(User).order_by(User.id)).first()


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _issue_challenge(db: Session, kind: str, user: User, challenge: bytes) -> str:
    """Stores a single-use challenge and returns the opaque token the browser will hold."""
    token = secrets.token_urlsafe(32)
    db.add(
        WebauthnChallenge(
            token_hash=hash_token(token),
            kind=kind,
            user_id=user.id,
            challenge=challenge,
            expires_at=_utcnow() + timedelta(seconds=CHALLENGE_TTL_SECONDS),
        )
    )
    db.flush()
    return token


def _options_response(options_json: str, token: str, settings: Settings) -> Response:
    response = Response(content=options_json, media_type="application/json")
    response.set_cookie(
        key=CHALLENGE_COOKIE,
        value=token,
        max_age=CHALLENGE_TTL_SECONDS,
        path="/api/auth/webauthn",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return response


def _consume_challenge(db: Session, request: Request, kind: str) -> tuple[bytes, User] | None:
    token = request.cookies.get(CHALLENGE_COOKIE)
    if not token:
        return None
    row = db.scalars(
        select(WebauthnChallenge).where(WebauthnChallenge.token_hash == hash_token(token))
    ).first()
    if row is None or row.kind != kind or row.expires_at <= _utcnow():
        if row is not None:
            db.delete(row)
            db.flush()
        return None
    challenge = bytes(row.challenge)
    user = db.get(User, row.user_id)
    db.delete(row)  # single use
    db.flush()
    if user is None:
        return None
    return challenge, user


def _clear_challenge_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=CHALLENGE_COOKIE,
        path="/api/auth/webauthn",
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )


def _b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _next_credential_name(db: Session, user: User) -> str:
    count = len(db.scalars(select(Credential).where(Credential.user_id == user.id)).all())
    return f"Passkey {count + 1}"


# --- status / bootstrap / session -------------------------------------------------


@router.get("/status", response_model=AuthStatus)
def auth_status(
    user: User | None = Depends(optional_user), db: Session = Depends(get_db)
) -> AuthStatus:
    owner = get_owner(db)
    has_passkey = False
    if owner is not None:
        has_passkey = (
            db.scalars(select(Credential).where(Credential.user_id == owner.id)).first() is not None
        )
    return AuthStatus(
        setup_required=owner is None,
        has_password=owner is not None and owner.password_hash != "!",
        has_passkey=has_passkey,
        authenticated=user is not None,
    )


@router.post("/setup", status_code=status.HTTP_201_CREATED, response_model=OkResponse)
def setup(
    payload: SetupRequest,
    response: Response,
    settings: Settings = Depends(get_settings),
    service: SessionService = Depends(get_session_service),
    db: Session = Depends(get_db),
) -> OkResponse:
    if not hmac.compare_digest(payload.setup_secret, settings.setup_secret):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "setup not allowed")
    if get_owner(db) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "owner already exists")
    owner = User(
        username="owner",
        password_hash=hash_password(payload.password),
        webauthn_user_id=secrets.token_bytes(32),
    )
    db.add(owner)
    db.flush()
    service.set_cookie(response, service.create(owner))
    return OkResponse()


@router.post("/login", response_model=OkResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    service: SessionService = Depends(get_session_service),
    db: Session = Depends(get_db),
) -> OkResponse | JSONResponse:
    ip = client_ip(request)
    wait = login_limiter.blocked_for(ip)
    if wait:
        return JSONResponse(
            {"detail": "too many attempts"},
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(wait)},
        )
    owner = get_owner(db)
    stored = owner.password_hash if owner is not None else DUMMY_HASH
    if not verify_password(stored, payload.password):
        login_limiter.record_failure(ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, WRONG_PASSWORD)
    assert owner is not None
    login_limiter.reset(ip)
    if needs_rehash(owner.password_hash):
        owner.password_hash = hash_password(payload.password)
    service.set_cookie(response, service.create(owner))  # rotated on every login
    return OkResponse()


@router.post("/logout", response_model=OkResponse)
def logout(
    payload: LogoutRequest,
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
    service: SessionService = Depends(get_session_service),
    db: Session = Depends(get_db),
) -> OkResponse:
    token = request.cookies.get(COOKIE_NAME)
    if token:
        user = service.resolve(token)
        if payload.all and user is not None:
            service.revoke_all(user)
        else:
            service.revoke(token)
    response.delete_cookie(
        key=COOKIE_NAME, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax"
    )
    _clear_challenge_cookie(response, settings)
    return OkResponse()


@router.post("/password", response_model=OkResponse)
def change_password(
    payload: PasswordRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> OkResponse:
    if not verify_password(user.password_hash, payload.current):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, WRONG_PASSWORD)
    # D-04: the database key is untouched, so every note stays readable.
    user.password_hash = hash_password(payload.new)
    db.flush()
    return OkResponse()


# --- credentials (Ajustes) ----------------------------------------------------------


@router.get("/credentials", response_model=list[CredentialRead])
def list_credentials(
    user: User = Depends(current_user), db: Session = Depends(get_db)
) -> list[CredentialRead]:
    rows = db.scalars(
        select(Credential).where(Credential.user_id == user.id).order_by(Credential.id)
    ).all()
    return [CredentialRead(id=c.id, name=c.name, created_at=c.created_at) for c in rows]


@router.delete("/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_credential(
    credential_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> None:
    row = db.scalars(
        select(Credential).where(Credential.id == credential_id, Credential.user_id == user.id)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "credential not found")
    db.delete(row)
    db.flush()


# --- WebAuthn ceremonies ------------------------------------------------------------


@router.post("/webauthn/register/options")
def register_options(
    user: User = Depends(current_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> Response:
    credentials = list(db.scalars(select(Credential).where(Credential.user_id == user.id)).all())
    options_json, challenge = webauthn.registration_options(user, credentials, settings)
    return _options_response(
        options_json, _issue_challenge(db, "register", user, challenge), settings
    )


@router.post("/webauthn/register/verify", response_model=OkResponse)
def register_verify(
    payload: dict[str, Any],
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> OkResponse:
    consumed = _consume_challenge(db, request, "register")
    if consumed is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, PASSKEY_FAILED)
    challenge, _owner = consumed
    try:
        verification = webauthn.verify_registration(payload, challenge, settings)
    except webauthn.InvalidRegistrationResponse as exc:
        logger.warning("WebAuthn registration verification failed: %s", exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, PASSKEY_FAILED) from exc
    transports = payload.get("response", {}).get("transports", [])
    db.add(
        Credential(
            user_id=user.id,
            credential_id=bytes(verification.credential_id),
            public_key=bytes(verification.credential_public_key),
            sign_count=int(verification.sign_count),
            transports=",".join(str(t) for t in transports)
            if isinstance(transports, list)
            else None,
            name=_next_credential_name(db, user),
        )
    )
    db.flush()
    _clear_challenge_cookie(response, settings)
    return OkResponse()


@router.post("/webauthn/authenticate/options")
def authenticate_options(
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> Response:
    owner = get_owner(db)
    if (
        owner is None
        or not db.scalars(select(Credential).where(Credential.user_id == owner.id)).first()
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, PASSKEY_FAILED)
    options_json, challenge = webauthn.authentication_options(settings)
    return _options_response(
        options_json, _issue_challenge(db, "authenticate", owner, challenge), settings
    )


@router.post("/webauthn/authenticate/verify", response_model=OkResponse)
def authenticate_verify(
    payload: dict[str, Any],
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
    service: SessionService = Depends(get_session_service),
    db: Session = Depends(get_db),
) -> OkResponse:
    consumed = _consume_challenge(db, request, "authenticate")
    if consumed is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, PASSKEY_FAILED)
    challenge, owner = consumed
    raw_id = payload.get("rawId") or payload.get("id")
    if not isinstance(raw_id, str):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, PASSKEY_FAILED)
    credential = db.scalars(
        select(Credential).where(
            Credential.user_id == owner.id, Credential.credential_id == _b64url_decode(raw_id)
        )
    ).first()
    if credential is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, PASSKEY_FAILED)
    try:
        credential.sign_count = webauthn.verify_authentication(
            payload, challenge, credential, settings
        )
    except (webauthn.InvalidAuthenticationResponse, webauthn.CloneDetected, ValueError) as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, PASSKEY_FAILED) from exc
    db.flush()
    _clear_challenge_cookie(response, settings)
    service.set_cookie(response, service.create(owner))
    return OkResponse()
