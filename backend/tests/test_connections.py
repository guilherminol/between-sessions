"""Phase 3 connections (AGD-04, D-06, D-08): one-tap bidirectional links with local candidates.

One row per pair with ``note_a_id < note_b_id``; reads union both directions; candidates are
ranked by shared tags, then FTS5 rank, then date — nothing leaves the server.
"""

from __future__ import annotations

from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.connections import service
from app.models import Note, User, note_connections
from app.schemas import ConnectionCreate

CONNECTION_KEYS = {"id", "title", "occurred_at", "status", "source"}
CANDIDATE_KEYS = {"id", "title", "occurred_at", "source", "shared_tags", "snippet"}


def _post(
    client: TestClient,
    body: str,
    occurred_at: str = "2026-12-23T10:00:00Z",
    tags: list[str] | None = None,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "body": body,
        "client_id": str(uuid4()),
        "occurred_at": occurred_at,
    }
    if tags is not None:
        payload["tags"] = tags
    res = client.post("/api/notes", json=payload)
    assert res.status_code == 201, res.text
    return dict(res.json())


def _ids(client: TestClient, note_id: int) -> list[int]:
    res = client.get(f"/api/notes/{note_id}/connections")
    assert res.status_code == 200, res.text
    return [int(c["id"]) for c in res.json()]


def _other_user(db: Session) -> User:
    other = User(username="other", password_hash="x")
    db.add(other)
    db.flush()
    return other


def _note_of(db: Session, user: User, body: str) -> Note:
    note = Note(
        user_id=user.id,
        client_id=uuid4(),
        title=body.splitlines()[0][:80],
        body=body,
        occurred_at="2026-12-22T10:00:00Z",
        status="para_levar",
        source="text",
    )
    db.add(note)
    db.flush()
    return note


# --- link / unlink -------------------------------------------------------------------


def test_link_is_bidirectional_and_idempotent(client: TestClient) -> None:
    a = _post(client, "Nota A", "2026-12-20T10:00:00Z")
    b = _post(client, "Nota B", "2026-12-21T10:00:00Z")
    c = _post(client, "Nota C", "2026-12-22T10:00:00Z")
    a_id, b_id, c_id = int(a["id"]), int(b["id"]), int(c["id"])
    assert client.get(f"/api/notes/{a_id}/connections").json() == []

    res = client.post(f"/api/notes/{a_id}/connections", json={"other_id": b_id})
    assert res.status_code == 201, res.text
    listed = res.json()
    assert [x["id"] for x in listed] == [b_id]
    assert set(listed[0]) == CONNECTION_KEYS
    assert listed[0]["title"] == "Nota B" and listed[0]["status"] == "para_levar"
    assert listed[0]["source"] == "text" and listed[0]["occurred_at"].endswith("Z")
    # Visible from both sheets.
    assert _ids(client, b_id) == [a_id]
    assert client.get(f"/api/notes/{b_id}/connections").json()[0]["title"] == "Nota A"
    # Linking again answers 200 with the same list, from either side.
    res = client.post(f"/api/notes/{a_id}/connections", json={"other_id": b_id})
    assert res.status_code == 200 and [x["id"] for x in res.json()] == [b_id]
    res = client.post(f"/api/notes/{b_id}/connections", json={"other_id": a_id})
    assert res.status_code == 200 and [x["id"] for x in res.json()] == [a_id]
    # One row only, stored with a < b.
    with client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        rows = db.execute(select(note_connections)).all()
        assert [tuple(r) for r in [(x.note_a_id, x.note_b_id) for x in rows]] == [(a_id, b_id)]

    # A third note linking to B does not appear on A.
    res = client.post(f"/api/notes/{c_id}/connections", json={"other_id": b_id})
    assert res.status_code == 201 and [x["id"] for x in res.json()] == [b_id]
    assert _ids(client, a_id) == [b_id]
    assert _ids(client, c_id) == [b_id]
    assert _ids(client, b_id) == [c_id, a_id]  # newest first


