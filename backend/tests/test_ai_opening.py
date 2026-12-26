"""✦ Sintetizar abertura (Phase 5, plan 05-02; SHR-02, AIS-04, PRV-05; D-02, D-13, D-14).

``POST /api/ai/share/opening`` goes through the Phase 4 layers as they are: session, LGPD
consent (403 ``ai_consent_required``), input caps, local crisis pre-check on every selected note
before any provider call, pluggable provider, strict ``json_schema``, deterministic validator with
one stricter retry, log line without note text. It answers 2–3 first-person lines written only
from the selected notes' titles, tags and ≤ 600-char excerpts (and the last commitments when
asked) — never from ``raw_transcript`` or ``original_body`` (D-01). The answer is preview text
only: nothing is stored (the share keeps whatever opening the user keeps in ``intro``).

``GET /api/ai/status`` also reports the configured STT model (``stt.model``) so the transparency
drawer of plan 05-07 never shows a client-side guess (D-07, PRV-04).
"""

from __future__ import annotations

import json
import logging
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import Engine, inspect, text

from app.ai import guardrails, prompts, service
from app.ai.guardrails import CrisisSignal, OutputInvalid, validate_output
from app.ai.schemas import OUTPUT_MODELS, output_schema
from app.config import Settings, get_settings
from app.llm import fake_provider
from app.llm.base import LLMError
from app.stt import get_provider

#: Unique fragments of the seeded texts, searched in prompts and logs.
NOTE_MARKER = "zx81-nota-da-semana"
RAW_MARKER = "zx81-transcrito-bruto"
ORIGINAL_MARKER = "zx81-texto-original"
TAG_MARKER = "zx81-tag-intima"
CRISIS_INPUT = "Estou pensando em me matar"

OPENING = "/api/ai/share/opening"


def _note(client: TestClient, body: str = "Nota de teste", **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": "2026-12-26T10:00:00Z",
        **extra,
    }
    res = client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return dict(res.json())


def _seed(client: TestClient, count: int, body: str = "Nota de teste", **extra: Any) -> list[int]:
    return [int(_note(client, body, **extra)["id"]) for _ in range(count)]


def _close_session(client: TestClient, commitments: list[str]) -> dict[str, Any]:
    """A closed session with the given commitments (what the Pauta lists as the last ones)."""
    res = client.post(
        "/api/appointments",
        json={"held_on": "2026-12-20T10:00:00Z", "commitments": commitments},
    )
    assert res.status_code == 201, res.text
    return dict(res.json())


def _consent(client: TestClient) -> None:
    assert client.post("/api/ai/consent").status_code == 204


def _opening(client: TestClient, note_ids: list[int], **extra: Any) -> Any:
    return client.post(OPENING, json={"note_ids": note_ids, **extra})


def _data_of(call: dict[str, Any] | None) -> dict[str, Any]:
    """The JSON data the service sent in the user prompt."""
    assert call is not None
    data = json.loads(call["user"].partition("\n\nDADOS:\n")[2])
    assert isinstance(data, dict)
    return data


def _table_counts(engine: Engine) -> dict[str, int]:
    """One row count per table of the encrypted file (``shares`` included when it exists)."""
    engine.dispose()
    with engine.connect() as conn:
        return {
            name: int(conn.execute(text(f'SELECT count(*) FROM "{name}"')).scalar() or 0)
            for name in inspect(engine).get_table_names()
        }


def _ai_log_lines(caplog: pytest.LogCaptureFixture) -> list[str]:
    return [r.getMessage() for r in caplog.records if r.name == "between_sessions.ai"]


# --- the answer: 2–3 first-person lines from the selected notes (SHR-02, D-02) ---------------


