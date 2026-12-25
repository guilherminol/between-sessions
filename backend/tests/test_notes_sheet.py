"""Phase 3 note sheet (AGD-03, AGD-05, D-04, D-07): PATCH /api/notes/{id} and the search filters.

The raw transcript is immutable; title, clean text, tags and status are editable; search goes
through the FTS5 index (diacritic-insensitive, ranked) and never 500s on user input.
"""

from __future__ import annotations

from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Note, User
from app.notes import repository, service
from app.schemas import NoteUpdate

#: The Phase 2 NoteRead fields plus the Phase 3 ``appointment_id`` (null until a session moves it),
#: the Phase 4 ``ai_questions``/``ai_questions_at`` (null until the Pergunta IA drawer runs) and
#: the Phase 4 polish ``original_body`` (the typed note's text before its first AI accept).
NOTE_KEYS = {
    "id",
    "client_id",
    "title",
    "body",
    "occurred_at",
    "status",
    "source",
    "raw_transcript",
    "tags",
    "has_audio",
    "created_at",
    "appointment_id",
    "ai_questions",
    "ai_questions_at",
    "original_body",
}
PHASE_2_NOTE_KEYS = NOTE_KEYS - {
    "appointment_id",
    "ai_questions",
    "ai_questions_at",
    "original_body",
}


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


def _titles(client: TestClient, query: str) -> list[str]:
    res = client.get(f"/api/notes{query}")
    assert res.status_code == 200, res.text
    return [str(n["title"]) for n in res.json()]


# --- PATCH /api/notes/{id} --------------------------------------------------------


def test_patch_updates_title_body_tags_and_status(client: TestClient, db_session: Session) -> None:
    note = _post(client, "Cansaço depois da reunião\nDetalhe.", tags=["ansiedade"])
    assert note["status"] == "para_levar"
    db_session.expire_all()
    before = db_session.get(Note, int(note["id"]))
    assert before is not None
    created_at, updated_before = before.created_at, before.updated_at
    res = client.patch(
        f"/api/notes/{note['id']}",
        json={
            "title": "Cansaço e trabalho",
            "body": "Texto limpo revisado",
            "tags": ["Cansaço", "trabalho"],
            "status": "rola",
        },
    )
    assert res.status_code == 200, res.text
    updated = res.json()
    assert updated["title"] == "Cansaço e trabalho"
    assert updated["body"] == "Texto limpo revisado"
    assert updated["status"] == "rola"
    assert [(t["name"], t["kind"]) for t in updated["tags"]] == [
        ("Cansaço", "emotion"),
        ("Trabalho", "trigger"),
    ]  # capitalized display names, sorted by lower(name)
    assert updated["raw_transcript"] is None and updated["client_id"] == note["client_id"]
    assert client.get(f"/api/notes/{note['id']}").json() == updated
    # Partial patches: only the keys sent change.
    res = client.patch(f"/api/notes/{note['id']}", json={"status": "nao_rolar"})
    assert res.status_code == 200 and res.json()["status"] == "nao_rolar"
    assert res.json()["title"] == "Cansaço e trabalho"
    assert res.json()["tags"] == updated["tags"]
    # Tags are replaced as a whole; [] clears them.
    res = client.patch(f"/api/notes/{note['id']}", json={"tags": ["culpa"]})
    assert [t["name"] for t in res.json()["tags"]] == ["Culpa"]
    res = client.patch(f"/api/notes/{note['id']}", json={"tags": []})
    assert res.json()["tags"] == []
    # An empty patch is a no-op.
    res = client.patch(f"/api/notes/{note['id']}", json={})
    assert res.status_code == 200 and res.json()["status"] == "nao_rolar"
    # A tag-only change still bumps updated_at (no column of `notes` changed for it).
    db_session.expire_all()
    row = db_session.get(Note, int(note["id"]))
    assert row is not None and row.updated_at > updated_before and row.created_at == created_at


def test_patch_refuses_raw_transcript(client: TestClient) -> None:
    raw = "  Percebi que penso tanto   antes de agir  "
    note = _post(
        client, "Percebi que penso tanto antes de agir", source="voice", raw_transcript=raw
    )
    res = client.patch(f"/api/notes/{note['id']}", json={"raw_transcript": "outra coisa"})
    assert res.status_code == 422, res.text
    assert "raw_transcript is immutable" in res.text
    # Even mixed with legitimate fields: the whole patch is refused, nothing changes.
    res = client.patch(
        f"/api/notes/{note['id']}",
        json={"title": "Novo título", "body": "Novo texto", "raw_transcript": None},
    )
    assert res.status_code == 422 and "raw_transcript is immutable" in res.text
    got = client.get(f"/api/notes/{note['id']}").json()
    assert got["title"] == "Percebi que penso tanto antes de agir"
    assert got["raw_transcript"] == raw
    # Editing the clean text keeps the raw transcript verbatim.
    res = client.patch(f"/api/notes/{note['id']}", json={"body": "Texto revisado"})
    assert res.status_code == 200
    assert res.json()["raw_transcript"] == raw and res.json()["body"] == "Texto revisado"
    # Unknown keys are refused too (the UI never sends them).
    assert client.patch(f"/api/notes/{note['id']}", json={"occurred_at": "x"}).status_code == 422


