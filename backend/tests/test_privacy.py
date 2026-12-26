"""Phase 5 backend privacy & data rights (PRV-01, PRV-02; D-05, D-06; LGPD Art. 18).

Task 1 of plan 05-05 lands ``GET /api/data`` (the counts behind the audio notice and the erase
dialog) and ``GET /api/data/export.json`` (the complete JSON portability export);
Task 2 the Markdown export; Task 3 ``POST /api/data/erase`` (the typed delete-all that keeps
the account and the passkeys).
"""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app.config import Settings
from app.main import create_app
from app.models import Credential, User
from tests.conftest import OWNER_PASSWORD, TEST_KEY, wav_bytes

#: Markers that exist only in the originals the export must carry (D-05) — unlike a share.
RAW_MARKER = "TRECHO-BRUTO-EXPORT"
ORIGINAL_MARKER = "TEXTO-ORIGINAL-EXPORT"
RAW = f"  {RAW_MARKER} antes de agir\n\n\nque travo sempre.  "
#: The typed note's whole body before its first AI accept (that is what ``original_body`` keeps).
TYPED_FIRST_BODY = f"Texto digitado\nPrimeira versão digitada com {ORIGINAL_MARKER}."
REWRITTEN_BODY = "Texto digitado\nCorpo depois do ✦ Reescrever."
COMMITMENTS = ["Caminhar três vezes", "Dormir antes de meia-noite"]
TODAY = date(2026, 12, 26)
LONG_DATE = "26 de dezembro de 2026"

EXPORT_KEYS = {
    "generated_at",
    "app",
    "notes",
    "tags",
    "connections",
    "sessions",
    "consent",
    "audio_files_excluded",
}
EXPORT_NOTE_KEYS = {
    "client_id",
    "title",
    "body",
    "raw_transcript",
    "original_body",
    "occurred_at",
    "status",
    "source",
    "tags",
    "ai_questions",
    "has_audio",
    "appointment_id",
}
#: ``id`` stays on a session so ``notes[].appointment_id`` resolves inside the document.
EXPORT_SESSION_KEYS = {"id", "number", "held_on", "resonated", "mood", "commitments", "notes"}


def _post(
    stt_client: TestClient, body: str, occurred_at: str, **extra: object
) -> dict[str, object]:
    payload: dict[str, object] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": occurred_at,
        **extra,
    }
    res = stt_client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return dict(res.json())


def _seed(stt_client: TestClient) -> dict[str, dict[str, object]]:
    """The full picture of D-05 / D-06: a voice note with a raw transcript and a kept audio
    file, a typed note whose first AI accept kept its original body, a later text note (four
    tags in all), one connection, one closed session with two commitments and one active link."""
    voice = _post(
        stt_client,
        "Voz ditada\nCorpo limpo da voz.",
        "2026-12-20T10:00:00Z",
        source="voice",
        raw_transcript=RAW,
        tags=["ansiedade", "trabalho"],
    )
    typed = _post(stt_client, TYPED_FIRST_BODY, "2026-12-22T10:00:00-03:00", tags=["culpa", "sono"])
    res = stt_client.patch(
        f"/api/notes/{typed['id']}", json={"body": REWRITTEN_BODY, "preserve_original": True}
    )
    assert res.status_code == 200, res.text
    assert res.json()["original_body"] == TYPED_FIRST_BODY
    typed = dict(res.json())
    attach = stt_client.post(
        f"/api/notes/{voice['id']}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert attach.status_code == 201, attach.text
    voice = dict(stt_client.get(f"/api/notes/{voice['id']}").json())
    assert voice["has_audio"] is True
    linked = stt_client.post(
        f"/api/notes/{voice['id']}/connections", json={"other_id": typed["id"]}
    )
    assert linked.status_code == 201, linked.text
    # Closing the session rolls the two pending notes into it and triages the typed one.
    closed = stt_client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-23T18:30:00-03:00",
            "triage": [{"note_id": typed["id"], "status": "citado"}],
            "resonated": "Falei do sono.",
            "mood": "mais_leve",
            "commitments": COMMITMENTS,
        },
    )
    assert closed.status_code == 201, closed.text
    later = _post(
        stt_client,
        "Nota três\nCorpo da nota três.",
        "2026-12-24T10:00:00-03:00",
        tags=["ansiedade"],
    )
    share = stt_client.post("/api/shares", json={"note_ids": [later["id"]], "mode": "hours24"})
    assert share.status_code == 201, share.text
    return {"voice": voice, "typed": typed, "later": later, "share": dict(share.json())}


