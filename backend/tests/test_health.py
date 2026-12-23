"""GET /api/health: ok with the right key, 503 db=error with a wrong one (PRV-03)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import create_app
from tests.conftest import WRONG_KEY


def test_health_ok(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "db": "ok"}


def test_health_headers(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.headers["cache-control"] == "no-store"
    assert res.headers["content-type"].startswith("application/json")


def test_wrong_key_reports_503_and_never_serves_data(
    monkeypatch: pytest.MonkeyPatch, client: TestClient, settings: Settings
) -> None:
    client.post(
        "/api/notes",
        json={
            "body": "nota privada",
            "client_id": "22222222-2222-4222-8222-222222222222",
            "occurred_at": "2026-12-23T10:00:00Z",
        },
    ).raise_for_status()
    db_path = settings.db_path
    assert Path(db_path).is_file()

    monkeypatch.setenv("DB_KEY", WRONG_KEY)
    get_settings.cache_clear()
    broken: Any = create_app(Settings())
    with TestClient(broken, raise_server_exceptions=False) as c:
        res = c.get("/api/health")
        assert res.status_code == 503
        assert res.json() == {"status": "error", "db": "error"}
        # Even with the valid session cookie nothing is read from the unreadable file.
        c.cookies.set("session", client.cookies.get("session", ""))
        notes = c.get("/api/notes")
        assert notes.status_code in (500, 503)
        assert "nota privada" not in notes.text
        assert c.get("/api/auth/credentials").status_code in (500, 503)
        # Without a cookie the gate refuses before touching the database.
        c.cookies.clear()
        assert c.get("/api/notes").status_code == 401