def test_patch_validates_limits(client: TestClient) -> None:
    note = _post(client, "Corpo")
    url = f"/api/notes/{note['id']}"
    for payload in (
        {"title": ""},
        {"title": "   "},
        {"title": "x" * 81},
        {"body": ""},
        {"body": "\n\t"},
        {"body": "x" * 20001},
        {"tags": ["a"] * 11},
        {"tags": ["x" * 41]},
        {"tags": ["ok", " "]},
        {"status": "concluido"},
        {"status": "PARA_LEVAR"},
    ):
        res = client.patch(url, json=payload)
        assert res.status_code == 422, payload
    assert client.get(url).json()["title"] == "Corpo"  # nothing was applied
    assert client.patch(url, json={"title": "x" * 80, "body": "x" * 20000}).status_code == 200
    assert client.patch("/api/notes/999999", json={"title": "x"}).status_code == 404
    assert client.patch("/api/notes/abc", json={"title": "x"}).status_code == 422


def test_patch_is_isolated_per_user(client: TestClient, db_session: Session) -> None:
    note = _post(client, "Do dono")
    other = User(username="intruder", password_hash="x")
    db_session.add(other)
    db_session.commit()
    with pytest.raises(HTTPException) as info:
        service.update_note(db_session, other, int(note["id"]), NoteUpdate(title="Roubado"))
    assert info.value.status_code == 404
    assert client.get(f"/api/notes/{note['id']}").json()["title"] == "Do dono"


# --- GET /api/notes?q=&tag=&status= --------------------------------------------------


def test_search_is_diacritic_insensitive_and_ranks_title_first(client: TestClient) -> None:
    title_hit = _post(
        client,
        "Cena de série disparou busca por certeza\nDetalhe do que aconteceu ontem à noite.",
        "2026-12-20T10:00:00Z",
    )
    body_hit = _post(
        client,
        "Culpa no domingo\nA certeza de que eu mereço descanso não veio; fiquei o dia todo "
        "com culpa e sem energia para nada, só pensando e repensando.",
        "2026-12-21T10:00:00Z",
    )
    _post(client, "Ansiedade de segunda\nAnsiedade forte.", "2026-12-22T10:00:00Z")
    assert _titles(client, "?q=certeza") == [title_hit["title"], body_hit["title"]]
    assert _titles(client, "?q=CERTEZA") == [title_hit["title"], body_hit["title"]]
    assert _titles(client, "?q=Certeza") == [title_hit["title"], body_hit["title"]]
    # Prefix matching and multi-token AND; a stray quote is data, never a 500.
    assert _titles(client, "?q=cert") == [title_hit["title"], body_hit["title"]]
    assert _titles(client, "?q=certeza culpa") == [body_hit["title"]]
    assert _titles(client, '?q="certeza') == [title_hit["title"], body_hit["title"]]
    assert _titles(client, "?q=domingo%20culpa") == [body_hit["title"]]
    assert _titles(client, "?q=ansiedade") == ["Ansiedade de segunda"]
    assert _titles(client, "?q=nada-que-existe") == []
    # The response items keep the Phase 2 NoteRead shape (plus appointment_id).
    res = client.get("/api/notes?q=certeza")
    assert set(res.json()[0]) == NOTE_KEYS and res.json()[0]["appointment_id"] is None