def _count(engine: Engine, table: str) -> int:
    with engine.connect() as conn:
        return int(conn.execute(text(f"SELECT count(*) FROM {table}")).scalar() or 0)


# --- Task 1: GET /api/data — the counts behind the audio notice and the erase dialog ------------


def test_data_summary_counts_everything_the_card_shows(stt_client: TestClient) -> None:
    _seed(stt_client)
    res = stt_client.get("/api/data")
    assert res.status_code == 200, res.text
    assert res.headers["cache-control"] == "no-store"
    assert res.json() == {
        "notes": 3,
        "audio_files": 1,
        "tags": 4,
        "sessions": 1,
        "commitments": 2,
        "active_links": 1,
    }
    # Only live links count: a revoked one is listed by /api/shares but is not active.
    (listed,) = stt_client.get("/api/shares").json()
    assert stt_client.delete(f"/api/shares/{listed['id']}").status_code == 204
    assert len(stt_client.get("/api/shares").json()) == 1
    assert stt_client.get("/api/data").json()["active_links"] == 0


def test_data_summary_of_an_empty_account_is_all_zeros(client: TestClient) -> None:
    assert client.get("/api/data").json() == {
        "notes": 0,
        "audio_files": 0,
        "tags": 0,
        "sessions": 0,
        "commitments": 0,
        "active_links": 0,
    }


# --- Task 1: GET /api/data/export.json — the complete portability export -------------------------