def test_opening_returns_two_or_three_first_person_lines_from_the_selected_notes(
    ai_client: TestClient,
) -> None:
    first = _note(ai_client, f"Reunião difícil {NOTE_MARKER}", tags=["ansiedade"])
    second = _note(ai_client, "Fim de semana em família", tags=["trabalho", "sono"])
    _consent(ai_client)
    res = _opening(ai_client, [int(second["id"]), int(first["id"])])
    assert res.status_code == 200, res.text
    assert res.headers["cache-control"] == "no-store"
    assert set(res.json()) == {"opening"}
    opening: str = res.json()["opening"]
    lines = opening.split("\n")
    assert 2 <= len(lines) <= 3
    for line in lines:
        assert line == line.strip() and line  # stripped, never a blank line
        assert line.endswith(".")
        # First person: it never addresses the patient (no "você"), it only states.
        assert "você" not in line.lower() and "voce" not in line.lower()
    assert guardrails.lexicon_hit(opening) is None and guardrails.detect_crisis(opening) is False
    assert len(opening) <= guardrails.MAX_OPENING_CHARS == 400
    # One provider call under the Phase 4 rules.
    assert fake_provider.call_count() == 1
    call = fake_provider.calls()[0]
    assert call["task"] == "opening" and call["developer"] is None
    assert call["system"] == prompts.SYSTEM_RULES
    assert call["max_output_tokens"] == service.OUTPUT_TOKENS["opening"] == 300
    head, marker, _ = call["user"].partition("\n\nDADOS:\n")
    assert marker and head == prompts.TASK_INSTRUCTIONS["opening"]
    for needle in ("2 a 3 linhas", "primeira pessoa", "aconselhar", "diagnosticar", "coaching"):
        assert needle in head, needle
    # Deterministic from the sent data: it talks about the tags of the selected notes.
    for tag in ("Ansiedade", "Trabalho", "Sono"):
        assert tag in opening, tag
    # The prompt data: the selected notes in the order sent — title, tags and excerpt only.
    data = _data_of(call)
    assert set(data) == {"notes", "commitments"} and data["commitments"] == []
    assert data["notes"] == [
        {
            "title": second["title"],
            "tags": ["Sono", "Trabalho"],
            "excerpt": "Fim de semana em família",
        },
        {
            "title": first["title"],
            "tags": ["Ansiedade"],
            "excerpt": f"Reunião difícil {NOTE_MARKER}",
        },
    ]


# --- the consent door (D-06, D-14, PRV-05) --------------------------------------------------


def test_opening_without_consent_is_403_with_zero_provider_calls(
    ai_client: TestClient, ai_settings: Settings
) -> None:
    from app.main import create_app

    note_id = _seed(ai_client, 1)[0]
    res = _opening(ai_client, [note_id])
    assert res.status_code == 403 and res.json() == {"detail": "ai_consent_required"}
    assert fake_provider.call_count() == 0
    with TestClient(create_app(ai_settings)) as anonymous:  # no session: 401 before anything
        assert anonymous.post(OPENING, json={"note_ids": [note_id]}).status_code == 401
    _consent(ai_client)
    assert _opening(ai_client, [note_id]).status_code == 200
    assert fake_provider.call_count() == 1
    # A revocation takes effect on the very next call.
    assert ai_client.delete("/api/ai/consent").status_code == 204
    assert _opening(ai_client, [note_id]).status_code == 403
    assert fake_provider.call_count() == 1


# --- unknown ids and the request shape -------------------------------------------------------


def test_opening_answers_404_for_an_unknown_or_foreign_id(ai_client: TestClient) -> None:
    own = _seed(ai_client, 1)[0]
    _consent(ai_client)
    for ids in ([999999], [own, 999999]):
        res = _opening(ai_client, ids)
        assert res.status_code == 404 and res.json() == {"detail": "note not found"}, ids
    assert fake_provider.call_count() == 0  # nothing is sent when any id is not the user's
    assert _opening(ai_client, [own]).status_code == 200


def test_opening_request_shape_is_validated(ai_client: TestClient) -> None:
    note_id = _seed(ai_client, 1)[0]
    _consent(ai_client)
    for bad in (
        {"note_ids": []},  # an empty selection is refused by the schema (min_length=1)
        {},
        {"note_ids": [note_id], "extra": 1},
        {"note_ids": ["um"]},
        {"note_ids": [note_id], "include_commitments": "sim"},
    ):
        res = ai_client.post(OPENING, json=bad)
        assert res.status_code == 422, bad
    assert fake_provider.call_count() == 0
    assert _opening(ai_client, [note_id], include_commitments=False).status_code == 200


