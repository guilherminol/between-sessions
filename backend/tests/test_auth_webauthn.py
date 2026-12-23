"""ACC-01: WebAuthn ceremonies — options shape, single-use challenge, verification wiring."""

from __future__ import annotations

import base64
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import webauthn
from app.models import Credential, WebauthnChallenge
from tests.conftest import OWNER_PASSWORD


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


@pytest.fixture
def captured(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """Captures the keyword arguments the library verification is called with."""
    calls: dict[str, Any] = {}

    def fake_verify_registration(**kwargs: Any) -> Any:
        calls["registration"] = kwargs
        return SimpleNamespace(
            credential_id=b"cred-1",
            credential_public_key=b"pk-1",
            sign_count=0,
            aaguid=b"\x00" * 16,
            credential_device_type="singleDevice",
            credential_backed_up=False,
        )

    def fake_verify_authentication(**kwargs: Any) -> Any:
        calls["authentication"] = kwargs
        return SimpleNamespace(new_sign_count=(calls.setdefault("new_sign_count", 7)))

    monkeypatch.setattr(webauthn, "verify_registration_response", fake_verify_registration)
    monkeypatch.setattr(webauthn, "verify_authentication_response", fake_verify_authentication)
    return calls


def test_register_options_require_platform_resident_key_and_uv(
    client: TestClient, settings: Any
) -> None:
    res = client.post("/api/auth/webauthn/register/options")
    assert res.status_code == 200
    options = res.json()
    assert options["rp"]["id"] == settings.rp_id
    assert options["authenticatorSelection"]["residentKey"] == "required"
    assert options["authenticatorSelection"]["userVerification"] == "required"
    assert options["authenticatorSelection"]["authenticatorAttachment"] == "platform"
    raw = options["user"]["id"]
    user_handle = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    assert len(user_handle) == 32
    assert options["user"]["name"] == "owner"
    assert options["excludeCredentials"] == []
    assert "wu_challenge" in res.cookies
    cookie = res.headers["set-cookie"]
    assert "HttpOnly" in cookie and "Path=/api/auth/webauthn" in cookie


def test_register_options_require_a_session(client_no_user: TestClient) -> None:
    assert client_no_user.post("/api/auth/webauthn/register/options").status_code == 401


def test_register_verify_stores_credential_and_uses_settings(
    client: TestClient, db_session: Session, settings: Any, captured: dict[str, Any]
) -> None:
    client.post("/api/auth/webauthn/register/options")
    payload = {
        "id": _b64url(b"cred-1"),
        "rawId": _b64url(b"cred-1"),
        "response": {"transports": ["internal"]},
    }
    res = client.post("/api/auth/webauthn/register/verify", json=payload)
    assert res.status_code == 200, res.text
    kwargs = captured["registration"]
    assert kwargs["expected_origin"] == settings.app_origin
    assert kwargs["expected_rp_id"] == settings.rp_id
    assert kwargs["require_user_verification"] is True
    assert (
        isinstance(kwargs["expected_challenge"], bytes) and len(kwargs["expected_challenge"]) == 32
    )

    stored = db_session.scalars(select(Credential)).first()
    assert stored is not None
    assert bytes(stored.credential_id) == b"cred-1" and bytes(stored.public_key) == b"pk-1"
    assert stored.sign_count == 0 and stored.name == "Passkey 1"
    assert "wu_challenge" not in client.cookies
    listed = client.get("/api/auth/credentials").json()
    assert [c["name"] for c in listed] == ["Passkey 1"]
    assert client.get("/api/auth/status").json()["has_passkey"] is True


def test_challenge_is_single_use(
    client: TestClient, db_session: Session, captured: dict[str, Any]
) -> None:
    client.post("/api/auth/webauthn/register/options")
    assert db_session.scalars(select(WebauthnChallenge)).first() is not None
    payload = {"id": _b64url(b"cred-1"), "rawId": _b64url(b"cred-1"), "response": {}}
    assert client.post("/api/auth/webauthn/register/verify", json=payload).status_code == 200
    assert db_session.scalars(select(WebauthnChallenge)).first() is None
    # Replaying the ceremony has no challenge left: refused before any verification.
    captured["registration"] = None
    assert client.post("/api/auth/webauthn/register/verify", json=payload).status_code == 400
    assert captured["registration"] is None


def test_register_verify_maps_library_errors_to_400(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    client.post("/api/auth/webauthn/register/options")

    def boom(**kwargs: Any) -> Any:
        raise webauthn.InvalidRegistrationResponse("bad attestation")

    monkeypatch.setattr(webauthn, "verify_registration_response", boom)
    res = client.post(
        "/api/auth/webauthn/register/verify", json={"id": "x", "rawId": "x", "response": {}}
    )
    assert res.status_code == 400
    assert "bad attestation" not in res.text  # generic copy only


def _register(client: TestClient) -> None:
    client.post("/api/auth/webauthn/register/options")
    client.post(
        "/api/auth/webauthn/register/verify",
        json={
            "id": _b64url(b"cred-1"),
            "rawId": _b64url(b"cred-1"),
            "response": {"transports": ["internal"]},
        },
    ).raise_for_status()


def test_authenticate_options_use_discoverable_credentials(
    client: TestClient, settings: Any, captured: dict[str, Any]
) -> None:
    assert (
        client.post("/api/auth/webauthn/authenticate/options").status_code == 404
    )  # no passkey yet
    _register(client)
    client.cookies.clear()  # login flow is anonymous
    res = client.post("/api/auth/webauthn/authenticate/options")
    assert res.status_code == 200
    options = res.json()
    assert options["rpId"] == settings.rp_id
    assert options["allowCredentials"] == []
    assert options["userVerification"] == "required"
    assert "wu_challenge" in res.cookies


def test_authenticate_verify_sets_session_and_updates_sign_count(
    client: TestClient, db_session: Session, settings: Any, captured: dict[str, Any]
) -> None:
    _register(client)
    client.cookies.clear()
    client.post("/api/auth/webauthn/authenticate/options")
    payload = {"id": _b64url(b"cred-1"), "rawId": _b64url(b"cred-1"), "response": {}}
    res = client.post("/api/auth/webauthn/authenticate/verify", json=payload)
    assert res.status_code == 200, res.text
    kwargs = captured["authentication"]
    assert kwargs["expected_origin"] == settings.app_origin
    assert kwargs["expected_rp_id"] == settings.rp_id
    assert kwargs["require_user_verification"] is True
    assert kwargs["credential_public_key"] == b"pk-1"
    stored = db_session.scalars(select(Credential)).first()
    assert stored is not None and stored.sign_count == 7
    assert "session" in client.cookies
    assert client.get("/api/notes").status_code == 200


def test_clone_detection_rejects_non_advancing_counter(
    client: TestClient, db_session: Session, captured: dict[str, Any]
) -> None:
    _register(client)
    stored = db_session.scalars(select(Credential)).first()
    assert stored is not None
    stored.sign_count = 7  # the next assertion would have to beat this
    db_session.commit()
    client.cookies.clear()
    client.post("/api/auth/webauthn/authenticate/options")
    captured["new_sign_count"] = 7  # replayed signature counter
    res = client.post(
        "/api/auth/webauthn/authenticate/verify",
        json={"id": _b64url(b"cred-1"), "rawId": _b64url(b"cred-1"), "response": {}},
    )
    assert res.status_code == 401
    assert "session" not in client.cookies


def test_remove_credential(client: TestClient, captured: dict[str, Any]) -> None:
    _register(client)
    cred = client.get("/api/auth/credentials").json()[0]
    assert client.delete(f"/api/auth/credentials/{cred['id']}").status_code == 204
    assert client.get("/api/auth/credentials").json() == []
    assert client.get("/api/auth/status").json()["has_password"] is True  # password stays
    assert client.delete(f"/api/auth/credentials/{cred['id']}").status_code == 404


def test_password_login_still_works_alongside_passkeys(
    client: TestClient, captured: dict[str, Any]
) -> None:
    _register(client)
    client.cookies.clear()
    assert client.post("/api/auth/login", json={"password": OWNER_PASSWORD}).status_code == 200