def test_export_json_is_a_complete_attachment_without_secrets(
    stt_client: TestClient, db_session: Session
) -> None:
    s = _seed(stt_client)
    res = stt_client.get("/api/data/export.json")
    assert res.status_code == 200, res.text
    assert res.headers["content-type"] == "application/json; charset=utf-8"
    today = datetime.now(UTC).date().isoformat()
    expected = f'attachment; filename="entre-sessoes-{today}.json"'
    assert res.headers["content-disposition"] == expected
    assert res.headers["cache-control"] == "no-store"
    doc = res.json()
    assert set(doc) == EXPORT_KEYS
    assert doc["app"] == {"name": "Entre Sessões"}
    assert datetime.fromisoformat(doc["generated_at"]).utcoffset() is not None  # an instant

    # Every note, keyed by client_id, newest first, with every text of D-05.
    assert [n["client_id"] for n in doc["notes"]] == [
        s["later"]["client_id"],
        s["typed"]["client_id"],
        s["voice"]["client_id"],
    ]
    for note in doc["notes"]:
        assert set(note) == EXPORT_NOTE_KEYS
    by_client = {n["client_id"]: n for n in doc["notes"]}
    voice = by_client[s["voice"]["client_id"]]
    assert voice["title"] == "Voz ditada" and voice["body"] == "Voz ditada\nCorpo limpo da voz."
    assert voice["raw_transcript"] == RAW and voice["original_body"] is None
    assert voice["has_audio"] is True and voice["source"] == "voice"
    assert voice["tags"] == ["Ansiedade", "Trabalho"]
    assert (voice["status"], voice["appointment_id"]) == ("rola", 1)
    assert voice["occurred_at"] == "2026-12-20T10:00:00Z"  # the client's instant, offset kept
    assert voice["ai_questions"] is None
    typed = by_client[s["typed"]["client_id"]]
    assert typed["body"] == REWRITTEN_BODY and typed["original_body"] == TYPED_FIRST_BODY
    assert typed["raw_transcript"] is None and typed["has_audio"] is False
    assert (typed["status"], typed["appointment_id"]) == ("citado", 1)
    assert typed["tags"] == ["Culpa", "Sono"]
    later = by_client[s["later"]["client_id"]]
    assert (later["status"], later["appointment_id"]) == ("para_levar", None)
    assert later["occurred_at"] == "2026-12-24T10:00:00-03:00"

    assert doc["tags"] == [
        {"name": "Ansiedade", "kind": "emotion"},
        {"name": "Culpa", "kind": "emotion"},
        {"name": "Sono", "kind": "trigger"},
        {"name": "Trabalho", "kind": "trigger"},
    ]
    assert doc["connections"] == [{"a": s["voice"]["client_id"], "b": s["typed"]["client_id"]}]
    (session,) = doc["sessions"]
    assert set(session) == EXPORT_SESSION_KEYS
    assert (session["id"], session["number"], session["mood"]) == (1, 1, "mais_leve")
    assert session["resonated"] == "Falei do sono."
    assert session["held_on"] == "2026-12-23T18:30:00-03:00"
    assert [(c["text"], c["done"]) for c in session["commitments"]] == [
        ("Caminhar três vezes", False),
        ("Dormir antes de meia-noite", False),
    ]
    # The notes the session moved (rolled or triaged), as client_ids — never the later note.
    assert session["notes"] == [s["voice"]["client_id"], s["typed"]["client_id"]]
    assert doc["consent"] == {"ai_consent_at": None}
    assert doc["audio_files_excluded"] == 1

    # No password hash, no WebAuthn data, no key, no session, no audio byte: text only (T-05-14).
    db_session.expire_all()
    owner = db_session.query(User).one()
    raw_text = res.text
    for never in ("password_hash", "webauthn", "argon2", "credential", "token_hash", "session_id"):
        assert never not in raw_text, never
    for secret in (OWNER_PASSWORD, str(owner.password_hash), TEST_KEY):
        assert secret not in raw_text
    assert "RIFF" not in raw_text and ".bin" not in raw_text

    # The consent metadata is the server's: the instant it was given, or null.
    assert stt_client.post("/api/ai/consent").status_code == 204
    given = stt_client.get("/api/data/export.json").json()["consent"]["ai_consent_at"]
    assert isinstance(given, str) and given.endswith("Z")
    db_session.expire_all()
    stored = db_session.query(User).one().ai_consent_at
    assert stored is not None and datetime.fromisoformat(given) == stored.replace(tzinfo=UTC)


def test_export_json_of_an_empty_account_still_has_every_collection(client: TestClient) -> None:
    doc = client.get("/api/data/export.json").json()
    assert set(doc) == EXPORT_KEYS
    assert doc["notes"] == [] and doc["tags"] == [] and doc["connections"] == []
    assert doc["sessions"] == [] and doc["audio_files_excluded"] == 0
    assert doc["consent"] == {"ai_consent_at": None}


def test_export_filename_is_lowercase_dated_per_kind() -> None:
    from app.privacy import service

    assert service.export_filename("json", TODAY) == "entre-sessoes-2026-12-26.json"
    assert service.export_filename("md", TODAY) == "entre-sessoes-2026-12-26.md"


# --- Task 2: GET /api/data/export.md — the readable export with the originals kept --------------

#: The long PT-BR month names of the Markdown title and headings ("26 de dezembro de 2026").
LONG_MONTHS = (
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
)
ESCAPED_TITLE = "Coisa #1 *importante*\nquebra"


def _quoted(label: str, text: str) -> str:
    """A verbatim original as the export quotes it: the label, then every line under ``> ``."""
    return (
        "\n> **"
        + label
        + "**\n"
        + "\n".join("> " + line if line else ">" for line in text.split("\n"))
        + "\n"
    )