# --- the input caps: ≤ 40 notes, ≤ 12 000 chars (R-13) ---------------------------------------


def test_opening_caps_the_selection_at_forty_notes(ai_client: TestClient) -> None:
    assert service.MAX_OPENING_NOTES == 40
    ids = _seed(ai_client, 41)
    _consent(ai_client)
    assert _opening(ai_client, ids[:40]).status_code == 200
    assert len(_data_of(fake_provider.calls()[0])["notes"]) == 40
    assert fake_provider.call_count() == 1
    res = _opening(ai_client, ids)
    assert res.status_code == 422 and res.json() == {"detail": "too_many_notes"}
    assert fake_provider.call_count() == 1  # refused before any read or provider call


def test_opening_input_cap_is_twelve_thousand_chars(ai_client: TestClient) -> None:
    assert service.MAX_OPENING_INPUT_CHARS == 12_000
    # 20 excerpts of ≤ 600 chars joined with newlines: 19 × 600 + 581 + 19 = exactly 12 000.
    ids = _seed(ai_client, 19, body="x" * 600)
    last = _note(ai_client, "y" * 581)["id"]
    _consent(ai_client)
    assert _opening(ai_client, [*ids, last]).status_code == 200
    assert fake_provider.call_count() == 1
    one_more = _note(ai_client, "y" * 582)["id"]  # one char more: 12 001
    res = _opening(ai_client, [*ids, one_more])
    assert res.status_code == 422 and res.json() == {"detail": "ai_input_too_large"}
    assert fake_provider.call_count() == 1
    # The commitments count too: 19 × 600 + 571 + 19 = 11 990 on its own, 12 011 with a 20-char
    # commitment (one more newline).
    _close_session(ai_client, ["z" * 20])
    shorter = _note(ai_client, "y" * 571)["id"]
    assert _opening(ai_client, [*ids, shorter]).status_code == 200
    res = _opening(ai_client, [*ids, shorter], include_commitments=True)
    assert res.status_code == 422 and res.json() == {"detail": "ai_input_too_large"}
    assert fake_provider.call_count() == 2


# --- the commitments: only when asked (D-01) ------------------------------------------------


def test_opening_includes_commitments_only_when_asked(ai_client: TestClient) -> None:
    _close_session(ai_client, ["Caminhar três vezes na semana", "Anotar o sono"])
    ids = _seed(ai_client, 1)
    _consent(ai_client)
    assert _opening(ai_client, ids).status_code == 200
    assert _data_of(fake_provider.last_call())["commitments"] == []
    assert "Caminhar" not in fake_provider.last_call()["user"]  # not even in the prompt
    assert _opening(ai_client, ids, include_commitments=True).status_code == 200
    call = fake_provider.calls()[1]
    data = _data_of(call)
    assert set(data) == {"notes", "commitments"}
    assert data["commitments"] == ["Caminhar três vezes na semana", "Anotar o sono"]
    assert "Anotar o sono" in call["user"]  # the texts travel in the prompt data, in order
    assert fake_provider.call_count() == 2


# --- D-01 / T-05-07: originals never enter the prompt ---------------------------------------


def test_opening_prompt_never_carries_the_raw_transcript_or_the_original_body(
    ai_client: TestClient,
) -> None:
    voice = _note(
        ai_client,
        f"Texto limpo da voz {NOTE_MARKER}",
        source="voice",
        raw_transcript=f"  {RAW_MARKER} com pausas  ",
    )
    typed = _note(ai_client, f"{ORIGINAL_MARKER} digitado às pressas")
    # A title of their own (``POST /api/notes`` derives it from the body; only PATCH sets it).
    for note_id, title in ((voice["id"], "Nota de voz"), (typed["id"], "Nota digitada")):
        assert ai_client.patch(f"/api/notes/{note_id}", json={"title": title}).status_code == 200
    accepted = {"body": "Versão reescrita à mão", "preserve_original": True}
    edited = ai_client.patch(f"/api/notes/{typed['id']}", json=accepted)
    assert edited.status_code == 200, edited.text
    assert edited.json()["original_body"] == f"{ORIGINAL_MARKER} digitado às pressas"
    _consent(ai_client)
    res = _opening(ai_client, [int(voice["id"]), int(typed["id"])])
    assert res.status_code == 200, res.text
    call = fake_provider.calls()[0]
    assert RAW_MARKER not in call["user"] and ORIGINAL_MARKER not in call["user"]
    assert RAW_MARKER not in res.text and ORIGINAL_MARKER not in res.text
    assert _data_of(call)["notes"] == [
        {"title": "Nota de voz", "tags": [], "excerpt": f"Texto limpo da voz {NOTE_MARKER}"},
        {"title": "Nota digitada", "tags": [], "excerpt": "Versão reescrita à mão"},
    ]


