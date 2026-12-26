"""Phase 5 backend (SHR-01…SHR-04, D-01…D-04): the share document, the links, the frozen snapshot.

Task 1 of plan 05-01 lands migration ``0007_shares``, the ``Share`` model and the settings;
Task 2 the deterministic document builder behind ``POST /api/shares/preview``;
Task 3 the service (create / list / revoke / resolve / consume) and the ``/api/shares`` routes.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import Engine, inspect, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CheckConstraint

from alembic import command
from app import models
from app.auth.sessions import hash_token
from app.config import Settings
from app.main import create_app
from app.models import Note, Share, User

PHASE_4_HEAD = "0006_note_original_body"
PHASE_5_HEAD = "0007_shares"

#: The ``shares`` columns in migration order: a frozen snapshot behind a hashed token.
SHARE_COLUMNS = [
    "id",
    "user_id",
    "token_hash",
    "mode",
    "label",
    "snapshot",
    "note_count",
    "created_at",
    "expires_at",
    "used_at",
    "revoked_at",
]


def _alembic(settings: Settings) -> Config:
    """The same configuration ``app.db.run_migrations`` builds (key through Settings)."""
    root = Path(__file__).resolve().parent.parent
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    cfg.attributes["settings"] = settings
    return cfg


def _tables(engine: Engine) -> set[str]:
    engine.dispose()  # the next connection sees the schema as it is now
    return set(inspect(engine).get_table_names())


def _columns(engine: Engine, table: str) -> dict[str, dict[str, object]]:
    engine.dispose()
    return {str(c["name"]): dict(c) for c in inspect(engine).get_columns(table)}


def _version(engine: Engine) -> object:
    with engine.connect() as conn:
        return conn.execute(text("SELECT version_num FROM alembic_version")).scalar()


# --- Task 1: migration 0007, the Share model, the settings ---------------------------------


def test_migration_0007_round_trip(
    settings: Settings, raw_engine: Engine, client: TestClient
) -> None:
    from alembic.script import ScriptDirectory

    cfg = _alembic(settings)
    assert list(ScriptDirectory.from_config(cfg).get_heads()) == [PHASE_5_HEAD]
    # At head (the client fixture migrated the encrypted file): the table and its columns.
    assert "shares" in _tables(raw_engine)
    columns = _columns(raw_engine, "shares")
    assert set(columns) == set(SHARE_COLUMNS)
    assert columns["token_hash"]["nullable"] is False
    assert columns["snapshot"]["nullable"] is False
    assert columns["note_count"]["nullable"] is False
    assert columns["mode"]["nullable"] is False
    assert columns["created_at"]["nullable"] is False
    assert columns["mode"]["type"].length == 16  # type: ignore[attr-defined]
    assert columns["label"]["type"].length == 40  # type: ignore[attr-defined]
    for optional in ("label", "expires_at", "used_at", "revoked_at"):
        assert columns[optional]["nullable"] is True, optional
    inspector = inspect(raw_engine)
    # Only the SHA-256 of the token is stored, and it is unique like `sessions.token_hash`.
    uniques = {tuple(uc["column_names"] or ()) for uc in inspector.get_unique_constraints("shares")}
    assert uniques == {("token_hash",)}
    shares_fk = inspector.get_foreign_keys("shares")[0]
    assert shares_fk["referred_table"] == "users" and shares_fk["referred_columns"] == ["id"]
    assert shares_fk["options"] is not None and shares_fk["options"].get("ondelete") == "CASCADE"
    checks = {c["name"]: str(c["sqltext"]) for c in inspector.get_check_constraints("shares")}
    assert "mode IN ('hours24', 'single_use')" in checks["ck_shares_mode"]
    # The CHECK is enforced by the engine: the `text` mode can never be a row.
    conn = raw_engine.connect()
    trans = conn.begin()
    with pytest.raises(IntegrityError):
        conn.execute(
            text(
                "INSERT INTO shares (user_id, token_hash, mode, snapshot, note_count) "
                "VALUES (1, 'not-a-real-hash', 'text', '{}', 0)"
            )
        )
    trans.rollback()
    conn.close()
    # Downgrade to the Phase 4 head removes the table and touches nothing else.
    command.downgrade(cfg, PHASE_4_HEAD)
    assert "shares" not in _tables(raw_engine)
    assert {"notes", "appointments", "commitments", "note_connections"} <= _tables(raw_engine)
    assert _version(raw_engine) == PHASE_4_HEAD
    # Back to head on the same file (what the deploy goes through).
    command.upgrade(cfg, "head")
    assert "shares" in _tables(raw_engine)
    assert _version(raw_engine) == PHASE_5_HEAD
    # The application's ORM maps the new table, so it serves requests at head only.
    assert client.get("/api/notes").status_code == 200


def test_migration_0007_model_maps_the_table() -> None:
    shares = models.Base.metadata.tables["shares"]
    assert [c.name for c in shares.columns] == SHARE_COLUMNS
    assert shares.columns["token_hash"].nullable is False
    assert shares.columns["mode"].type.length == 16  # type: ignore[attr-defined]
    assert shares.columns["label"].type.length == 40  # type: ignore[attr-defined]
    assert shares.columns["label"].nullable is True
    assert shares.columns["snapshot"].nullable is False
    assert shares.columns["note_count"].nullable is False
    for optional in ("expires_at", "used_at", "revoked_at"):
        assert shares.columns[optional].nullable is True, optional
    check = next(c for c in shares.constraints if isinstance(c, CheckConstraint))
    assert check.name == "ck_shares_mode"
    assert "mode IN ('hours24', 'single_use')" in str(check.sqltext)
    users_fk = next(fk for fk in shares.foreign_keys if fk.parent.name == "user_id")
    assert users_fk.target_fullname == "users.id" and users_fk.ondelete == "CASCADE"
    assert isinstance(models.Share, type) and models.Share.__tablename__ == "shares"


def test_settings_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("PUBLIC_BASE_URL", raising=False)
    monkeypatch.delenv("SHARE_RATE_LIMIT_PER_MINUTE", raising=False)
    settings = Settings()
    assert settings.public_base_url == ""
    assert settings.share_rate_limit_per_minute == 30
    # Unset, the link is built on the app origin; a trailing slash never doubles up.
    assert settings.share_base_url == settings.app_origin
    configured = Settings(public_base_url="https://x.example/")
    assert configured.share_base_url == "https://x.example"


# --- Task 2: the deterministic document behind POST /api/shares/preview ---------------------

DOCUMENT_KEYS = {"title", "subtitle", "label", "intro", "notes", "commitments", "text"}
DOCUMENT_NOTE_KEYS = {"title", "body", "date", "tags"}

#: Markers that exist only in what never enters a share (D-01).
RAW_MARKER = "TRECHO-BRUTO-EXCLUSIVO"
ORIGINAL_MARKER = "TEXTO-ORIGINAL-EXCLUSIVO"
QUESTION_MARKER = "PERGUNTA-IA-EXCLUSIVA"
RAW = f"  {RAW_MARKER} antes de agir\n\n\nque travo sempre.  "
#: The typed note's whole body before its first AI accept (that is what ``original_body`` keeps).
TYPED_FIRST_BODY = f"Texto digitado\nPrimeira versão digitada com {ORIGINAL_MARKER}."
REWRITTEN_BODY = "Texto digitado\nCorpo depois do ✦ Reescrever."
COMMITMENTS = ["Caminhar três vezes", "Dormir antes de meia-noite"]
MONTHS = (
    "jan.",
    "fev.",
    "mar.",
    "abr.",
    "mai.",
    "jun.",
    "jul.",
    "ago.",
    "set.",
    "out.",
    "nov.",
    "dez.",
)


def _post(
    client: TestClient,
    body: str,
    occurred_at: str = "2026-12-23T10:00:00Z",
    tags: list[str] | None = None,
    **extra: object,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": occurred_at,
        **extra,
    }
    if tags is not None:
        payload["tags"] = tags
    res = client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return dict(res.json())


def _id(note: dict[str, object]) -> int:
    return int(note["id"])  # type: ignore[arg-type]


def _seed(client: TestClient, db_session: Session) -> dict[str, dict[str, object]]:
    """Three text notes, a voice note with a raw transcript and a typed note whose first AI
    accept kept its original body; one note also carries saved AI questions."""
    notes = {
        "n1": _post(client, "Nota um\nCorpo da nota um.", "2026-12-20T10:00:00Z"),
        "n2": _post(
            client,
            "Nota dois\nCorpo da nota dois.",
            "2026-12-22T10:00:00-03:00",
            tags=["ansiedade", "trabalho"],
        ),
        "n3": _post(client, "Nota três\nCorpo da nota três.", "2026-12-26T10:00:00-03:00"),
        "voice": _post(
            client,
            "Voz ditada\nCorpo limpo da voz.",
            "2026-12-25T10:00:00-03:00",
            source="voice",
            raw_transcript=RAW,
        ),
        "typed": _post(client, TYPED_FIRST_BODY, "2026-12-24T10:00:00-03:00"),
    }
    res = client.patch(
        f"/api/notes/{_id(notes['typed'])}",
        json={"body": REWRITTEN_BODY, "preserve_original": True},
    )
    assert res.status_code == 200, res.text
    assert res.json()["original_body"] == TYPED_FIRST_BODY
    db_session.expire_all()
    row = db_session.get(Note, _id(notes["n2"]))
    assert row is not None
    row.ai_questions = json.dumps([f"{QUESTION_MARKER}?"])
    row.ai_questions_at = datetime(2026, 12, 26, 12, 0, 0)
    db_session.commit()
    return notes


def _preview(client: TestClient, note_ids: list[int], **extra: object) -> dict[str, object]:
    res = client.post("/api/shares/preview", json={"note_ids": note_ids, **extra})
    assert res.status_code == 200, res.text
    return dict(res.json())


def _close_session(client: TestClient, **extra: object) -> None:
    payload: dict[str, object] = {"held_on": "2026-12-26T18:30:00-03:00", **extra}
    res = client.post("/api/appointments", json=payload)
    assert res.status_code == 201, res.text


def test_document_has_exactly_the_selected_notes_in_order(
    client: TestClient, db_session: Session
) -> None:
    s = _seed(client, db_session)
    doc = _preview(client, [_id(s["n3"]), _id(s["n1"])])
    assert set(doc) == DOCUMENT_KEYS
    assert [n["title"] for n in doc["notes"]] == [s["n3"]["title"], s["n1"]["title"]]
    assert [n["body"] for n in doc["notes"]] == [s["n3"]["body"], s["n1"]["body"]]
    assert all(set(n) == DOCUMENT_NOTE_KEYS for n in doc["notes"])
    dumped = json.dumps(doc, ensure_ascii=False)
    for other in ("n2", "voice", "typed"):
        assert s[other]["title"] not in dumped, other
        assert s[other]["body"] not in dumped, other
    # The same ids in another order give another document: the client's order rules.
    doc = _preview(client, [_id(s["n1"]), _id(s["n3"])])
    assert [n["title"] for n in doc["notes"]] == [s["n1"]["title"], s["n3"]["title"]]


def test_document_never_carries_raw_original_audio_or_questions(
    client: TestClient, db_session: Session
) -> None:
    s = _seed(client, db_session)
    doc = _preview(client, [_id(s["voice"]), _id(s["typed"]), _id(s["n2"])])
    dumped = json.dumps(doc, ensure_ascii=False)
    text = str(doc["text"])
    for never in (
        RAW,
        RAW_MARKER,
        TYPED_FIRST_BODY,
        ORIGINAL_MARKER,
        QUESTION_MARKER,
        "has_audio",
        "raw_transcript",
        "original_body",
        "ai_questions",
        "client_id",
        "appointment_id",
        "user_id",
    ):
        assert never not in dumped, never
        assert never not in text, never
    # What the therapist reads: the clean text, the title, the date and the display tags.
    assert [n["title"] for n in doc["notes"]] == [
        s["voice"]["title"],
        s["typed"]["title"],
        s["n2"]["title"],
    ]
    assert doc["notes"][0]["body"] == s["voice"]["body"]  # the reviewed text, never the transcript
    assert doc["notes"][1]["body"] == REWRITTEN_BODY  # the accepted rewrite, not the original
    assert doc["notes"][2]["tags"] == ["Ansiedade", "Trabalho"]
    assert doc["notes"][2]["date"] == "22 de dez."


def test_document_includes_commitments_only_when_asked(
    client: TestClient, db_session: Session
) -> None:
    s = _seed(client, db_session)
    n1 = _id(s["n1"])
    # No closed session yet: nothing to include even when asked.
    assert _preview(client, [n1], include_commitments=True)["commitments"] == []
    _close_session(client, triage=[{"note_id": n1, "status": "citado"}], commitments=COMMITMENTS)
    assert _preview(client, [n1])["commitments"] == []
    assert _preview(client, [n1], include_commitments=False)["commitments"] == []
    # The texts of the last session, in order, and nothing that identifies a row.
    doc = _preview(client, [n1], include_commitments=True)
    assert doc["commitments"] == COMMITMENTS


def test_document_dates_are_pt_br_short(client: TestClient, db_session: Session) -> None:
    late = _post(client, "Nota tarde da noite\nCorpo.", "2026-12-26T22:00:00-03:00")
    zulu = _post(client, "Nota zulu\nCorpo.", "2026-12-20T10:00:00Z")
    doc = _preview(client, [_id(late), _id(zulu)])
    # The client's own calendar date: the offset is never applied (22:00 at -03:00 is the
    # next day in UTC and still reads "26 de dez.").
    assert [n["date"] for n in doc["notes"]] == ["26 de dez.", "20 de dez."]


def test_document_short_date_covers_the_twelve_months() -> None:
    from app.share.documents import format_short_date

    for month, abbrev in enumerate(MONTHS, start=1):
        assert format_short_date(f"2026-{month:02d}-15T08:00:00-03:00") == f"15 de {abbrev}"
    assert format_short_date("2024-02-29T23:59:59+00:00") == "29 de fev."
    assert format_short_date(date(2026, 12, 26).isoformat()) == "26 de dez."


def test_document_text_rendering(client: TestClient, db_session: Session) -> None:
    s = _seed(client, db_session)
    n1, n2 = s["n1"], s["n2"]
    doc = _preview(client, [_id(n2), _id(n1)], label="  Maria  ")
    assert doc["label"] == "Maria"
    assert doc["text"] == (
        f"Resumo para a sessão\nDe Maria\n\n"
        f"{n2['title']}\n{n2['body']}\n\n"
        f"{n1['title']}\n{n1['body']}"
    )
    # Anonymous by default; the optional opening note follows the byline.
    doc = _preview(client, [_id(n2)], intro="Essa semana foi pesada.")
    assert doc["text"].startswith(  # type: ignore[attr-defined]
        "Resumo para a sessão\nDe Anônimo\n\nEssa semana foi pesada.\n\n"
    )
    assert doc["text"].endswith(f"{n2['title']}\n{n2['body']}")  # type: ignore[attr-defined]
    # The commitments close the text as a list, and only when included.
    _close_session(client, commitments=COMMITMENTS)
    doc = _preview(client, [_id(n1)])
    assert "Combinados" not in str(doc["text"])
    doc = _preview(client, [_id(n1)], include_commitments=True)
    assert doc["text"].endswith(  # type: ignore[attr-defined]
        f"{n1['title']}\n{n1['body']}\n\n"
        "Combinados da semana:\n- Caminhar três vezes\n- Dormir antes de meia-noite"
    )


def test_document_label_and_intro_caps(client: TestClient, db_session: Session) -> None:
    s = _seed(client, db_session)
    n1 = [_id(s["n1"])]
    assert _preview(client, n1, label="   ")["label"] == ""
    assert _preview(client, n1, label="x" * 40)["label"] == "x" * 40
    assert _preview(client, n1, intro="x" * 600)["intro"] == "x" * 600
    for payload in ({"label": "x" * 41}, {"intro": "x" * 601}):
        res = client.post("/api/shares/preview", json={"note_ids": n1, **payload})
        assert res.status_code == 422, payload
        assert isinstance(res.json()["detail"], list)  # Pydantic's cap, not an API code


def test_document_payload_refuses_empty_ids_and_unknown_keys(
    client: TestClient, db_session: Session
) -> None:
    s = _seed(client, db_session)
    n1 = _id(s["n1"])
    for payload in (
        {"note_ids": []},
        {"note_ids": "1"},
        {"note_ids": [n1], "mode": "hours24"},  # the preview never carries a mode
        {"note_ids": [n1], "user_id": 2},  # unknown keys are refused, never ignored
    ):
        res = client.post("/api/shares/preview", json=payload)
        assert res.status_code == 422, payload


def test_document_subtitle_uses_today(client: TestClient, db_session: Session) -> None:
    from app.share.documents import SharePayload, build_document

    s = _seed(client, db_session)
    n1 = [_id(s["n1"])]
    doc = _preview(client, n1)
    now = datetime.now(UTC)
    assert doc["title"] == "Resumo para a sessão"
    assert doc["subtitle"] == f"Resumo pré-sessão · {now.day} de {MONTHS[now.month - 1]}"
    # The builder takes the date, so the same ids give a reproducible document.
    user = db_session.query(User).one()
    document = build_document(db_session, user, SharePayload(note_ids=n1), today=date(2026, 12, 26))
    assert document.subtitle == "Resumo pré-sessão · 26 de dez."
    assert document.title == doc["title"]
    assert document.notes[0].model_dump() == doc["notes"][0]
    assert document.text == doc["text"]
    assert set(document.model_dump()) == DOCUMENT_KEYS


# --- Task 3: the service and /api/shares — create, list, revoke, resolve, consume ------------

CREATED_KEYS = {"id", "url", "mode", "created_at", "expires_at", "label", "note_count"}
LISTED_KEYS = CREATED_KEYS - {"url"} | {"used_at", "revoked_at", "url"}
URL_PREFIX = "http://127.0.0.1:8080/s/"  # the fixture APP_ORIGIN
ROW_COLUMNS = (
    "id",
    "token_hash",
    "snapshot",
    "mode",
    "label",
    "note_count",
    "created_at",
    "expires_at",
    "used_at",
    "revoked_at",
)


def _create(
    client: TestClient, note_ids: list[int], mode: str = "hours24", **extra: object
) -> dict[str, object]:
    res = client.post("/api/shares", json={"note_ids": note_ids, "mode": mode, **extra})
    assert res.status_code == 201, res.text
    return dict(res.json())


def _token(url: object) -> str:
    assert isinstance(url, str) and url.startswith(URL_PREFIX), url
    return url[len(URL_PREFIX) :]


def _rows(raw_engine: Engine) -> list[dict[str, object]]:
    with raw_engine.connect() as conn:
        return [
            dict(zip(ROW_COLUMNS, row, strict=True))
            for row in conn.execute(
                text(f"SELECT {', '.join(ROW_COLUMNS)} FROM shares ORDER BY id")
            ).all()
        ]


def _count(raw_engine: Engine) -> int:
    with raw_engine.connect() as conn:
        return int(conn.execute(text("SELECT count(*) FROM shares")).scalar() or 0)


def _instant(value: object) -> datetime:
    """A wire timestamp: an unambiguous UTC instant (``…Z``), never a naive string."""
    assert isinstance(value, str) and value.endswith("Z"), value
    return datetime.fromisoformat(value)


def _stored(value: object) -> datetime | None:
    """A stored timestamp: naive UTC in the file (``_utcnow``), the same instant as the wire."""
    return None if value is None else datetime.fromisoformat(str(value))


def _share_row(db_session: Session, share_id: int) -> Share:
    db_session.expire_all()
    row = db_session.get(Share, int(share_id))
    assert row is not None
    return row


def test_create_share_answers_the_absolute_url_and_stores_only_the_hash(
    client: TestClient, db_session: Session, raw_engine: Engine, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="between_sessions")
    s = _seed(client, db_session)
    created = _create(client, [_id(s["n2"])], label="  Maria  ", intro="Abertura opcional.")
    assert set(created) == CREATED_KEYS
    assert isinstance(created["id"], int)
    assert created["mode"] == "hours24" and created["label"] == "Maria"
    assert created["note_count"] == 1
    # The absolute url carries the token once: 256 bits, 43 URL-safe characters (D-04).
    token = _token(created["url"])
    assert re.fullmatch(r"[A-Za-z0-9_-]{43}", token)
    # 24 h of validity, as unambiguous instants on the wire and naive UTC in the file.
    assert _instant(created["expires_at"]) - _instant(created["created_at"]) == timedelta(hours=24)
    (row,) = _rows(raw_engine)
    assert row["token_hash"] == hash_token(token) and row["token_hash"] != token
    assert isinstance(row["snapshot"], str) and token not in row["snapshot"]
    document = json.loads(str(row["snapshot"]))
    assert set(document) == DOCUMENT_KEYS
    assert document["label"] == "Maria" and document["intro"] == "Abertura opcional."
    assert [n["title"] for n in document["notes"]] == [s["n2"]["title"]]
    assert (row["mode"], row["label"], row["note_count"]) == ("hours24", "Maria", 1)
    assert row["used_at"] is None and row["revoked_at"] is None
    assert _stored(row["expires_at"]) - _stored(row["created_at"]) == timedelta(hours=24)
    assert _stored(row["created_at"]) == _instant(created["created_at"]).replace(tzinfo=None)
    # The token appears in no log (D-13).
    assert token not in caplog.text


def test_create_share_modes(client: TestClient, db_session: Session, raw_engine: Engine) -> None:
    s = _seed(client, db_session)
    ids = [_id(s["n1"])]
    # `text` never reaches the server: anything but the two link modes is refused, no row written.
    for mode in ("text", "forever", "", "HOURS24"):
        res = client.post("/api/shares", json={"note_ids": ids, "mode": mode})
        assert res.status_code == 422, mode
        assert res.json()["detail"] == "invalid_mode", mode
    assert client.post("/api/shares", json={"note_ids": ids}).status_code == 422  # mode required
    assert _count(raw_engine) == 0
    # single_use: nothing to expire, consumed by the first open.
    single = _create(client, ids, mode="single_use")
    assert single["expires_at"] is None
    (listed,) = client.get("/api/shares").json()
    assert listed["mode"] == "single_use" and listed["used_at"] is None
    # A second link, in the other mode, coexists.
    again = _create(client, ids)
    assert again["id"] != single["id"] and again["expires_at"] is not None
    assert _count(raw_engine) == 2


def test_preview_never_writes_a_row_and_the_link_freezes_that_document(
    client: TestClient, db_session: Session, raw_engine: Engine
) -> None:
    s = _seed(client, db_session)
    ids = [_id(s["n1"]), _id(s["n2"])]
    extra: dict[str, object] = {"include_commitments": True, "label": "Maria", "intro": "Abertura."}
    document = _preview(client, ids, **extra)
    assert _count(raw_engine) == 0
    created = _create(client, ids, **extra)
    (row,) = _rows(raw_engine)
    # The preview is the document: the link freezes exactly what the patient read (D-02).
    assert json.loads(str(row["snapshot"])) == document
    assert created["note_count"] == 2


def test_list_shares_newest_first_without_the_token(
    client: TestClient, db_session: Session
) -> None:
    s = _seed(client, db_session)
    first = _create(client, [_id(s["n1"])], label="Primeiro")
    second = _create(client, [_id(s["n2"]), _id(s["n3"])], mode="single_use")
    res = client.get("/api/shares")
    assert res.status_code == 200, res.text
    assert res.headers["cache-control"] == "no-store"
    listed = res.json()
    assert [row["id"] for row in listed] == [second["id"], first["id"]]
    for row in listed:
        assert set(row) == LISTED_KEYS
        assert row["url"] is None  # the token lives only in the create answer (D-04)
        for key in ("created_at", "expires_at", "used_at", "revoked_at"):
            if row[key] is not None:
                assert row[key].endswith("Z"), key
    assert listed[1]["label"] == "Primeiro"
    assert (listed[1]["mode"], listed[1]["note_count"]) == ("hours24", 1)
    assert (listed[0]["mode"], listed[0]["note_count"]) == ("single_use", 2)
    assert listed[0]["expires_at"] is None
    # The raw token is not recoverable from the list.
    assert _token(first["url"]) not in res.text and _token(second["url"]) not in res.text


def test_revoke_is_idempotent_and_scoped(
    client: TestClient, db_session: Session, raw_engine: Engine
) -> None:
    from app.share.service import resolve, revoke_share

    s = _seed(client, db_session)
    created = _create(client, [_id(s["n1"])])
    sid = int(created["id"])
    assert client.delete(f"/api/shares/{sid}").status_code == 204
    (listed,) = client.get("/api/shares").json()
    assert listed["id"] == sid and listed["revoked_at"] is not None  # "Revogado em …" stays
    assert listed["revoked_at"].endswith("Z")
    share, state = resolve(db_session, _token(created["url"]))  # type: ignore[misc]
    assert state == "revoked" and share.id == sid
    # Idempotent: a second revoke answers 204 and keeps the first instant.
    res = client.delete(f"/api/shares/{sid}")
    assert res.status_code == 204 and res.content == b""
    assert client.get("/api/shares").json()[0]["revoked_at"] == listed["revoked_at"]
    # Another user's share, or no share at all, is a 404 — never a 204.
    db_session.expire_all()
    db_session.add(User(username="intruder", password_hash="x"))
    db_session.commit()
    intruder = db_session.query(User).filter(User.username == "intruder").one()
    with pytest.raises(HTTPException) as info:
        revoke_share(db_session, intruder, sid)
    assert info.value.status_code == 404
    assert client.delete("/api/shares/999999").status_code == 404
    assert client.delete("/api/shares/abc").status_code == 422
    assert _count(raw_engine) == 1  # revoking keeps the row (it is pruned a week later)


def test_share_routes_require_a_session_and_pass_the_origin_check(
    client: TestClient, settings: Settings
) -> None:
    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.post("/api/shares/preview", json={"note_ids": [1]}).status_code == 401
        body = {"note_ids": [1], "mode": "hours24"}
        assert anonymous.post("/api/shares", json=body).status_code == 401
        assert anonymous.get("/api/shares").status_code == 401
        assert anonymous.delete("/api/shares/1").status_code == 401
    evil = {"Origin": "https://evil.example"}
    assert (
        client.post(
            "/api/shares", json={"note_ids": [1], "mode": "hours24"}, headers=evil
        ).status_code
        == 403
    )
    assert (
        client.post("/api/shares/preview", json={"note_ids": [1]}, headers=evil).status_code == 403
    )
    assert client.delete("/api/shares/1", headers=evil).status_code == 403
    allowed = {"Origin": "http://127.0.0.1:8080"}
    assert client.get("/api/shares", headers=allowed).status_code == 200


def test_list_prunes_rows_dead_for_more_than_seven_days(
    client: TestClient, db_session: Session, raw_engine: Engine
) -> None:
    s = _seed(client, db_session)
    ids = [_id(s["n1"])]
    old_revoked = _create(client, ids)  # revoked 8 days ago → pruned
    recent_revoked = _create(client, ids)  # revoked 6 days ago → stays ("Revogado em …")
    old_expired = _create(client, ids)  # expired 8 days ago → pruned
    recent_expired = _create(client, ids)  # expired 6 days ago → stays until 7 days past expiry
    live = _create(client, ids)  # active → stays
    single = _create(client, ids, mode="single_use")  # never expires by itself → stays
    now = datetime.now(UTC).replace(tzinfo=None)

    def _age(share: dict[str, object], **values: datetime) -> None:
        db_session.execute(update(Share).where(Share.id == int(share["id"])).values(**values))  # type: ignore[arg-type]
        db_session.commit()

    _age(old_revoked, revoked_at=now - timedelta(days=8))
    _age(recent_revoked, revoked_at=now - timedelta(days=6))
    _age(old_expired, expires_at=now - timedelta(days=8))
    _age(recent_expired, expires_at=now - timedelta(days=6))
    res = client.get("/api/shares")
    assert res.status_code == 200, res.text
    assert [row["id"] for row in res.json()] == [
        single["id"],
        live["id"],
        recent_expired["id"],
        recent_revoked["id"],
    ]
    # The pruning is a delete: the two dead rows are gone from the file, the others untouched.
    assert [row["id"] for row in _rows(raw_engine)] == [
        recent_revoked["id"],
        recent_expired["id"],
        live["id"],
        single["id"],
    ]


def test_resolve_state_machine(client: TestClient, db_session: Session) -> None:
    from app.share.service import consume, resolve

    s = _seed(client, db_session)
    ids = [_id(s["n1"])]
    active = _create(client, ids)
    single = _create(client, ids, mode="single_use")
    token_active, token_single = _token(active["url"]), _token(single["url"])
    # An unknown token (or an empty one) resolves to nothing.
    assert resolve(db_session, "nope") is None
    assert resolve(db_session, "") is None
    assert resolve(db_session, token_active) == (
        _share_row(db_session, int(active["id"])),
        "active",
    )
    # consumed: the single-use link after its first open.
    assert consume(db_session, _share_row(db_session, int(single["id"]))) is True
    db_session.commit()
    assert resolve(db_session, token_single)[1] == "consumed"  # type: ignore[index]
    # expired: a 24 h link whose expiry is in the past.
    past = datetime.now(UTC).replace(tzinfo=None) - timedelta(seconds=1)
    db_session.execute(update(Share).where(Share.id == int(active["id"])).values(expires_at=past))
    db_session.commit()
    assert resolve(db_session, token_active)[1] == "expired"  # type: ignore[index]
    # revoked wins over consumed and expired.
    assert client.delete(f"/api/shares/{single['id']}").status_code == 204
    assert resolve(db_session, token_single)[1] == "revoked"  # type: ignore[index]
    assert client.delete(f"/api/shares/{active['id']}").status_code == 204
    assert resolve(db_session, token_active)[1] == "revoked"  # type: ignore[index]


def test_consume_exactly_once(client: TestClient, db_session: Session, raw_engine: Engine) -> None:
    from app.share.service import consume

    s = _seed(client, db_session)
    single = _create(client, [_id(s["n1"])], mode="single_use")
    sid = int(single["id"])
    share = _share_row(db_session, sid)
    assert consume(db_session, share) is True
    # The same session, a second call: the guarded UPDATE matches no row.
    assert consume(db_session, share) is False
    db_session.commit()
    (row,) = _rows(raw_engine)
    first_used_at = row["used_at"]
    assert first_used_at is not None and row["revoked_at"] is None
    # Another connection (a second tab): still False, and the instant is kept.
    with client.app.state.session_factory() as other_db:  # type: ignore[attr-defined]
        assert consume(other_db, _share_row(other_db, sid)) is False
        other_db.commit()
    assert _rows(raw_engine)[0]["used_at"] == first_used_at


def test_snapshot_survives_note_edit_and_delete(
    client: TestClient, db_session: Session, raw_engine: Engine
) -> None:
    from app.share.service import resolve

    s = _seed(client, db_session)
    ids = [_id(s["n1"]), _id(s["n2"])]
    created = _create(client, ids)
    (before,) = _rows(raw_engine)
    edited = client.patch(
        f"/api/notes/{ids[0]}",
        json={"title": "Título editado", "body": "Corpo editado depois do link"},
    )
    assert edited.status_code == 200
    assert client.delete(f"/api/notes/{ids[1]}").status_code == 204
    assert client.get(f"/api/notes/{ids[1]}").status_code == 404
    # Frozen means frozen (D-04): byte-identical, still listed, still active.
    (after,) = _rows(raw_engine)
    assert after["snapshot"] == before["snapshot"]
    document = json.loads(str(after["snapshot"]))
    assert [n["title"] for n in document["notes"]] == [s["n1"]["title"], s["n2"]["title"]]
    assert "Corpo editado depois do link" not in str(after["snapshot"])
    assert [(row["id"], row["note_count"]) for row in client.get("/api/shares").json()] == [
        (created["id"], 2)
    ]
    share, state = resolve(db_session, _token(created["url"]))  # type: ignore[misc]
    assert state == "active" and share.snapshot == before["snapshot"]


def test_unknown_foreign_and_too_many_notes_answer_422(
    client: TestClient, db_session: Session, raw_engine: Engine
) -> None:
    s = _seed(client, db_session)
    n1 = _id(s["n1"])
    # Another user's note is indistinguishable from a missing one.
    db_session.expire_all()
    other = User(username="intruder", password_hash="x")
    db_session.add(other)
    db_session.flush()
    foreign = Note(
        user_id=other.id,
        client_id=uuid4(),
        title="Alheia",
        body="Alheia",
        occurred_at="2026-12-22T10:00:00Z",
        status="para_levar",
        source="text",
    )
    db_session.add(foreign)
    db_session.commit()
    routes = (
        ("/api/shares/preview", {}),
        ("/api/shares", {"mode": "hours24"}),
    )
    for ids in ([999999], [n1, foreign.id], [0]):
        for path, extra in routes:
            res = client.post(path, json={"note_ids": ids, **extra})
            assert res.status_code == 422, (path, ids)
            assert res.json()["detail"] == "unknown_note", (path, ids)
    # More than 40 ids is too many, valid or not; 40 is the cap.
    for path, extra in routes:
        res = client.post(path, json={"note_ids": [n1] * 41, **extra})
        assert res.status_code == 422 and res.json()["detail"] == "too_many_notes", path
    assert client.post("/api/shares/preview", json={"note_ids": [n1] * 40}).status_code == 200
    assert _count(raw_engine) == 0


def test_privacy_router_is_wired_and_answers_json(client: TestClient) -> None:
    from app.privacy import router as privacy_router

    # Plan 05-01 created the scaffold under its prefix; plan 05-05 filled it with the
    # privacy routes. The prefix and the main.py include are what 05-01 owns here…
    assert privacy_router.router.prefix == "/api/data"
    assert privacy_router.router.routes, "plan 05-05 fills the privacy router"
    main_py = Path(__file__).resolve().parent.parent / "app" / "main.py"
    assert "privacy_router.router" in main_py.read_text(encoding="utf-8")
    # …so the path answers JSON from the API (never a 500, never the SPA).
    res = client.get("/api/data")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/json")
