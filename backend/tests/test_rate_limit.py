"""ACC-01: login rate limit (5/min per IP with backoff) and the Origin check (CSRF)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import OWNER_PASSWORD


def test_sixth_attempt_in_a_minute_is_429_with_retry_after(client: TestClient) -> None:
    client.cookies.clear()
    for _ in range(5):
        assert (
            client.post("/api/auth/login", json={"password": "wrong password"}).status_code == 401
        )
    res = client.post("/api/auth/login", json={"password": "wrong password"})
    assert res.status_code == 429
    assert int(res.headers["retry-after"]) >= 1
    # Even the right password is refused while blocked.
    assert client.post("/api/auth/login", json={"password": OWNER_PASSWORD}).status_code == 429


def test_limit_is_per_ip(client: TestClient) -> None:
    client.cookies.clear()
    headers = {"x-forwarded-for": "203.0.113.5"}
    for _ in range(5):
        client.post("/api/auth/login", json={"password": "wrong password"}, headers=headers)
    assert (
        client.post(
            "/api/auth/login", json={"password": "wrong password"}, headers=headers
        ).status_code
        == 429
    )
    other = {"x-forwarded-for": "203.0.113.6"}
    assert (
        client.post(
            "/api/auth/login", json={"password": "wrong password"}, headers=other
        ).status_code
        == 401
    )
    assert (
        client.post("/api/auth/login", json={"password": OWNER_PASSWORD}, headers=other).status_code
        == 200
    )


def test_counter_resets_on_success(client: TestClient) -> None:
    client.cookies.clear()
    headers = {"x-forwarded-for": "198.51.100.7"}
    for _ in range(4):
        client.post("/api/auth/login", json={"password": "wrong password"}, headers=headers)
    assert (
        client.post(
            "/api/auth/login", json={"password": OWNER_PASSWORD}, headers=headers
        ).status_code
        == 200
    )
    for _ in range(5):
        assert (
            client.post(
                "/api/auth/login", json={"password": "wrong password"}, headers=headers
            ).status_code
            == 401
        )


def test_cross_origin_mutation_is_403(client: TestClient) -> None:
    evil = {"origin": "https://evil.example.com"}
    assert client.post("/api/auth/logout", json={}, headers=evil).status_code == 403
    assert client.post("/api/notes", json={}, headers=evil).status_code == 403
    assert client.delete("/api/auth/credentials/1", headers=evil).status_code == 403
    # Same origin (configured APP_ORIGIN) and the Vite dev server are allowed in development.
    good = {"origin": "http://127.0.0.1:8080"}
    assert client.get("/api/notes", headers=good).status_code == 200
    assert (
        client.post(
            "/api/auth/logout", json={}, headers={"origin": "http://localhost:5173"}
        ).status_code
        == 200
    )
    # GET requests are not subject to the check.
    assert client.get("/api/auth/status", headers=evil).status_code == 200
