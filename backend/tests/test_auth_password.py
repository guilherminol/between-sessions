"""ACC-01: owner bootstrap, Argon2id password login, generic errors, password change."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from tests.conftest import OWNER_PASSWORD, TEST_SETUP_SECRET


def _status(c: TestClient) -> dict[str, Any]:
    res = c.get("/api/auth/status")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "no-store"
    return dict(res.json())


def test_status_on_empty_database(client_no_user: TestClient) -> None:
    s = _status(client_no_user)
    assert s == {
        "setup_required": True,
        "has_password": False,
        "has_passkey": False,
        "authenticated": False,
    }
    # No registration route: everything under /api/notes refuses without a session.
    assert client_no_user.get("/api/notes").status_code == 401
    assert client_no_user.post("/api/notes", json={}).status_code == 401


def test_setup_rejects_wrong_secret(client_no_user: TestClient) -> None:
    res = client_no_user.post(
        "/api/auth/setup", json={"setup_secret": "wrong", "password": OWNER_PASSWORD}
    )
    assert res.status_code == 403
    assert _status(client_no_user)["setup_required"] is True


def test_setup_creates_owner_sets_cookie_and_disables_itself(client_no_user: TestClient) -> None:
    res = client_no_user.post(
        "/api/auth/setup", json={"setup_secret": TEST_SETUP_SECRET, "password": OWNER_PASSWORD}
    )
    assert res.status_code == 201, res.text
    cookie = res.headers["set-cookie"]
    assert (
        "session=" in cookie
        and "HttpOnly" in cookie
        and "SameSite=lax"
        or "samesite=lax" in cookie.lower()
    )
    assert "Path=/" in cookie and "Max-Age=2592000" in cookie
    assert "Secure" not in cookie  # development: plain http
    s = _status(client_no_user)
    assert s["setup_required"] is False and s["has_password"] is True and s["authenticated"] is True
    # The bootstrap is disabled once the owner exists, even with the right secret.
    again = client_no_user.post(
        "/api/auth/setup", json={"setup_secret": TEST_SETUP_SECRET, "password": OWNER_PASSWORD}
    )
    assert again.status_code == 409
    assert "password" not in res.text and TEST_SETUP_SECRET not in res.text


def test_setup_rejects_short_passwords(client_no_user: TestClient) -> None:
    res = client_no_user.post(
        "/api/auth/setup", json={"setup_secret": TEST_SETUP_SECRET, "password": "curta"}
    )
    assert res.status_code == 422


def test_production_cookie_is_secure(tmp_path: Any, production_settings: Settings) -> None:
    production_settings.db_path = str(tmp_path / "prod.db")
    app: Any = create_app(production_settings)
    with TestClient(app) as c:
        res = c.post(
            "/api/auth/setup", json={"setup_secret": TEST_SETUP_SECRET, "password": OWNER_PASSWORD}
        )
        assert res.status_code == 201
        cookie = res.headers["set-cookie"]
        assert "Secure" in cookie and "HttpOnly" in cookie
        assert production_settings.cookie_secure is True


def test_login_wrong_password_is_generic_401(client: TestClient) -> None:
    client.cookies.clear()
    res = client.post("/api/auth/login", json={"password": "definitely-wrong-password"})
    assert res.status_code == 401
    assert res.json() == {"detail": "Senha incorreta."}
    assert "passkey" not in res.text.lower()


def test_login_success_rotates_session_and_reads_notes(
    client: TestClient, client_owner: TestClient
) -> None:
    client.post(
        "/api/notes",
        json={
            "body": "nota após login",
            "client_id": "44444444-4444-4444-8444-444444444444",
            "occurred_at": "2026-12-23T10:00:00Z",
        },
    ).raise_for_status()
    old_token = client.cookies.get("session")
    client.cookies.clear()
    assert client.get("/api/notes").status_code == 401
    res = client.post("/api/auth/login", json={"password": OWNER_PASSWORD})
    assert res.status_code == 200, res.text
    new_token = client.cookies.get("session")
    assert new_token and new_token != old_token  # rotated
    assert client.get("/api/notes").status_code == 200
    assert _status(client)["authenticated"] is True


def test_login_on_empty_database_is_generic(client_no_user: TestClient) -> None:
    res = client_no_user.post("/api/auth/login", json={"password": OWNER_PASSWORD})
    assert res.status_code == 401
    assert res.json() == {"detail": "Senha incorreta."}


def test_change_password_keeps_notes_readable(client: TestClient) -> None:
    client.post(
        "/api/notes",
        json={
            "body": "nota antes da troca",
            "client_id": "55555555-5555-4555-8555-555555555555",
            "occurred_at": "2026-12-23T10:00:00Z",
        },
    ).raise_for_status()
    res = client.post(
        "/api/auth/password", json={"current": "wrong-current", "new": "another long password"}
    )
    assert res.status_code == 401
    res = client.post(
        "/api/auth/password", json={"current": OWNER_PASSWORD, "new": "another long password"}
    )
    assert res.status_code == 200, res.text
    client.cookies.clear()
    assert client.post("/api/auth/login", json={"password": OWNER_PASSWORD}).status_code == 401
    assert (
        client.post("/api/auth/login", json={"password": "another long password"}).status_code
        == 200
    )
    notes = client.get("/api/notes").json()
    assert [n["body"] for n in notes] == ["nota antes da troca"]  # DB key untouched (D-04)
