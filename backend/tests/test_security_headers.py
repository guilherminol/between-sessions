"""PRV-03: security headers on every response, no-store on /api."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.security_headers import CSP

EXPECTED_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)


def test_csp_is_exact_and_strict(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.headers["content-security-policy"] == EXPECTED_CSP == CSP
    script_src = res.headers["content-security-policy"].split("script-src")[1].split(";")[0]
    assert "unsafe-inline" not in script_src


def test_other_security_headers(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["referrer-policy"] == "no-referrer"
    assert res.headers["x-frame-options"] == "DENY"


def test_api_responses_are_never_cached(client: TestClient) -> None:
    assert client.get("/api/health").headers["cache-control"] == "no-store"
    assert client.get("/api/notes").headers["cache-control"] == "no-store"
    assert client.get("/api/unknown").headers["cache-control"] == "no-store"


def test_headers_on_non_api_responses(client: TestClient) -> None:
    res = client.get("/not-an-api-route")
    assert res.headers["content-security-policy"] == CSP
    assert "cache-control" not in res.headers or res.headers["cache-control"] != "no-store"
