"""Phase 4 features over local pre-filters (plan 04-01 Task 4, D-02…D-05, AIS-01…03, AGD-06):
organize preview, tag suggestions, connection suggestions among the local candidates, the hybrid
pattern radar (GET local / POST synthesis), reflective questions saved on the note, and the
agenda grouped by theme. Every route: 404 for a foreign note, 422 over the caps, 503 when the
provider fails, and nothing written except ``notes.ai_questions``.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.llm import fake_provider
from app.llm.base import LLMError
from app.models import Note, User

NOW = datetime.now(UTC)


def _days_ago(days: int) -> str:
    return (NOW - timedelta(days=days)).isoformat()


def _note(
    client: TestClient,
    body: str = "Nota de teste",
    tags: list[str] | None = None,
    days_ago: int = 0,
    **extra: Any,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": _days_ago(days_ago),
    }
    if tags is not None:
        payload["tags"] = tags
    payload.update(extra)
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


def _iso_week(value: str) -> tuple[int, int]:
    iso = datetime.fromisoformat(value).isocalendar()
    return (iso[0], iso[1])


FEATURE_PATHS = [
    "/api/ai/notes/{id}/organize",
    "/api/ai/notes/{id}/rewrite",
    "/api/ai/notes/{id}/tags",
    "/api/ai/notes/{id}/connections",
    "/api/ai/notes/{id}/patterns",
    "/api/ai/notes/{id}/questions",
]


# --- organize (AIS-01, D-04) --------------------------------------------------------------


def test_organize_returns_a_preview_and_never_writes_the_note(ai_client: TestClient) -> None:
    note = _note(
        ai_client,
        "  texto   bagunçado\nda nota ",
        tags=["ansiedade"],
        source="voice",
        raw_transcript="  texto   bagunçado\nda nota ",
    )
    note_id = int(note["id"])
    _consent(ai_client)
    text = "  Percebi que penso tanto   antes de agir\nque travo.  "
    res = ai_client.post(f"/api/ai/notes/{note_id}/organize", json={"text": text})
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"body"}
    assert res.json()["body"] == "Percebi que penso tanto antes de agir que travo."
    assert fake_provider.call_count() == 1
    call = fake_provider.calls()[0]
    assert call["task"] == "organize"
    assert _data_of(call) == {"text": text}  # only the sent text, nothing read from the note
    after = ai_client.get(f"/api/notes/{note_id}").json()
    assert after["body"] == note["body"] and after["raw_transcript"] == note["raw_transcript"]
    assert after["tags"] == note["tags"] and after["ai_questions"] is None
    # The preview lives on the client until Aceitar PATCHes ``body`` (the Phase 3 route).
    assert (
        ai_client.patch(f"/api/notes/{note_id}", json={"body": res.json()["body"]}).status_code
        == 200
    )
    assert ai_client.get(f"/api/notes/{note_id}").json()["raw_transcript"] == note["raw_transcript"]


def test_organize_input_limits(ai_client: TestClient) -> None:
    note_id = int(_note(ai_client)["id"])
    _consent(ai_client)
    res = ai_client.post(f"/api/ai/notes/{note_id}/organize", json={"text": "x" * 6001})
    assert res.status_code == 422 and res.json() == {"detail": "ai_input_too_large"}
    assert fake_provider.call_count() == 0
    for body in ({"text": ""}, {"text": "   "}, {"text": "ok", "extra": 1}, {}, {"text": 5}):
        assert ai_client.post(f"/api/ai/notes/{note_id}/organize", json=body).status_code == 422
    assert fake_provider.call_count() == 0
    assert (
        ai_client.post(f"/api/ai/notes/{note_id}/organize", json={"text": "x" * 6000}).status_code
        == 200
    )


# --- tags (D-17) --------------------------------------------------------------------------


def test_tags_are_at_most_five_capitalized_and_minus_the_existing_ones(
    ai_client: TestClient,
) -> None:
    note = _note(ai_client, tags=["sono"])
    note_id = int(note["id"])
    _consent(ai_client)
    fake_provider.script(
        {
            "crisis": False,
            "tags": [
                "ansiedade",
                "Ansiedade",
                "trabalho",
                "TRABALHO",
                "família",
                "culpa",
                "sono",
                "raiva",
            ],
        }
    )
    res = ai_client.post(f"/api/ai/notes/{note_id}/tags", json={})
    assert res.status_code == 200, res.text
    assert res.json() == {"tags": ["Ansiedade", "Trabalho", "Família", "Culpa", "Raiva"]}
    assert _data_of(fake_provider.calls()[0])["tags"] == ["Sono"]  # the note's tags were sent
    # Canned output, nothing left after removing the existing tag.
    assert ai_client.post(f"/api/ai/notes/{note_id}/tags", json={}).json() == {
        "tags": ["Ansiedade", "Trabalho"]
    }
    # Suggestions are never written: the note keeps its own tags until the client accepts.
    assert [t["name"] for t in ai_client.get(f"/api/notes/{note_id}").json()["tags"]] == ["Sono"]


# --- connections (D-02: the local candidates are the only source of ids) ------------------


@pytest.fixture
def web(ai_client: TestClient) -> dict[str, int]:
    """a shares 2 tags with b, 1 with c, none with d; e is already linked to a."""
    ids = {
        "a": int(_note(ai_client, "Nota A", ["ansiedade", "trabalho"])["id"]),
        "b": int(_note(ai_client, "Nota B", ["Ansiedade", "Trabalho"], days_ago=1)["id"]),
        "c": int(_note(ai_client, "Nota C", ["trabalho"], days_ago=2)["id"]),
        "d": int(_note(ai_client, "Nota D", None, days_ago=3)["id"]),
        "e": int(_note(ai_client, "Nota E", ["ansiedade"], days_ago=4)["id"]),
    }
    assert (
        ai_client.post(
            f"/api/notes/{ids['a']}/connections", json={"other_id": ids["e"]}
        ).status_code
        == 201
    )
    _consent(ai_client)
    return ids


def test_connections_come_only_from_the_local_candidates(
    ai_client: TestClient, web: dict[str, int]
) -> None:
    res = ai_client.post(f"/api/ai/notes/{web['a']}/connections", json={})
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"suggestions"}
    suggestions = res.json()["suggestions"]
    assert all(set(s) == {"note_id", "reason"} for s in suggestions)
    # The canned output picks the first two candidates of the Phase 3 ranking (shared tags, date).
    assert [s["note_id"] for s in suggestions] == [web["b"], web["c"]]
    assert all(len(s["reason"]) <= 140 for s in suggestions)
    data = _data_of(fake_provider.calls()[0])
    assert [c["id"] for c in data["candidates"]] == [
        web["b"],
        web["c"],
        web["d"],
    ]  # never e (linked)
    assert all(set(c) == {"id", "title", "tags", "excerpt"} for c in data["candidates"])
    assert data["note"]["id"] == web["a"]
    # Nothing was linked.
    assert [c["id"] for c in ai_client.get(f"/api/notes/{web['a']}/connections").json()] == [
        web["e"]
    ]


def test_connections_refuse_ids_outside_the_candidates(
    ai_client: TestClient, web: dict[str, int]
) -> None:
    for bad in (999999, web["a"], web["e"]):  # unknown, self, already linked (not a candidate)
        fake_provider.script(
            {"crisis": False, "suggestions": [{"note_id": bad, "reason": "mesmo tema"}]},
            {"crisis": False, "suggestions": [{"note_id": bad, "reason": "mesmo tema"}]},
        )
        res = ai_client.post(f"/api/ai/notes/{web['a']}/connections", json={})
        assert res.status_code == 422 and res.json() == {"detail": "ai_output_refused"}, bad
    assert fake_provider.call_count() == 6  # exactly one retry per refusal


def test_connections_without_candidates_answer_empty_without_a_call(ai_client: TestClient) -> None:
    lone = int(_note(ai_client, "Sozinha")["id"])
    other = int(_note(ai_client, "Outra", days_ago=1)["id"])
    assert (
        ai_client.post(f"/api/notes/{lone}/connections", json={"other_id": other}).status_code
        == 201
    )
    _consent(ai_client)
    res = ai_client.post(f"/api/ai/notes/{lone}/connections", json={})
    assert res.status_code == 200 and res.json() == {"suggestions": []}
    assert fake_provider.call_count() == 0


# --- patterns (AGD-06, D-03): local radar from SQL + on-demand synthesis -------------------


@pytest.fixture
def radar(ai_client: TestClient) -> dict[str, Any]:
    """Ansiedade on a (0 d), b (3 d), c (10 d) and old (100 d, outside the window); Trabalho on c
    and d (20 d); e linked to a."""
    notes = {
        "a": _note(ai_client, "Nota A", ["ansiedade"], days_ago=0),
        "b": _note(ai_client, "Nota B", ["ansiedade"], days_ago=3),
        "c": _note(ai_client, "Nota C", ["ansiedade", "trabalho"], days_ago=10),
        "d": _note(ai_client, "Nota D", ["trabalho"], days_ago=20),
        "old": _note(ai_client, "Nota velha", ["ansiedade"], days_ago=100),
        "e": _note(ai_client, "Nota E", None, days_ago=30),
    }
    ids = {k: int(v["id"]) for k, v in notes.items()}
    assert (
        ai_client.post(
            f"/api/notes/{ids['a']}/connections", json={"other_id": ids["e"]}
        ).status_code
        == 201
    )
    return {"ids": ids, "notes": notes}


def _weeks(notes: dict[str, Any], *keys: str) -> int:
    return len({_iso_week(notes[k]["occurred_at"]) for k in keys})


def test_get_patterns_is_pure_sql_without_consent_or_provider(
    ai_client: TestClient, radar: dict[str, Any]
) -> None:
    ids, notes = radar["ids"], radar["notes"]
    res = ai_client.get(f"/api/ai/notes/{ids['a']}/patterns")  # no consent given yet
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"local"}
    assert res.headers["cache-control"] == "no-store"
    local = res.json()["local"]
    assert all(
        set(item) == {"kind", "tag", "count", "weeks", "note_ids", "notes"} for item in local
    )

    def refs(*keys: str) -> list[dict[str, object]]:  # the titles the radar links to, never a body
        return [{"id": ids[k], "title": notes[k]["title"]} for k in keys]

    assert local[0] == {
        "kind": "tag",
        "tag": "Ansiedade",
        "count": 3,  # a, b, c (the 100-day-old note is outside the 12-week window)
        "weeks": _weeks(notes, "a", "b", "c"),
        "note_ids": [ids["a"], ids["b"], ids["c"]],  # newest first
        "notes": refs("a", "b", "c"),
    }
    assert local[1] == {
        "kind": "tag",
        "tag": "Trabalho",  # a neighbour tag: it shares a note (c) with Ansiedade in the window
        "count": 2,
        "weeks": _weeks(notes, "c", "d"),
        "note_ids": [ids["c"], ids["d"]],
        "notes": refs("c", "d"),
    }
    assert local[2] == {
        "kind": "linked",  # the "Conectada a N notas" line
        "tag": "",
        "count": 1,
        "weeks": _weeks(notes, "e"),
        "note_ids": [ids["e"]],
        "notes": refs("e"),
    }
    assert fake_provider.call_count() == 0
    assert ai_client.get("/api/ai/status").json()["consent"]["given"] is False


def test_post_patterns_synthesizes_over_the_recurrence_notes(
    ai_client: TestClient, radar: dict[str, Any]
) -> None:
    ids = radar["ids"]
    _consent(ai_client)
    res = ai_client.post(f"/api/ai/notes/{ids['a']}/patterns", json={})
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"local", "synth", "note_ids", "related"}
    assert (
        res.json()["local"] == ai_client.get(f"/api/ai/notes/{ids['a']}/patterns").json()["local"]
    )
    assert res.json()["synth"] == "Ansiedade e trabalho aparecem juntos nas últimas semanas."
    assert len(res.json()["synth"]) <= 360
    assert res.json()["note_ids"] == [ids["a"], ids["b"], ids["c"]]  # canned: first three sent
    # The "Notas relacionadas" links carry the titles of exactly the synthesized ids, in order.
    assert res.json()["related"] == [
        {"id": ids[k], "title": radar["notes"][k]["title"]} for k in ("a", "b", "c")
    ]
    data = _data_of(fake_provider.calls()[0])
    assert fake_provider.calls()[0]["task"] == "patterns"
    assert [n["id"] for n in data["notes"]] == [ids["a"], ids["b"], ids["c"], ids["d"], ids["e"]]
    assert all(set(n) == {"id", "title", "tags"} for n in data["notes"])
    assert data["local"] == res.json()["local"]
    assert ids["old"] not in [n["id"] for n in data["notes"]]
    # A lone note (no tags, no connections) has nothing to synthesize: local answers, no call.
    lone = int(_note(ai_client, "Sozinha", days_ago=1)["id"])
    before = fake_provider.call_count()
    res = ai_client.post(f"/api/ai/notes/{lone}/patterns", json={})
    assert res.status_code == 200
    assert res.json() == {"local": [], "synth": "", "note_ids": [], "related": []}
    assert fake_provider.call_count() == before
    # Refusals and provider failures.
    fake_provider.script({"crisis": False, "synth": "x" * 361, "note_ids": []})
    fake_provider.script({"crisis": False, "synth": "x" * 361, "note_ids": []})
    assert ai_client.post(f"/api/ai/notes/{ids['a']}/patterns", json={}).status_code == 422
    fake_provider.script({"crisis": False, "synth": "ok", "note_ids": [ids["old"]]})
    fake_provider.script({"crisis": False, "synth": "ok", "note_ids": [ids["old"]]})
    assert ai_client.post(f"/api/ai/notes/{ids['a']}/patterns", json={}).status_code == 422
    fake_provider.script(LLMError("down"))
    res = ai_client.post(f"/api/ai/notes/{ids['a']}/patterns", json={})
    assert res.status_code == 503 and res.json() == {"detail": "ai_unavailable"}
    assert (
        fake_provider.call_count() == before + 5
    )  # 2 + 2 refused (one retry each) + 1 provider error (no retry)
    # Nothing was written on the note.
    note = ai_client.get(f"/api/notes/{ids['a']}").json()
    assert note["ai_questions"] is None and note["body"] == radar["notes"]["a"]["body"]


# --- crisis (D-07): every feature route answers the CVV shape, shortcuts included ----------


def test_a_crisis_note_answers_crisis_on_every_route_even_when_there_is_nothing_to_do(
    ai_client: TestClient,
) -> None:
    """A lone crisis note (no tags, no candidates, the only agenda item) must still get the
    crisis answer from patterns, connections and themes — the pre-filter shortcuts may not
    skip the crisis check, and nothing reaches the provider (D-07)."""
    crisis = int(_note(ai_client, "Estou pensando em me matar\nNão aguento mais.")["id"])
    _consent(ai_client)
    before = fake_provider.call_count()
    for path in ("patterns", "connections", "questions"):
        res = ai_client.post(f"/api/ai/notes/{crisis}/{path}", json={})
        assert res.status_code == 200, res.text
        assert res.json() == {"crisis": True}, path
    res = ai_client.post("/api/ai/agenda/themes", json={})
    assert res.status_code == 200 and res.json() == {"crisis": True}
    assert fake_provider.call_count() == before
    # The lone-note shortcut (no recurrence, no call) still applies to a calm note.
    calm = int(_note(ai_client, "Sozinha e tranquila")["id"])
    assert ai_client.post(f"/api/ai/notes/{calm}/patterns", json={}).json() == {
        "local": [],
        "synth": "",
        "note_ids": [],
        "related": [],
    }
    assert ai_client.post(f"/api/ai/notes/{calm}/connections", json={}).json() == {
        "suggestions": []
    }
    assert fake_provider.call_count() == before


# --- questions (AIS-03, D-05): the only write -------------------------------------------


def test_questions_are_stored_on_the_note_and_overwritten(ai_client: TestClient) -> None:
    note = _note(ai_client, "Nota para perguntas", ["ansiedade"])
    other = _note(ai_client, "Outra nota", ["trabalho"], days_ago=2)
    note_id = int(note["id"])
    assert (
        ai_client.post(
            f"/api/notes/{note_id}/connections", json={"other_id": other["id"]}
        ).status_code
        == 201
    )
    _consent(ai_client)
    res = ai_client.post(f"/api/ai/notes/{note_id}/questions", json={})
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"questions"}
    questions = res.json()["questions"]
    assert 1 <= len(questions) <= 2 and all(q.endswith("?") for q in questions)
    read = ai_client.get(f"/api/notes/{note_id}").json()
    assert read["ai_questions"] == questions
    assert read["ai_questions_at"].endswith("Z")
    first_at = read["ai_questions_at"]
    assert _data_of(fake_provider.calls()[0])["connections"] == ["Outra nota"]
    assert _data_of(fake_provider.calls()[0])["recent_tags"] == ["Ansiedade", "Trabalho"]
    assert _data_of(fake_provider.calls()[0])["tags"] == ["Ansiedade"]
    # A second call overwrites the saved questions.
    fake_provider.script({"crisis": False, "questions": ["O que mudou desde então?"]})
    res = ai_client.post(f"/api/ai/notes/{note_id}/questions", json={})
    assert res.json() == {"questions": ["O que mudou desde então?"]}
    read = ai_client.get(f"/api/notes/{note_id}").json()
    assert read["ai_questions"] == ["O que mudou desde então?"]
    assert read["ai_questions_at"] >= first_at
    # Nothing else was written.
    assert read["body"] == note["body"] and read["raw_transcript"] == note["raw_transcript"]
    assert read["tags"] == note["tags"] and read["status"] == note["status"]
    assert ai_client.get(f"/api/notes/{other['id']}").json()["ai_questions"] is None
    assert [c["id"] for c in ai_client.get(f"/api/notes/{note_id}/connections").json()] == [
        int(other["id"])
    ]


# --- themes (D-04): the current agenda read server-side ---------------------------------


@pytest.fixture
def agenda(ai_client: TestClient) -> dict[str, int]:
    """p1, p2 pending; r1 rolled (rola); x already cited (not on the agenda)."""
    ids = {
        "p1": int(_note(ai_client, "Reunião difícil", ["trabalho"], days_ago=1)["id"]),
        "p2": int(_note(ai_client, "Fim de semana em família", ["família"], days_ago=5)["id"]),
        "r1": int(_note(ai_client, "Reunião de novo", ["trabalho"], days_ago=2)["id"]),
        "x": int(_note(ai_client, "Já citada", ["trabalho"], days_ago=0)["id"]),
    }
    assert ai_client.patch(f"/api/notes/{ids['r1']}", json={"status": "rola"}).status_code == 200
    assert ai_client.patch(f"/api/notes/{ids['x']}", json={"status": "citado"}).status_code == 200
    _consent(ai_client)
    return ids


def test_themes_partition_the_current_agenda(ai_client: TestClient, agenda: dict[str, int]) -> None:
    res = ai_client.post("/api/ai/agenda/themes", json={})
    assert res.status_code == 200, res.text
    assert set(res.json()) == {"groups"}
    groups = res.json()["groups"]
    assert all(set(g) == {"title", "note_ids"} for g in groups)
    assert all(len(g["title"]) <= 40 for g in groups)
    # The canned output groups by first tag: every agenda item lands in exactly one group.
    assert [(g["title"], g["note_ids"]) for g in groups] == [
        ("Trabalho", [agenda["p1"], agenda["r1"]]),
        ("Família", [agenda["p2"]]),
    ]
    placed = sorted(n for g in groups for n in g["note_ids"])
    assert placed == sorted([agenda["p1"], agenda["p2"], agenda["r1"]])
    assert agenda["x"] not in placed
    data = _data_of(fake_provider.calls()[0])
    assert [i["id"] for i in data["items"]] == [agenda["p1"], agenda["p2"], agenda["r1"]]
    agenda_items = [n["id"] for n in ai_client.get("/api/appointments/next").json()["items"]]
    assert [i["id"] for i in data["items"]] == agenda_items  # same composition as the Pauta
    assert all(set(i) == {"id", "title", "tags"} for i in data["items"])
    # Themes never write: statuses are untouched.
    assert ai_client.get(f"/api/notes/{agenda['p1']}").json()["status"] == "para_levar"
    assert ai_client.get(f"/api/notes/{agenda['r1']}").json()["status"] == "rola"


def test_themes_refuse_a_broken_partition(ai_client: TestClient, agenda: dict[str, int]) -> None:
    for groups in (
        [{"title": "Tudo", "note_ids": [agenda["p1"], agenda["p2"]]}],  # r1 lost
        [
            {"title": "A", "note_ids": [agenda["p1"]]},
            {"title": "B", "note_ids": [agenda["p1"], agenda["p2"], agenda["r1"]]},
        ],
        [
            {"title": "A", "note_ids": [agenda["p1"], agenda["p2"], agenda["r1"], agenda["x"]]}
        ],  # not on the agenda
        [
            {"title": "x" * 41, "note_ids": [agenda["p1"]]},
            {"title": "ok", "note_ids": [agenda["p2"], agenda["r1"]]},
        ],
        [],
    ):
        fake_provider.script(
            {"crisis": False, "groups": groups}, {"crisis": False, "groups": groups}
        )
        res = ai_client.post("/api/ai/agenda/themes", json={})
        assert res.status_code == 422 and res.json() == {"detail": "ai_output_refused"}, groups
    fake_provider.script(LLMError("down"))
    assert ai_client.post("/api/ai/agenda/themes", json={}).status_code == 503


def test_themes_with_an_empty_agenda_answer_empty_without_a_call(ai_client: TestClient) -> None:
    _consent(ai_client)
    res = ai_client.post("/api/ai/agenda/themes", json={})
    assert res.status_code == 200 and res.json() == {"groups": []}
    assert fake_provider.call_count() == 0
    _note(ai_client, "Citada logo", days_ago=1, status="para_levar")
    cited = int(ai_client.get("/api/notes").json()[0]["id"])
    assert ai_client.patch(f"/api/notes/{cited}", json={"status": "nao_rolar"}).status_code == 200
    assert ai_client.post("/api/ai/agenda/themes", json={}).json() == {"groups": []}
    assert fake_provider.call_count() == 0
    # The client never sends the items: a body is ignored, the server reads the agenda.
    _note(ai_client, "Na pauta", days_ago=0)
    res = ai_client.post("/api/ai/agenda/themes", json={"items": [{"id": 1, "title": "fake"}]})
    assert res.status_code == 200 and set(res.json()) == {"groups"}


# --- isolation and access ---------------------------------------------------------------


def test_every_feature_route_answers_404_for_a_foreign_note(
    ai_client: TestClient, db_session: Session
) -> None:
    db_session.expire_all()
    other = User(username="other", password_hash="x")
    db_session.add(other)
    db_session.flush()
    foreign = Note(
        user_id=other.id,
        client_id=uuid4(),
        title="Alheia",
        body="Alheia",
        occurred_at=_days_ago(0),
        status="para_levar",
        source="text",
    )
    db_session.add(foreign)
    db_session.commit()
    fid = foreign.id
    _consent(ai_client)
    before = fake_provider.call_count()
    for path in FEATURE_PATHS:
        body = {"text": "um texto"} if path.endswith(("organize", "rewrite")) else {}
        res = ai_client.post(path.format(id=fid), json=body)
        assert res.status_code == 404 and res.json() == {"detail": "note not found"}, path
        res = ai_client.get(path.format(id=fid))
        assert res.status_code in (404, 405), path  # 405 where GET does not exist
    assert ai_client.get(f"/api/ai/notes/{fid}/patterns").status_code == 404
    assert ai_client.post("/api/ai/notes/999999/tags", json={}).status_code == 404
    assert fake_provider.call_count() == before  # a foreign note never reaches the provider


def test_get_patterns_requires_a_session_and_the_note(ai_settings: Any) -> None:
    from app.main import create_app

    with TestClient(create_app(ai_settings)) as anonymous:
        assert anonymous.get("/api/ai/notes/1/patterns").status_code == 401
        assert anonymous.post("/api/ai/agenda/themes", json={}).status_code == 401