def test_self_link_is_409_and_foreign_note_404(client: TestClient, db_session: Session) -> None:
    a = _post(client, "Nota A")
    a_id = int(a["id"])
    assert client.post(f"/api/notes/{a_id}/connections", json={"other_id": a_id}).status_code == 409
    assert (
        client.post(f"/api/notes/{a_id}/connections", json={"other_id": 999999}).status_code == 404
    )
    assert client.post("/api/notes/999999/connections", json={"other_id": a_id}).status_code == 404
    assert client.post(f"/api/notes/{a_id}/connections", json={}).status_code == 422
    assert client.post(f"/api/notes/{a_id}/connections", json={"other_id": "b"}).status_code == 422
    assert client.post(f"/api/notes/{a_id}/connections", json={"other_id": 1.5}).status_code == 422

    # Another user's note is invisible in every direction.
    db_session.expire_all()
    other = _other_user(db_session)
    foreign = _note_of(db_session, other, "Nota alheia")
    db_session.commit()
    fid = foreign.id
    assert client.post(f"/api/notes/{a_id}/connections", json={"other_id": fid}).status_code == 404
    assert client.post(f"/api/notes/{fid}/connections", json={"other_id": a_id}).status_code == 404
    assert client.get(f"/api/notes/{fid}/connections").status_code == 404
    assert client.delete(f"/api/notes/{fid}/connections/{a_id}").status_code == 404
    assert client.get(f"/api/notes/{fid}/connections/candidates").status_code == 404
    # ...and from the service layer with the other user as the owner.
    with pytest.raises(HTTPException) as info:
        service.link(db_session, other, fid, a_id)
    assert info.value.status_code == 404
    with pytest.raises(HTTPException) as info:
        service.list_connections(db_session, other, a_id)
    assert info.value.status_code == 404
    with pytest.raises(HTTPException) as info:
        service.candidates(db_session, other, a_id)
    assert info.value.status_code == 404
    assert service.list_connections(db_session, other, fid) == []  # the other user's own view
    assert service.unlink(db_session, other, fid, a_id) is False
    assert client.get(f"/api/notes/{a_id}/connections").json() == []


def test_unlink_removes_both_sides(client: TestClient) -> None:
    a = _post(client, "Nota A")
    b = _post(client, "Nota B")
    a_id, b_id = int(a["id"]), int(b["id"])
    assert client.delete(f"/api/notes/{a_id}/connections/{b_id}").status_code == 404  # not linked
    assert client.post(f"/api/notes/{a_id}/connections", json={"other_id": b_id}).status_code == 201
    res = client.delete(f"/api/notes/{a_id}/connections/{b_id}")
    assert res.status_code == 204 and res.content == b""
    assert _ids(client, a_id) == [] and _ids(client, b_id) == []
    assert client.delete(f"/api/notes/{a_id}/connections/{b_id}").status_code == 404
    # Unlinking works from the other side too.
    assert client.post(f"/api/notes/{b_id}/connections", json={"other_id": a_id}).status_code == 201
    assert client.delete(f"/api/notes/{b_id}/connections/{a_id}").status_code == 204
    assert _ids(client, b_id) == []
    assert client.delete(f"/api/notes/{b_id}/connections/999999").status_code == 404


def test_deleting_a_note_removes_its_connections(client: TestClient, db_session: Session) -> None:
    a = _post(client, "Nota A")
    b = _post(client, "Nota B")
    c = _post(client, "Nota C")
    a_id, b_id, c_id = int(a["id"]), int(b["id"]), int(c["id"])
    for other in (b_id, c_id):
        assert (
            client.post(f"/api/notes/{a_id}/connections", json={"other_id": other}).status_code
            == 201
        )
    assert client.delete(f"/api/notes/{a_id}").status_code == 204
    assert _ids(client, b_id) == [] and _ids(client, c_id) == []
    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(note_connections)) == 0
    assert client.get(f"/api/notes/{a_id}/connections").status_code == 404


# --- candidates ------------------------------------------------------------------------


@pytest.fixture
def ranked(client: TestClient) -> dict[str, int]:
    """Anchor A (Ansiedade+Trabalho); B shares 2 tags, C and G share 1, D and F share none.

    C has "certeza" in the title and G in a long body, so with ``q=certeza`` the FTS5 rank puts
    C before G although G is newer.
    """
    long_body = "Trabalho e ansiedade\nA certeza apareceu depois de muita conversa e mais conversa "
    long_body += "e ainda mais conversa sobre o mesmo assunto de sempre"
    notes = {
        "a": (
            "Cena de série disparou busca por certeza\nDetalhe.",
            "2026-12-23T09:00:00Z",
            ["ansiedade", "trabalho"],
        ),
        "b": (
            "Certamente uma certeza estranha\nB",
            "2026-12-20T10:00:00Z",
            ["Ansiedade", "Trabalho"],
        ),
        "c": ("Certeza que faltou\nDetalhe do dia", "2026-12-21T10:00:00Z", ["trabalho"]),
        "g": (long_body, "2026-12-23T10:00:00Z", ["trabalho"]),
        "d": ("Algo com certeza dentro\nD", "2026-12-22T10:00:00Z", None),
        "f": ("Nada aqui\nF", "2026-12-19T10:00:00Z", None),
        "e": ("Já conectada\nE", "2026-12-18T10:00:00Z", ["ansiedade", "trabalho"]),
    }
    ids = {
        key: int(_post(client, body, when, tags)["id"]) for key, (body, when, tags) in notes.items()
    }
    assert (
        client.post(f"/api/notes/{ids['a']}/connections", json={"other_id": ids["e"]}).status_code
        == 201
    )
    return ids


