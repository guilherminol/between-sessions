"""✦ Reescrever (Phase 4 polish, owner-approved after the phone check):
``POST /api/ai/notes/{id}/rewrite`` goes through the same layers as organize — session, LGPD
consent, size cap, local crisis pre-check, pluggable provider, log without note text — and answers
a reformulated preview in the first person. The note changes only when the client PATCHes ``body``
with ``preserve_original``: the typed note's body is then snapshotted once in
``notes.original_body`` (migration ``0006_note_original_body``), never on a voice note
(``raw_transcript`` already is its original).
"""

from __future__ import annotations

import json
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from alembic import command
from app.ai import prompts, service
from app.config import Settings
from app.llm import fake_provider
from app.llm.base import LLMError
from app.models import Note
from tests.conftest import sql_scalar
from tests.test_ai_consent import _alembic, _columns, _trigger_names

PHASE_4A_HEAD = "0005_contained_ai"
PHASE_4B_HEAD = "0006_note_original_body"
PHASE_5A_HEAD = "0007_shares"  # Phase 5 share links: the head the deploy goes through

#: A typed thought that is hard to read: filler, no punctuation, rambling.
MESSY_TEXT = (
    "  tipo acho que nao consegui falar na reuniao   fiquei travada a cabeca em branco "
    "e depois fiquei me cobrando o dia todo  "
)


def _note(client: TestClient, body: str = "Nota de teste", **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": "2026-12-24T10:00:00Z",
        **extra,
    }
    res = client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return dict(res.json())


def _consent(client: TestClient) -> None:
    assert client.post("/api/ai/consent").status_code == 204


def _data_of(call: dict[str, Any]) -> dict[str, Any]:
    """The JSON data the service sent in the user prompt."""
    data = json.loads(call["user"].partition("\n\nDADOS:\n")[2])
    assert isinstance(data, dict)
    return data


def _rewrite(client: TestClient, note_id: int, text: str) -> Any:
    return client.post(f"/api/ai/notes/{note_id}/rewrite", json={"text": text})


# --- the preview (AIS-01 polish): nothing is written until Aceitar ------------------------


def test_rewrite_returns_a_reformulated_preview_and_never_writes_the_note(
    ai_client: TestClient,
) -> None:
    note = _note(ai_client, "Nota para reescrever", tags=["ansiedade"])
    note_id = int(note["id"])
    _consent(ai_client)
    res = _rewrite(ai_client, note_id, MESSY_TEXT)
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"body"}
    body: str = res.json()["body"]
    assert body.strip() == body and body  # stripped, not blank
    assert body != MESSY_TEXT and body != MESSY_TEXT.strip()  # clearly reformulated
    assert fake_provider.call_count() == 1
    call = fake_provider.calls()[0]
    assert call["task"] == "rewrite" and call["developer"] is None
    assert call["system"] == prompts.SYSTEM_RULES
    assert call["max_output_tokens"] == service.OUTPUT_TOKENS["rewrite"]
    assert _data_of(call) == {"text": MESSY_TEXT}  # only the sent text, nothing read from the note
    head, marker, _ = call["user"].partition("\n\nDADOS:\n")
    assert marker and head == prompts.TASK_INSTRUCTIONS["rewrite"]
    for needle in ("primeira pessoa", "não invente", "aconselhe", "JSON"):
        assert needle in head, needle
    # The note is untouched: the preview lives on the client until Aceitar PATCHes ``body``.
    after = ai_client.get(f"/api/notes/{note_id}").json()
    assert after["body"] == note["body"]
    assert after["original_body"] is None and after["raw_transcript"] is None
    assert after["ai_questions"] is None and after["tags"] == note["tags"]


