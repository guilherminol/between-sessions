"""Phase 4 consent and transparency (D-06, PRV-04, PRV-05): migration ``0005_contained_ai``,
``GET /api/ai/status``, consent give/revoke and the ``403 ai_consent_required`` gate on every
AI route — no provider call happens while consent is null (plan 04-01 Task 2).
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, inspect, text
from sqlalchemy.orm import Session

from alembic import command
from app import models
from app.config import Settings
from app.llm import fake_provider
from app.main import create_app
from app.models import Note, User
from tests.conftest import _setup_owner, sql_scalar

PHASE_3_HEAD = "0004_sessions_panel"
PHASE_4_HEAD = "0005_contained_ai"
PHASE_4B_HEAD = "0006_note_original_body"
PHASE_5A_HEAD = "0007_shares"

STATUS_KEYS = {"provider", "model", "local", "zdr", "consent", "stt", "calls"}


def _alembic(settings: Settings) -> Config:
    """The same configuration ``app.db.run_migrations`` builds (key through Settings)."""
    root = Path(__file__).resolve().parent.parent
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    cfg.attributes["settings"] = settings
    return cfg


def _columns(engine: Engine, table: str) -> dict[str, dict[str, object]]:
    engine.dispose()
    return {str(c["name"]): dict(c) for c in inspect(engine).get_columns(table)}


def _trigger_names(engine: Engine) -> set[str]:
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'trigger'")).all()
    return {str(r[0]) for r in rows}


def _post(client: TestClient, body: str = "Nota de teste", tags: list[str] | None = None) -> int:
    payload: dict[str, object] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": "2026-12-23T10:00:00Z",
    }
    if tags is not None:
        payload["tags"] = tags
    res = client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return int(res.json()["id"])


FEATURE_ROUTES: list[tuple[str, str, dict[str, Any]]] = [
    ("POST", "/api/ai/notes/{id}/organize", {"text": "um texto"}),
    ("POST", "/api/ai/notes/{id}/rewrite", {"text": "um texto"}),
    ("POST", "/api/ai/notes/{id}/tags", {}),
    ("POST", "/api/ai/notes/{id}/connections", {}),
    ("POST", "/api/ai/notes/{id}/patterns", {}),
    ("POST", "/api/ai/notes/{id}/questions", {}),
    ("POST", "/api/ai/agenda/themes", {}),
]


def _feature_calls(client: TestClient, note_id: int) -> list[Any]:
    return [
        client.request(method, path.format(id=note_id), json=body)
        for method, path, body in FEATURE_ROUTES
    ]


# --- migration 0005 + models ---------------------------------------------------------------


def test_migration_0005_round_trip(
    ai_settings: Settings, raw_engine: Engine, ai_client: TestClient
) -> None:
    cfg = _alembic(ai_settings)
    # At head (the client fixture migrated the encrypted file): the three nullable columns.
    users = _columns(raw_engine, "users")
    assert users["ai_consent_at"]["nullable"] is True
    notes = _columns(raw_engine, "notes")
    assert notes["ai_questions"]["nullable"] is True
    assert notes["ai_questions_at"]["nullable"] is True
    # Populate them, plus a note with tags (a child row) to prove nothing cascades.
    note_id = _post(ai_client, "Nota que fica", tags=["ansiedade"])
    assert ai_client.post("/api/ai/consent").status_code == 204
    with ai_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        note = db.get(Note, note_id)
        assert note is not None
        note.ai_questions = '["Uma pergunta?"]'
        note.ai_questions_at = datetime(2026, 12, 24, 12, 0, 0)
        db.commit()
    assert sql_scalar(raw_engine, "SELECT count(*) FROM users WHERE ai_consent_at IS NOT NULL") == 1
    assert sql_scalar(raw_engine, f"SELECT ai_questions FROM notes WHERE id = {note_id}") == (
        '["Uma pergunta?"]'
    )
    # Downgrade to the Phase 3 head removes exactly the three columns.
    command.downgrade(cfg, PHASE_3_HEAD)
    assert "ai_consent_at" not in _columns(raw_engine, "users")
    notes = _columns(raw_engine, "notes")
    assert "ai_questions" not in notes and "ai_questions_at" not in notes
    assert "appointment_id" in notes  # the Phase 3 column stays
    # notes/users were never rebuilt: the FTS5 triggers, the row and its child rows survive.
    assert {"notes_ai", "notes_ad", "notes_au"} <= _trigger_names(raw_engine)
    assert sql_scalar(raw_engine, f"SELECT body FROM notes WHERE id = {note_id}") == "Nota que fica"
    assert sql_scalar(raw_engine, "SELECT count(*) FROM note_tags") == 1
    with raw_engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == (
            PHASE_3_HEAD
        )
    # Back to head on the same file (what a Phase 3 deployment goes through).
    command.upgrade(cfg, "head")
    assert "ai_consent_at" in _columns(raw_engine, "users")
    notes = _columns(raw_engine, "notes")
    assert "ai_questions" in notes and "ai_questions_at" in notes
    with raw_engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == (
            PHASE_5A_HEAD  # head moved on (0006 polish, Phase 5); 0005's columns are back
        )
    assert {"notes_ai", "notes_ad", "notes_au"} <= _trigger_names(raw_engine)
    # The 0005 columns are back; the later 0006 column (original_body) came back with them.
    # The ORM reads the row again (the new columns are null on the re-upgraded file).
    read = ai_client.get(f"/api/notes/{note_id}")
    assert read.status_code == 200 and read.json()["body"] == "Nota que fica"
    assert read.json()["ai_questions"] is None and read.json()["ai_questions_at"] is None
    assert [t["name"] for t in read.json()["tags"]] == ["Ansiedade"]


def test_models_map_the_new_columns() -> None:
    users = models.User.__table__.columns
    assert "ai_consent_at" in users and users["ai_consent_at"].nullable is True
    notes = models.Note.__table__.columns
    assert "ai_questions" in notes and "ai_questions_at" in notes
    assert notes["ai_questions"].nullable is True and notes["ai_questions_at"].nullable is True
    assert "appointment_id" in notes  # Phase 3 columns untouched


def test_note_read_carries_the_questions_fields() -> None:
    from app.schemas import NoteRead

    assert NoteRead.model_fields["ai_questions"].default is None
    assert NoteRead.model_fields["ai_questions_at"].default is None
    assert set(NoteRead.model_fields) >= {
        "id",
        "title",
        "body",
        "tags",
        "ai_questions",
        "ai_questions_at",
    }


# --- status: transparency without consent (PRV-04) ------------------------------------------


def test_status_without_consent(ai_client: TestClient) -> None:
    res = ai_client.get("/api/ai/status")
    assert res.status_code == 200, res.text
    assert res.headers["cache-control"] == "no-store"
    body = res.json()
    assert set(body) == STATUS_KEYS
    assert body["provider"] == "fake" and body["model"] == "fake-pt-BR"
    assert body["local"] is True and body["zdr"] is True
    assert body["consent"] == {"given": False, "at": None}
    assert body["stt"] == {"provider": "groq", "model": "whisper-large-v3-turbo", "local": False}
    assert body["calls"] == 0  # the fake exposes its counter in development (e2e of 04-05)


def test_status_reports_the_stt_provider_too(
    ai_settings: Settings, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("STT_PROVIDER", "fake")
    monkeypatch.setenv("AUDIO_DIR", str(tmp_path / "audio"))
    monkeypatch.setenv("APP_ORIGIN", "http://127.0.0.1:8080")
    from app.config import get_settings

    get_settings.cache_clear()
    try:
        with TestClient(create_app(get_settings())) as anonymous:
            _setup_owner(anonymous)
            stt = anonymous.get("/api/ai/status").json()["stt"]
            assert stt == {"provider": "fake", "model": "fake-pt-BR", "local": True}
    finally:
        get_settings.cache_clear()


def test_status_calls_field_is_absent_in_production(
    production_settings: Settings, ai_settings: Settings
) -> None:
    from app.ai import service

    status = service.build_status(production_settings, None)
    assert status.calls is None and status.provider == "groq" and status.local is False
    assert status.zdr is True and status.model == "openai/gpt-oss-120b"
    # Development + fake is the only combination that exposes the counter.
    assert service.build_status(ai_settings, None).calls == 0


# --- consent lifecycle (D-06) -------------------------------------------------------------


def test_consent_lifecycle(ai_client: TestClient) -> None:
    res = ai_client.post("/api/ai/consent")
    assert res.status_code == 204 and res.content == b""
    consent = ai_client.get("/api/ai/status").json()["consent"]
    assert consent["given"] is True
    assert consent["at"].endswith("Z")  # ISO 8601 instant, UTC
    datetime.fromisoformat(consent["at"].replace("Z", "+00:00"))
    first_at = consent["at"]
    # Giving it again is idempotent (204) and keeps a fresh timestamp or the same one.
    assert ai_client.post("/api/ai/consent").status_code == 204
    assert ai_client.get("/api/ai/status").json()["consent"]["given"] is True
    assert ai_client.get("/api/ai/status").json()["consent"]["at"] is not None
    res = ai_client.delete("/api/ai/consent")
    assert res.status_code == 204 and res.content == b""
    assert ai_client.get("/api/ai/status").json()["consent"] == {"given": False, "at": None}
    assert ai_client.delete("/api/ai/consent").status_code == 204  # revoking twice is fine
    assert first_at


def test_consent_is_recorded_on_the_user_row(ai_client: TestClient) -> None:
    assert ai_client.post("/api/ai/consent").status_code == 204
    with ai_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        user = db.query(User).one()
        assert user.ai_consent_at is not None
    assert ai_client.delete("/api/ai/consent").status_code == 204
    with ai_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        assert db.query(User).one().ai_consent_at is None


def test_consent_endpoints_refuse_a_foreign_origin(ai_client: TestClient) -> None:
    evil = {"Origin": "https://evil.example"}
    assert ai_client.post("/api/ai/consent", headers=evil).status_code == 403
    assert ai_client.delete("/api/ai/consent", headers=evil).status_code == 403
    assert ai_client.get("/api/ai/status").json()["consent"]["given"] is False
    allowed = {"Origin": "http://127.0.0.1:8080"}
    assert ai_client.post("/api/ai/consent", headers=allowed).status_code == 204


def test_ai_routes_require_a_session(ai_settings: Settings) -> None:
    with TestClient(create_app(ai_settings)) as anonymous:
        assert anonymous.get("/api/ai/status").status_code == 401
        assert anonymous.post("/api/ai/consent").status_code == 401
        assert anonymous.delete("/api/ai/consent").status_code == 401
        for method, path, body in FEATURE_ROUTES:
            res = anonymous.request(method, path.format(id=1), json=body)
            assert res.status_code == 401, path
    assert fake_provider.call_count() == 0


# --- the 403 gate on every AI route (PRV-05) ------------------------------------------------


def test_feature_routes_are_gated_by_consent(ai_client: TestClient) -> None:
    # Two notes sharing a tag: every feature then has something to send (candidates, recurrences).
    note_id = _post(ai_client, tags=["ansiedade"])
    _post(ai_client, "Outra nota", tags=["ansiedade"])
    # Before consent: 403 ai_consent_required on every feature route, zero provider calls.
    for res, (method, path, _) in zip(
        _feature_calls(ai_client, note_id), FEATURE_ROUTES, strict=True
    ):
        assert res.status_code == 403, (method, path, res.text)
        assert res.json() == {"detail": "ai_consent_required"}, path
    assert fake_provider.call_count() == 0
    # Consent given: the same calls reach the provider.
    assert ai_client.post("/api/ai/consent").status_code == 204
    for res, (method, path, _) in zip(
        _feature_calls(ai_client, note_id), FEATURE_ROUTES, strict=True
    ):
        assert res.status_code != 403, (method, path, res.text)
    assert fake_provider.call_count() == len(FEATURE_ROUTES)
    # Revoked mid-session: the very next AI call is 403 again and nothing reaches the provider.
    assert ai_client.delete("/api/ai/consent").status_code == 204
    calls_before = fake_provider.call_count()
    for res, (method, path, _) in zip(
        _feature_calls(ai_client, note_id), FEATURE_ROUTES, strict=True
    ):
        assert res.status_code == 403, (method, path, res.text)
        assert res.json() == {"detail": "ai_consent_required"}
    assert fake_provider.call_count() == calls_before
    # Consent again works without re-login (the gate is read per request).
    assert ai_client.post("/api/ai/consent").status_code == 204
    assert ai_client.post(f"/api/ai/notes/{note_id}/tags", json={}).status_code != 403


def test_consent_dependency_returns_the_user_row(
    ai_client: TestClient, db_session: Session
) -> None:
    from fastapi import HTTPException

    from app.ai.router import require_ai_consent

    db_session.expire_all()
    user = db_session.query(User).one()
    with pytest.raises(HTTPException) as info:
        require_ai_consent(user)
    assert info.value.status_code == 403 and info.value.detail == "ai_consent_required"
    user.ai_consent_at = datetime(2026, 12, 24, 12, 0, 0)
    db_session.commit()
    assert require_ai_consent(user) is user  # the same row: the service never re-queries