def test_export_markdown_is_a_readable_attachment_with_the_originals(
    stt_client: TestClient,
) -> None:
    s = _seed(stt_client)
    res = stt_client.patch(f"/api/notes/{s['later']['id']}", json={"title": ESCAPED_TITLE})
    assert res.status_code == 200, res.text
    res = stt_client.get("/api/data/export.md")
    assert res.status_code == 200, res.text
    assert res.headers["content-type"] == "text/markdown; charset=utf-8"
    today = datetime.now(UTC).date()
    long_today = f"{today.day} de {LONG_MONTHS[today.month - 1]} de {today.year}"
    assert (
        res.headers["content-disposition"]
        == f'attachment; filename="entre-sessoes-{today.isoformat()}.md"'
    )
    assert res.headers["cache-control"] == "no-store"
    text = res.text
    assert text.startswith(f"# Entre Sessões — exportação de {long_today}\n")
    # Sessions: one heading per closed session, its commitments as bullets.
    assert "\n## Sessões\n" in text
    assert "\n### Sessão #1 · 23 de dezembro de 2026\n" in text
    assert "\n- Caminhar três vezes\n- Dormir antes de meia-noite\n" in text
    # Notes newest first, each one heading line (the title collapsed and escaped, `#` kept as
    # text), then the date and tags, then the body.
    assert "\n## Notas\n" in text
    headings = [line for line in text.splitlines() if line.startswith("### ")]
    assert headings == [
        "### Sessão #1 · 23 de dezembro de 2026",
        "### Coisa #1 \\*importante\\* quebra",
        "### Texto digitado",
        "### Voz ditada",
    ]
    assert "\n_24 de dezembro de 2026 · Ansiedade_\n" in text
    assert f"\n{s['later']['body']}\n" in text
    assert "\n_22 de dezembro de 2026 · Culpa, Sono_\n" in text
    assert f"\n{REWRITTEN_BODY}\n" in text
    # The originals are kept, each as a quoted block under its label (D-05).
    assert _quoted("Texto original", TYPED_FIRST_BODY) in text
    assert "\n_20 de dezembro de 2026 · Ansiedade, Trabalho · áudio não incluído_\n" in text
    assert _quoted("Texto bruto", RAW) in text
    # Tags, connections and the consent state close the document; audio is only counted.
    assert "\n## Tags\n" in text and "\n- Ansiedade (_emoção_)\n" in text
    assert "\n## Conexões\n" in text and "\n- Voz ditada ↔ Texto digitado\n" in text
    assert "\n## Consentimento\n" in text
    assert "\n- Consentimento de IA: não dado.\n" in text
    assert "1 arquivo de áudio guardado não entra nesta exportação de texto" in text
    # Text only: no secret material (T-05-14).
    for never in ("password_hash", "webauthn", "argon2", OWNER_PASSWORD):
        assert never not in text, never


def test_export_markdown_title_becomes_one_escaped_line(
    stt_client: TestClient, db_session: Session
) -> None:
    from app.privacy import service

    s = _seed(stt_client)
    # Every inline Markdown control character, a backslash and a newline in one title.
    hostile = "Título `código` _itálico_ [link](x) <b>~t~ \\fim\nquebra"
    res = stt_client.patch(f"/api/notes/{s['later']['id']}", json={"title": hostile})
    assert res.status_code == 200, res.text
    db_session.expire_all()
    user = db_session.query(User).one()
    text = service.export_markdown(db_session, user, today=TODAY)
    assert text.startswith("# Entre Sessões — exportação de 26 de dezembro de 2026\n")
    heading = next(line for line in text.splitlines() if line.startswith("### Título"))
    assert (
        heading
        == "### Título \\`código\\` \\_itálico\\_ \\[link\\](x) \\<b\\>\\~t\\~ \\\\fim quebra"
    )
    assert text.count("### Título ") == 1  # exactly one heading: the newline became a space
    assert "\nquebra" not in text  # …so the second half never starts a line of its own


def test_export_markdown_of_an_empty_account_keeps_the_skeleton(client: TestClient) -> None:
    res = client.get("/api/data/export.md")
    assert res.status_code == 200, res.text
    assert res.headers["content-type"] == "text/markdown; charset=utf-8"
    text = res.text
    assert text.startswith("# Entre Sessões — exportação de ")
    assert "\n## Sessões\n" in text and "\n## Notas\n" in text
    assert "áudio guardado" not in text  # no audio → no notice (D-05)