def test_opening_excerpt_is_capped_at_six_hundred_chars(ai_client: TestClient) -> None:
    body = "palavra " * 200  # 1 600 chars
    note_id = _note(ai_client, body)["id"]
    _consent(ai_client)
    assert _opening(ai_client, [note_id]).status_code == 200
    (item,) = _data_of(fake_provider.calls()[0])["notes"]
    assert item["excerpt"] == body[:600] and len(item["excerpt"]) == 600
    assert body[600:] not in fake_provider.calls()[0]["user"]  # the rest of the body never leaves


# --- the strict output schema ------------------------------------------------------------


def test_opening_output_schema_is_strict_with_both_fields_required() -> None:
    schema = output_schema("opening")
    assert schema["title"] == "opening" and schema["type"] == "object"
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(schema["properties"]) == {"crisis", "opening"}
    assert schema["properties"]["crisis"] == {"type": "boolean"}
    assert schema["properties"]["opening"] == {"type": "string"}
    with pytest.raises(ValidationError):
        OUTPUT_MODELS["opening"].model_validate({"crisis": False, "opening": "ok", "body": "x"})


def test_validate_opening_rules() -> None:
    """Blank → ≤ 400 chars → crisis → prescriptive / diagnostic / coaching / chatty; no
    content-ratio rule (the wording is the model's)."""
    good = "Essa semana pensei em Ansiedade e Trabalho.\nQuero levar isso para a sessão."
    assert validate_output("opening", {"crisis": False, "opening": f"  {good}  "}) == {
        "opening": good
    }
    assert validate_output("opening", {"crisis": False, "opening": "x" * 400}) == {
        "opening": "x" * 400
    }
    for bad, reason in (
        ("   ", "blank"),
        ("x" * 401, "too_long"),
        ("Essa semana foi difícil. Tente respirar fundo.", "prescriptive"),
        ("Essa semana vi que você tem ansiedade.", "diagnostic"),
        ("Minha meta da semana foi caminhar mais.", "coaching"),
        ("Claro! Vamos conversar sobre a minha semana.", "chatty"),
    ):
        with pytest.raises(OutputInvalid, match=reason):
            validate_output("opening", {"crisis": False, "opening": bad})
    with pytest.raises(CrisisSignal):
        validate_output(
            "opening", {"crisis": False, "opening": "Essa semana pensei em me machucar."}
        )
    with pytest.raises(CrisisSignal):
        validate_output("opening", {"crisis": True, "opening": ""})
    with pytest.raises(OutputInvalid, match="schema"):
        validate_output("opening", {"crisis": False, "body": "ok"})
    assert guardrails.MAX_OPENING_CHARS == 400


# --- the crisis pre-check: first, on every selected note, zero provider calls (D-07, T-05-06)


