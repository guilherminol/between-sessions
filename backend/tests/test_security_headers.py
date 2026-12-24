"""PRV-03: security headers on every response, no-store on /api."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.security_headers import CSP

EXPECTED_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; "
    "worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)


def test_csp_is_exact_and_strict(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.headers["content-security-policy"] == EXPECTED_CSP == CSP
    script_src = res.headers["content-security-policy"].split("script-src")[1].split(";")[0]
    assert "unsafe-inline" not in script_src


def test_csp_lets_the_kept_audio_player_load_its_blob_url(client: TestClient) -> None:
    """Phase 3 real-phone finding: `<audio src="blob:…">` fell under `default-src 'self'` and was
    refused. `media-src` must allow the same origin and blob URLs, and nothing else may widen."""
    res = client.get("/api/notes")
    csp = res.headers["content-security-policy"]
    assert "media-src 'self' blob:;" in csp
    media_src = csp.split("media-src")[1].split(";")[0]
    assert media_src.split() == ["'self'", "blob:"]  # no http:, https: or * sneaks in
    # Every other directive stays as strict as before.
    assert "default-src 'self';" in csp
    assert "script-src 'self';" in csp
    assert "connect-src 'self';" in csp
    assert "frame-ancestors 'none';" in csp
    assert res.headers["cache-control"] == "no-store"  # the audio route answer stays uncached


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