def test_data_routes_require_a_session(settings: Settings) -> None:
    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.get("/api/data").status_code == 401
        assert anonymous.get("/api/data/export.json").status_code == 401
        assert anonymous.get("/api/data/export.md").status_code == 401
        assert anonymous.post("/api/data/erase", json={"confirm": "APAGAR"}).status_code == 401


# --- Task 3: POST /api/data/erase — the typed delete-all that keeps the account ---------------

#: What the erase empties, in deletion order (D-06). ``users``, ``credentials`` and ``sessions``
#: are deliberately absent: the login and the passkeys survive.
ERASED_TABLES = (
    "note_tags",
    "note_connections",
    "notes",
    "tags",
    "commitments",
    "appointments",
    "shares",
)
KEPT_TABLES = ("users", "credentials", "sessions")
#: Tables emptied by the erase that are not bulk-deleted (the audio rows go with their files).
ALSO_EMPTYED = ("audio_files",)
#: Nothing that the user wrote may end up in the log line (D-13).
NOTE_TEXTS = (
    "Voz ditada",
    "Corpo limpo da voz.",
    RAW_MARKER,
    ORIGINAL_MARKER,
    "Falei do sono.",
    "Caminhar três vezes",
)


def _table_counts(engine: Engine) -> dict[str, int]:
    tables = (*ERASED_TABLES, *ALSO_EMPTYED, *KEPT_TABLES)
    return {table: _count(engine, table) for table in tables}


def _seed_full(stt_client: TestClient, db_session: Session) -> dict[str, dict[str, object]]:
    """The seed of D-05 plus everything D-06 removes on top: a registered passkey, the AI consent
    and the date of the next appointment."""
    s = _seed(stt_client)
    db_session.expire_all()
    owner = db_session.query(User).one()
    db_session.add(
        Credential(
            user_id=owner.id,
            credential_id=b"\x01" * 16,
            public_key=b"\x02" * 32,
            sign_count=0,
            transports="internal",
            name="Test passkey",
        )
    )
    db_session.commit()
    assert stt_client.post("/api/ai/consent").status_code == 204
    res = stt_client.patch("/api/appointments/next", json={"next_appointment_on": "2027-01-02"})
    assert res.status_code == 200, res.text
    assert res.json() == {"next_appointment_on": "2027-01-02"}
    return s


def test_erase_wrong_word_changes_nothing(
    stt_client: TestClient, db_session: Session, raw_engine: Engine, audio_dir: Path
) -> None:
    _seed_full(stt_client, db_session)
    before = _table_counts(raw_engine)
    assert before["notes"] == 3 and before["users"] == 1 and before["credentials"] == 1
    for wrong in ("apagar", "Apagar", "APAGAR ", " APAGAR", "APAGAR TUDO", "delete", "x"):
        res = stt_client.post("/api/data/erase", json={"confirm": wrong})
        assert res.status_code == 422, wrong
        assert res.json() == {"detail": "confirm_mismatch"}, wrong
    # The body itself is validated: a missing, empty, over-long or non-string word is a 422 too.
    for body in ({}, {"confirm": ""}, {"confirm": "x" * 17}, {"confirm": 1}):
        res = stt_client.post("/api/data/erase", json=body)
        assert res.status_code == 422 and isinstance(res.json()["detail"], list), body
    assert _table_counts(raw_engine) == before
    assert len(list(audio_dir.glob("*.bin"))) == 1  # the encrypted file is still there


def test_erase_needs_a_session_and_a_same_origin_request(
    stt_client: TestClient, db_session: Session, raw_engine: Engine, settings: Settings
) -> None:
    _seed_full(stt_client, db_session)
    before = _table_counts(raw_engine)
    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.post("/api/data/erase", json={"confirm": "APAGAR"}).status_code == 401
    for headers in ({"Origin": "https://evil.example"}, {"Sec-Fetch-Site": "cross-site"}):
        res = stt_client.post("/api/data/erase", json={"confirm": "APAGAR"}, headers=headers)
        assert res.status_code == 403, headers
        assert res.json() == {"detail": "origin not allowed"}, headers
    assert _table_counts(raw_engine) == before  # a forged or cross-site request erases nothing
    assert stt_client.get("/api/data").json()["notes"] == 3


