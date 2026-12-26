"""PRV-03 / D-01: the SQLite file is encrypted as a whole by SQLCipher, FTS5 works inside."""

from __future__ import annotations

from pathlib import Path

import pytest
import sqlcipher3
from sqlalchemy import text
from sqlalchemy.exc import DatabaseError

from app.db import engine_factory
from tests.conftest import WRONG_KEY, sql_scalar

pytestmark = pytest.mark.usefixtures("settings")

BODY = "Culpa no domingo por tirar tempo próprio"


def _seed_note(client: object, body: str = BODY) -> dict[str, object]:
    res = client.post(  # type: ignore[attr-defined]
        "/api/notes",
        json={
            "body": body,
            "client_id": "11111111-1111-4111-8111-111111111111",
            "occurred_at": "2026-12-23T10:00:00-03:00",
        },
    )
    assert res.status_code == 201, res.text
    return dict(res.json())


def test_cipher_version_is_reported(raw_engine: object) -> None:
    version = sql_scalar(raw_engine, "PRAGMA cipher_version")  # type: ignore[arg-type]
    assert isinstance(version, str) and version.startswith("4.")


def test_fts5_is_compiled_in(raw_engine: object) -> None:
    with raw_engine.connect() as conn:  # type: ignore[attr-defined]
        options = [row[0] for row in conn.execute(text("PRAGMA compile_options")).fetchall()]
    assert "ENABLE_FTS5" in options


def test_wrong_key_cannot_open_the_file(settings: object, client: object) -> None:
    _seed_note(client)
    wrong = engine_factory(settings.db_path, WRONG_KEY)  # type: ignore[attr-defined]
    with pytest.raises(DatabaseError, match="file is not a database"):
        with wrong.connect() as conn:
            conn.execute(text("SELECT 1"))
    wrong.dispose()
    # The same refusal through the raw DBAPI module the dialect uses.
    with pytest.raises(sqlcipher3.dbapi2.DatabaseError, match="file is not a database"):
        raw = sqlcipher3.connect(settings.db_path)  # type: ignore[attr-defined]
        try:
            raw.execute(f'PRAGMA key = "{WRONG_KEY}"')
            raw.execute("SELECT count(*) FROM sqlite_master").fetchone()
        finally:
            raw.close()


def test_plaintext_never_appears_in_the_file(settings: object, client: object) -> None:
    _seed_note(client, "Segredo muito íntimo com acentuação")
    raw = Path(settings.db_path).read_bytes()  # type: ignore[attr-defined]
    assert b"Segredo muito" not in raw
    assert b"Segredo muito" not in raw
    assert b"CREATE TABLE" not in raw  # schema is encrypted too


def test_fts5_matches_without_diacritics_inside_the_encrypted_file(
    raw_engine: object, client: object
) -> None:
    _seed_note(client, BODY)
    count = sql_scalar(
        raw_engine,  # type: ignore[arg-type]
        "SELECT count(*) FROM notes_fts WHERE notes_fts MATCH 'culpa'",
    )
    assert count == 1
    assert (
        sql_scalar(raw_engine, "SELECT count(*) FROM notes_fts WHERE notes_fts MATCH 'proprio'")
        == 1
    )  # type: ignore[arg-type]


def test_alembic_migrates_an_empty_encrypted_file(raw_engine: object, client: object) -> None:
    tables = {
        row[0]
        for row in raw_engine.connect()
        .execute(  # type: ignore[attr-defined]
            text("SELECT name FROM sqlite_master WHERE type IN ('table','trigger')")
        )
        .fetchall()
    }
    assert {
        "users",
        "credentials",
        "sessions",
        "notes",
        "notes_fts",
        "alembic_version",
        "webauthn_challenges",
        "tags",
        "note_tags",
        "audio_files",
        "appointments",
        "commitments",
        "note_connections",
    } <= tables
    assert {"notes_ai", "notes_ad", "notes_au"} <= tables
    head = sql_scalar(raw_engine, "SELECT version_num FROM alembic_version")  # type: ignore[arg-type]
    assert head == "0007_shares"  # Phase 5: one head, the shares migration
    # First read/write succeed on the freshly migrated file.
    assert client.get("/api/notes").status_code == 200  # type: ignore[attr-defined]