def test_rewrite_obeys_the_organize_size_cap(ai_client: TestClient) -> None:
    note_id = int(_note(ai_client)["id"])
    _consent(ai_client)
    res = _rewrite(ai_client, note_id, "x" * 6001)
    assert res.status_code == 422 and res.json() == {"detail": "ai_input_too_large"}
    for bad in ({"text": ""}, {"text": "   "}, {"text": "ok", "extra": 1}, {}, {"text": 5}):
        assert ai_client.post(f"/api/ai/notes/{note_id}/rewrite", json=bad).status_code == 422, bad
    assert fake_provider.call_count() == 0
    assert _rewrite(ai_client, note_id, "x" * 6000).status_code == 200
    assert fake_provider.call_count() == 1


def test_rewrite_provider_error_is_503_without_content(ai_client: TestClient) -> None:
    note_id = int(_note(ai_client)["id"])
    _consent(ai_client)
    fake_provider.script(LLMError("secret provider body", status_code=500))
    res = _rewrite(ai_client, note_id, "Um texto")
    assert res.status_code == 503 and res.json() == {"detail": "ai_unavailable"}
    assert "secret" not in res.text
    assert ai_client.get(f"/api/notes/{note_id}").json()["body"] == "Nota de teste"


# --- the original text of a typed note (immutable snapshot, taken once) -------------------


def test_preserve_original_snapshots_the_typed_body_once_and_exposes_it(
    ai_client: TestClient,
) -> None:
    note = _note(ai_client, "Texto digitado original")
    note_id = int(note["id"])
    assert note["original_body"] is None  # on every read, null until the first AI accept
    res = ai_client.patch(
        f"/api/notes/{note_id}", json={"body": "Texto reescrito", "preserve_original": True}
    )
    assert res.status_code == 200, res.text
    assert res.json()["body"] == "Texto reescrito"
    assert res.json()["original_body"] == "Texto digitado original"
    # Immutable: a second AI accept, a plain edit, a title edit never touch the snapshot.
    second = ai_client.patch(
        f"/api/notes/{note_id}", json={"body": "Terceira versão", "preserve_original": True}
    )
    assert second.json()["original_body"] == "Texto digitado original"
    assert second.json()["body"] == "Terceira versão"
    plain = ai_client.patch(f"/api/notes/{note_id}", json={"body": "Quarta versão"})
    assert plain.json()["original_body"] == "Texto digitado original"
    assert plain.json()["body"] == "Quarta versão"
    # Restaurar original is a plain body edit with the snapshot read back.
    snapshot = ai_client.get(f"/api/notes/{note_id}").json()["original_body"]
    restored = ai_client.patch(f"/api/notes/{note_id}", json={"body": snapshot})
    assert restored.status_code == 200
    assert restored.json()["body"] == "Texto digitado original"
    assert restored.json()["original_body"] == "Texto digitado original"
    # The list carries it too (the sheet decides which drawer to show) and other notes do not.
    listed = {n["id"]: n for n in ai_client.get("/api/notes").json()}
    assert listed[note_id]["original_body"] == "Texto digitado original"
    other = int(_note(ai_client, "Editada à mão")["id"])
    edited = ai_client.patch(f"/api/notes/{other}", json={"body": "Editada à mão, ainda"})
    assert edited.status_code == 200 and edited.json()["original_body"] is None
    assert ai_client.get(f"/api/notes/{other}").json()["original_body"] is None
    # Accepting the very same text is no change: nothing to preserve, no drawer to show.
    same = int(_note(ai_client, "Já clara")["id"])
    res = ai_client.patch(
        f"/api/notes/{same}", json={"body": "Já clara", "preserve_original": True}
    )
    assert res.status_code == 200 and res.json()["original_body"] is None


def test_preserve_original_is_ignored_on_voice_notes(ai_client: TestClient) -> None:
    """A voice note already keeps its original: ``raw_transcript`` stays the immutable one."""
    note = _note(
        ai_client, "Texto limpo da voz", source="voice", raw_transcript="  texto sujo da voz "
    )
    note_id = int(note["id"])
    res = ai_client.patch(
        f"/api/notes/{note_id}", json={"body": "Texto reescrito", "preserve_original": True}
    )
    assert res.status_code == 200, res.text
    assert res.json()["original_body"] is None
    assert res.json()["raw_transcript"] == "  texto sujo da voz "
    assert res.json()["body"] == "Texto reescrito"