def test_candidates_rank_shared_tags_then_search(
    client: TestClient, db_session: Session, ranked: dict[str, int]
) -> None:
    a = ranked["a"]
    db_session.expire_all()
    other = _other_user(db_session)
    _note_of(db_session, other, "certeza alheia que nunca aparece")
    db_session.commit()

    res = client.get(f"/api/notes/{a}/connections/candidates")
    assert res.status_code == 200, res.text
    plain = res.json()
    assert set(plain[0]) == CANDIDATE_KEYS
    # Shared tags first (2, then 1 by date desc), then the rest by date; self and linked excluded.
    assert [c["id"] for c in plain] == [
        ranked["b"],
        ranked["g"],
        ranked["c"],
        ranked["d"],
        ranked["f"],
    ]
    assert [c["shared_tags"] for c in plain] == [2, 1, 1, 0, 0]
    assert all(c["snippet"] is None for c in plain)
    assert all(c["source"] == "text" for c in plain)

    res = client.get(f"/api/notes/{a}/connections/candidates", params={"q": "certeza"})
    assert res.status_code == 200, res.text
    searched = res.json()
    # Within one shared-tag count the FTS5 rank decides (title hit before body hit), then date;
    # a note that does not match keeps its place by shared tags/date with a null snippet.
    assert [c["id"] for c in searched] == [
        ranked["b"],
        ranked["c"],
        ranked["g"],
        ranked["d"],
        ranked["f"],
    ]
    by_id = {c["id"]: c for c in searched}
    assert by_id[ranked["d"]]["snippet"] is not None
    assert "certeza" in by_id[ranked["d"]]["snippet"].lower()
    by_id = {c["id"]: c for c in searched}
    assert by_id[ranked["d"]]["snippet"] is not None
    # The excerpt keeps the note's original casing (the match itself is case-insensitive).
    assert all(
        "certeza" in by_id[i]["snippet"].lower() for i in (ranked["b"], ranked["c"], ranked["g"])
    ), by_id
    assert by_id[ranked["f"]]["snippet"] is None
    assert len(by_id[ranked["g"]]["snippet"]) <= 120  # plain text, no markers
    assert "[" not in by_id[ranked["g"]]["snippet"] and "<" not in by_id[ranked["g"]]["snippet"]

    # A query that only one candidate satisfies: the others stay, ranked after the match.
    res = client.get(f"/api/notes/{a}/connections/candidates", params={"q": "aqui"})
    assert [c["id"] for c in res.json()] == [
        ranked["b"],
        ranked["g"],
        ranked["c"],
        ranked["f"],
        ranked["d"],
    ]
    assert [c["snippet"] is not None for c in res.json()] == [False, False, False, True, False]

    # limit (default 6) and its bounds.
    assert len(client.get(f"/api/notes/{a}/connections/candidates").json()) == 5
    assert [
        c["id"] for c in client.get(f"/api/notes/{a}/connections/candidates?limit=2").json()
    ] == [ranked["b"], ranked["g"]]
    assert [
        c["id"] for c in client.get(f"/api/notes/{a}/connections/candidates?limit=1").json()
    ] == [ranked["b"]]
    assert client.get(f"/api/notes/{a}/connections/candidates?limit=0").status_code == 422
    assert client.get(f"/api/notes/{a}/connections/candidates?limit=21").status_code == 422
    assert client.get(f"/api/notes/{a}/connections/candidates?q=" + "x" * 201).status_code == 422
    # FTS5 operators in the query are data, never a 500.
    assert client.get(f"/api/notes/{a}/connections/candidates?q=%22").status_code == 200
    assert client.get(f"/api/notes/{a}/connections/candidates?q=AND%20OR").status_code == 200
    assert client.get("/api/notes/999999/connections/candidates").status_code == 404


def test_canonical_pair_and_connection_schema() -> None:
    assert service.canonical_pair(7, 3) == (3, 7)
    assert service.canonical_pair(3, 7) == (3, 7)
    assert ConnectionCreate(other_id=5).other_id == 5
