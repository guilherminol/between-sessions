"""ACC-01 / PRV-03: opaque server-side sessions — logout revokes, replay 401, expiry."""

from __future__ import annotations

from datetime import datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Session as SessionRow
from app.models import User
from tests.conftest import OWNER_PASSWORD


def test_logout_clears_cookie_and_revokes_session(client: TestClient) -> None:
    token = client.cookies.get("session")
    assert token
    res = client.post("/api/auth/logout", json={})
    assert res.status_code == 200
    assert 'session=""' in res.headers["set-cookie"]
    assert client.get("/api/notes").status_code == 401
    # Replaying the old token is refused.
    client.cookies.set("session", token)
    assert client.get("/api/notes").status_code == 401
    assert client.get("/api/auth/status").json()["authenticated"] is False


def test_expired_token_is_rejected(client: TestClient, db_session: Session) -> None:
    assert client.get("/api/notes").status_code == 200
    rows = db_session.scalars(select(SessionRow)).all()
    assert rows
    for row in rows:
        row.expires_at = datetime.utcnow() - timedelta(seconds=1)
    db_session.commit()
    assert client.get("/api/notes").status_code == 401


def test_logout_all_revokes_every_session(client: TestClient, settings: object) -> None:
    from app.main import create_app as _create_app  # local import to build a second client

    other: TestClient = TestClient(_create_app(settings))  # type: ignore[arg-type]
    with other:
        assert other.post("/api/auth/login", json={"password": OWNER_PASSWORD}).status_code == 200
        assert other.get("/api/notes").status_code == 200
        assert other.post("/api/auth/logout", json={"all": True}).status_code == 200
        assert other.get("/api/notes").status_code == 401
        # The first client's session was revoked too.
    assert client.get("/api/notes").status_code == 401


def test_session_rows_store_only_hashes(client: TestClient, db_session: Session) -> None:
    token = client.cookies.get("session")
    assert token
    row = db_session.scalars(select(SessionRow)).first()
    assert row is not None and row.token_hash != token and len(row.token_hash) == 64
    user = db_session.scalars(select(User)).first()
    assert user is not None and user.password_hash.startswith("$argon2id$")