def test_erase_removes_everything_but_the_account(
    stt_client: TestClient,
    db_session: Session,
    raw_engine: Engine,
    audio_dir: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="between_sessions")
    _seed_full(stt_client, db_session)
    (bin_file,) = list(audio_dir.glob("*.bin"))
    assert bin_file.exists()
    before = _table_counts(raw_engine)
    assert {t: before[t] for t in ERASED_TABLES} == {
        "note_tags": 5,  # 2 + 2 + 1 tag links across the three notes (4 distinct tags)
        "note_connections": 1,
        "notes": 3,
        "tags": 4,
        "commitments": 2,
        "appointments": 1,
        "shares": 1,
    }
    assert before["audio_files"] == 1 and before["sessions"] >= 1

    res = stt_client.post("/api/data/erase", json={"confirm": "APAGAR"})
    assert res.status_code == 204, res.text
    assert res.content == b""
    assert res.headers["cache-control"] == "no-store"

    # Every API reads empty afterwards…
    assert stt_client.get("/api/notes").json() == []
    assert stt_client.get("/api/tags").json() == []
    assert stt_client.get("/api/appointments").json()["sessions"] == []
    assert stt_client.get("/api/shares").json() == []
    assert stt_client.get("/api/ai/status").json()["consent"] == {"given": False, "at": None}
    assert stt_client.get("/api/appointments/next").json()["next_appointment_on"] is None
    assert stt_client.get("/api/data").json() == {
        "notes": 0,
        "audio_files": 0,
        "tags": 0,
        "sessions": 0,
        "commitments": 0,
        "active_links": 0,
    }
    # …the encrypted audio file is gone from disk (files first, T-05-16)…
    assert list(audio_dir.glob("*.bin")) == [] and not bin_file.exists()
    # …every patient table is empty while the account, the passkey and the session stay.
    after = _table_counts(raw_engine)
    assert {t: after[t] for t in (*ERASED_TABLES, *ALSO_EMPTYED)} == {
        t: 0 for t in (*ERASED_TABLES, *ALSO_EMPTYED)
    }
    assert after["users"] == 1 and after["credentials"] == 1
    assert after["sessions"] == before["sessions"] >= 1
    # Idempotent: a second erase answers 204 again and changes nothing.
    assert stt_client.post("/api/data/erase", json={"confirm": "APAGAR"}).status_code == 204
    assert _table_counts(raw_engine) == after
    # The same session cookie still answers, the passkey is still registered, and a fresh login
    # with the owner password still works: the account survived (D-06).
    assert stt_client.get("/api/notes").status_code == 200
    (credential,) = stt_client.get("/api/auth/credentials").json()
    assert credential["name"] == "Test passkey"
    assert stt_client.post("/api/auth/login", json={"password": OWNER_PASSWORD}).status_code == 200
    assert stt_client.get("/api/notes").status_code == 200
    # The log line carries counts only — never a note text, a hash or a key (D-13).
    assert "data erased notes=3 audio=1 sessions=1 shares=1" in caplog.text
    for never in (*NOTE_TEXTS, OWNER_PASSWORD, TEST_KEY):
        assert never not in caplog.text, never


def test_erase_table_list_covers_every_patient_table() -> None:
    from app import models
    from app.privacy import service

    assert service.ERASE_WORD == "APAGAR"
    assert service.ERASED_TABLES == ERASED_TABLES
    assert set(KEPT_TABLES).isdisjoint(service.ERASED_TABLES)
    # Every table of the schema that is not the account or an ephemeral WebAuthn challenge is
    # emptied by the erase: the bulk-deleted list plus the audio rows that go with their files.
    schema = set(models.Base.metadata.tables) - {"webauthn_challenges"}
    assert schema - set(KEPT_TABLES) == set(ERASED_TABLES) | set(ALSO_EMPTYED)