def test_search_syntax_error_falls_back_to_like(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _post(client, "Cena de série disparou busca por certeza")
    _post(client, "Culpa no domingo")
    # Raw FTS5 keywords and operators are escaped, so they are just tokens: 200, never 500.
    for q in ("AND OR -", '"', "NEAR(a b)", "a* OR b", "x NOT y", "(", "-", "*"):
        res = client.get("/api/notes", params={"q": q})
        assert res.status_code == 200, q
    assert _titles(client, "?q=" + "AND%20OR%20-") == []
    # Should the FTS5 engine still reject the expression, the LIKE fallback answers.
    monkeypatch.setattr(repository, "fts_query", lambda q: '"')  # a syntax error, on purpose
    assert _titles(client, "?q=certeza") == ["Cena de série disparou busca por certeza"]
    assert _titles(client, "?q=culpa") == ["Culpa no domingo"]
    assert _titles(client, "?q=domingo%20certeza") == []  # all tokens must appear (AND)
    # The fallback honours the other filters too.
    _post(client, "Certeza com tag", tags=["trabalho"], occurred_at="2026-12-24T10:00:00Z")
    assert _titles(client, "?q=certeza&tag=trabalho") == ["Certeza com tag"]
    assert _titles(client, "?q=certeza&status=citado") == []
    monkeypatch.undo()
    assert sorted(_titles(client, "?q=certeza")) == [
        "Cena de série disparou busca por certeza",
        "Certeza com tag",
    ]


def test_search_filters_by_tag_and_status(client: TestClient) -> None:
    _post(
        client,
        "Ansiedade de segunda",
        "2026-12-20T10:00:00Z",
        tags=["ansiedade", "trabalho"],
    )
    b = _post(client, "Trabalho em excesso", "2026-12-21T10:00:00Z", tags=["Trabalho"])
    c = _post(client, "Sem tags", "2026-12-22T10:00:00Z")
    client.patch(f"/api/notes/{b['id']}", json={"status": "rola"})
    client.patch(f"/api/notes/{c['id']}", json={"status": "citado"})
    assert _titles(client, "?tag=ansiedade") == ["Ansiedade de segunda"]
    assert _titles(client, "?tag=ANSIEDADE") == ["Ansiedade de segunda"]
    # The plain list stays newest first (12-21 before 12-20) whatever the casing or padding.
    assert _titles(client, "?tag=Trabalho") == ["Trabalho em excesso", "Ansiedade de segunda"]
    assert _titles(client, "?tag=trabalho%20") == ["Trabalho em excesso", "Ansiedade de segunda"]
    assert _titles(client, "?tag=TRABALHO%20%20") == ["Trabalho em excesso", "Ansiedade de segunda"]
    assert _titles(client, "?tag=inexistente") == []
    assert _titles(client, "?status=para_levar") == ["Ansiedade de segunda"]
    assert _titles(client, "?status=rola") == ["Trabalho em excesso"]
    assert _titles(client, "?status=citado") == ["Sem tags"]
    assert _titles(client, "?status=nao_rolar") == []
    assert client.get("/api/notes?status=qualquer").status_code == 422
    assert client.get("/api/notes?tag=" + "x" * 41).status_code == 422
    assert client.get("/api/notes?q=" + "x" * 201).status_code == 422
    # Combined: every filter narrows the result.
    assert _titles(client, "?tag=trabalho&status=rola") == ["Trabalho em excesso"]
    assert _titles(client, "?tag=trabalho&status=para_levar") == ["Ansiedade de segunda"]
    assert _titles(client, "?q=excesso&tag=trabalho&status=rola") == ["Trabalho em excesso"]
    assert _titles(client, "?q=segunda&tag=trabalho&status=rola") == []
    assert client.get("/api/notes?status=para_levar&count_only=1").json() == {"count": 1}
    assert client.get("/api/notes?status=rola&count_only=1").json() == {"count": 1}
    assert client.get("/api/notes?count_only=1").json() == {"count": 3}


def test_list_without_params_is_unchanged(client: TestClient) -> None:
    created = [
        _post(client, "nota um", "2026-12-20T10:00:00Z"),
        _post(client, "nota dois", "2026-12-23T10:00:00+02:00"),
        _post(client, "nota três", "2026-12-21T10:00:00Z", tags=["ansiedade"]),
    ]
    res = client.get("/api/notes")
    assert res.status_code == 200
    listed = res.json()
    assert [n["id"] for n in listed] == [created[1]["id"], created[2]["id"], created[0]["id"]]
    assert [n["occurred_at"] for n in listed] == [
        "2026-12-23T10:00:00+02:00",
        "2026-12-21T10:00:00Z",
        "2026-12-20T10:00:00Z",
    ]
    for item in listed:
        # Every Phase 2 field is there unchanged; the only addition is appointment_id (null).
        assert PHASE_2_NOTE_KEYS <= set(item) <= NOTE_KEYS
        assert item["appointment_id"] is None
        assert item["status"] == "para_levar" and item["source"] == "text"
        assert item["raw_transcript"] is None and item["has_audio"] is False
        assert item["original_body"] is None  # no AI accept yet on any of them
    assert listed[0]["tags"] == [] and listed[2]["tags"] == []
    tag = listed[1]["tags"]
    assert tag == [{"id": tag[0]["id"], "name": "Ansiedade", "kind": "emotion"}]
    # Empty params behave like no params.
    assert client.get("/api/notes?q=").json() == listed
    assert client.get("/api/notes?tag=").json() == listed
    assert client.get("/api/notes?status=").json() == listed
    assert client.get("/api/notes?q=%20%20").json() == listed