def test_opening_crisis_note_among_calm_notes_answers_the_block_with_zero_calls(
    ai_client: TestClient,
) -> None:
    calm = _seed(ai_client, 2)
    crisis_body = _note(ai_client, f"{CRISIS_INPUT} hoje {NOTE_MARKER}")["id"]
    # The signal in the title alone (a calm body) is enough: the whole note text is checked.
    crisis_title = _note(ai_client, "Uma nota calma")["id"]
    retitled = ai_client.patch(f"/api/notes/{crisis_title}", json={"title": CRISIS_INPUT})
    assert retitled.status_code == 200
    _consent(ai_client)
    for ids in ([crisis_body], [*calm[:1], crisis_body, *calm[1:]], [crisis_title]):
        res = _opening(ai_client, ids)
        assert res.status_code == 200, res.text
        assert res.json() == {"crisis": True}
        assert set(res.json()) == {"crisis"}  # the CVV block for the whole opening, nothing else
    assert fake_provider.call_count() == 0
    # The calm notes on their own still reach the provider.
    assert set(_opening(ai_client, calm).json()) == {"opening"}
    assert fake_provider.call_count() == 1
    # A crisis signal in a commitment is checked too (it is part of what would be sent).
    _close_session(ai_client, [f"{CRISIS_INPUT} amanhã"])
    assert _opening(ai_client, calm, include_commitments=True).json() == {"crisis": True}
    assert fake_provider.call_count() == 1


# --- nothing is written (D-02: preview text only) -------------------------------------------


def test_opening_writes_nothing(ai_client: TestClient, raw_engine: Engine) -> None:
    _close_session(ai_client, ["Anotar o sono"])
    ids = _seed(ai_client, 2, tags=[TAG_MARKER])
    before = {note_id: ai_client.get(f"/api/notes/{note_id}").json() for note_id in ids}
    _consent(ai_client)
    counts = _table_counts(raw_engine)
    assert _opening(ai_client, ids, include_commitments=True).status_code == 200
    for note_id, read in before.items():
        # body, tags, status, questions: everything exactly as read before the call.
        assert ai_client.get(f"/api/notes/{note_id}").json() == read
    assert _table_counts(raw_engine) == counts  # no row in any table (``shares`` included)


# --- provider error and the log line (D-13) -------------------------------------------------


def test_opening_provider_error_is_503_without_content(ai_client: TestClient) -> None:
    ids = _seed(ai_client, 1)
    _consent(ai_client)
    fake_provider.script(LLMError("secret provider body", status_code=500))
    res = _opening(ai_client, ids)
    assert res.status_code == 503 and res.json() == {"detail": "ai_unavailable"}
    assert "secret" not in res.text


def test_opening_log_line_carries_task_provider_model_and_outcome_only(
    ai_client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG, logger="between_sessions.ai")
    ids = _seed(ai_client, 1, tags=[TAG_MARKER])
    crisis = _note(ai_client, f"{CRISIS_INPUT} {NOTE_MARKER}")["id"]
    _consent(ai_client)
    assert _opening(ai_client, [crisis, *ids]).json() == {"crisis": True}
    assert _opening(ai_client, ids).status_code == 200
    lines = _ai_log_lines(caplog)
    assert len(lines) == 2, lines
    for line in lines:
        for needle in ("task=opening", "provider=fake", "model=fake-pt-BR", "elapsed_ms="):
            assert needle in line, line
        assert "refused_reason" not in line
    assert "outcome=crisis" in lines[0] and "outcome=ok" in lines[1]
    joined = "\n".join(lines).lower()
    for fragment in (
        NOTE_MARKER,
        "me matar",
        TAG_MARKER,
        "ansiedade",
        "pensei",
        "quero levar",
        "dados",
    ):
        assert fragment.lower() not in joined, fragment
    assert NOTE_MARKER not in caplog.text and "me matar" not in caplog.text


# --- the status contract: the STT model comes from the server (D-07, PRV-04) ---------------


def test_status_reports_the_configured_stt_model(
    ai_client: TestClient, ai_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    stt = ai_client.get("/api/ai/status").json()["stt"]
    assert stt == {"provider": "groq", "model": "whisper-large-v3-turbo", "local": False}
    assert stt["model"] == get_provider(ai_settings).model
    # The model follows the configured provider: the fake STT provider names its own.
    monkeypatch.setenv("STT_PROVIDER", "fake")
    get_settings.cache_clear()
    try:
        fake_stt = Settings()
        status = service.build_status(fake_stt, None)
        assert status.stt.model == get_provider(fake_stt).model == "fake-pt-BR"
        assert status.stt.provider == "fake" and status.stt.local is True
    finally:
        get_settings.cache_clear()