def test_the_snapshot_is_never_a_client_writable_key(ai_client: TestClient) -> None:
    note_id = int(_note(ai_client, "Original")["id"])
    assert (
        ai_client.patch(
            f"/api/notes/{note_id}", json={"body": "Nova", "preserve_original": True}
        ).status_code
        == 200
    )
    for payload in (
        {"original_body": "forjado"},
        {"body": "X", "original_body": "forjado"},
        {"preserve_original": True},  # the flag only makes sense with a new body
        {"title": "T", "preserve_original": True},
    ):
        res = ai_client.patch(f"/api/notes/{note_id}", json=payload)
        assert res.status_code == 422, payload
    read = ai_client.get(f"/api/notes/{note_id}").json()
    assert read["original_body"] == "Original" and read["body"] == "Nova"
    assert read["title"] == "Original"  # the refused payloads changed nothing
    assert ai_client.patch(f"/api/notes/{note_id}", json={"title": "T"}).status_code == 200
    assert ai_client.get(f"/api/notes/{note_id}").json()["original_body"] == "Original"
    # A foreign note: 404, nothing written.
    assert (
        ai_client.patch(
            "/api/notes/999999", json={"body": "X", "preserve_original": True}
        ).status_code
        == 404
    )


# --- migration 0006 + model ----------------------------------------------------------------


def test_migration_0006_round_trip(
    ai_settings: Settings, raw_engine: Engine, ai_client: TestClient
) -> None:
    cfg = _alembic(ai_settings)
    # At head (the client fixture migrated the encrypted file): one nullable column.
    assert _columns(raw_engine, "notes")["original_body"]["nullable"] is True
    note_id = int(_note(ai_client, "Nota que fica", tags=["ansiedade"])["id"])
    with ai_client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        note = db.get(Note, note_id)
        assert note is not None
        note.original_body = "Corpo anterior"
        db.commit()
    assert sql_scalar(raw_engine, f"SELECT original_body FROM notes WHERE id = {note_id}") == (
        "Corpo anterior"
    )
    # Downgrade to the Phase 4 head removes exactly that column.
    command.downgrade(cfg, PHASE_4A_HEAD)
    notes = _columns(raw_engine, "notes")
    assert "original_body" not in notes
    assert "ai_questions" in notes and "ai_questions_at" in notes  # the 0005 columns stay
    assert "raw_transcript" in notes and "appointment_id" in notes
    # notes was never rebuilt: the FTS5 triggers, the row and its child rows survive.
    assert {"notes_ai", "notes_ad", "notes_au"} <= _trigger_names(raw_engine)
    assert sql_scalar(raw_engine, f"SELECT body FROM notes WHERE id = {note_id}") == "Nota que fica"
    assert sql_scalar(raw_engine, "SELECT count(*) FROM note_tags") == 1
    with raw_engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == (
            PHASE_4A_HEAD
        )
    # Back to head on the same file (what the deploy goes through): null on every old row.
    command.upgrade(cfg, "head")
    assert "original_body" in _columns(raw_engine, "notes")
    with raw_engine.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == (
            PHASE_5A_HEAD  # head moved on with Phase 5; the 0006 column is still here
        )
    read = ai_client.get(f"/api/notes/{note_id}")
    assert read.status_code == 200 and read.json()["body"] == "Nota que fica"
    assert read.json()["original_body"] is None
    assert [t["name"] for t in read.json()["tags"]] == ["Ansiedade"]


def test_single_alembic_head_is_0007(ai_settings: Settings) -> None:
    from alembic.script import ScriptDirectory

    script = ScriptDirectory.from_config(_alembic(ai_settings))
    assert list(script.get_heads()) == [PHASE_5A_HEAD]


def test_model_maps_the_column() -> None:
    column = Note.__table__.c["original_body"]  # type: ignore[attr-defined]
    assert column.nullable is True
