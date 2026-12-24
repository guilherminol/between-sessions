"""CAP-02: notes API — create, list order, validation, idempotency, encoding round-trip."""

from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient


def _post(client: TestClient, body: str, occurred_at: str, client_id: str | None = None) -> object:
    return client.post(
        "/api/notes",
        json={"body": body, "client_id": client_id or str(uuid4()), "occurred_at": occurred_at},
    )


def test_create_returns_201_with_title_status_and_client_date(client: TestClient) -> None:
    body = "Culpa no domingo por tirar tempo próprio\nDetalhe da nota."
    res = _post(client, body, "2026-12-23T22:40:00-03:00")
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["title"] == "Culpa no domingo por tirar tempo próprio"
    assert data["body"] == "Culpa no domingo por tirar tempo próprio\nDetalhe da nota."
    assert data["status"] == "para_levar"
    assert data["occurred_at"] == "2026-12-23T22:40:00-03:00"  # client date kept exactly
    assert isinstance(data["id"], int)


def test_title_is_truncated_to_80_code_points(client: TestClient) -> None:
    res = _post(client, "á" * 200, "2026-12-23T10:00:00Z")
    assert res.status_code == 201
    assert len(res.json()["title"]) == 80


def test_list_orders_by_client_date_desc_with_id_tiebreaker(client: TestClient) -> None:
    for when in (
        "2026-12-20T10:00:00Z",
        "2026-12-23T10:00:00+02:00",
        "2026-12-21T10:00:00Z",
        "2026-12-23T08:00:00+00:00",
    ):
        _post(client, f"nota {when}", when).raise_for_status()
    dates = [n["occurred_at"] for n in client.get("/api/notes").json()]
    # 2026-12-23T08:00Z and 2026-12-23T10:00+02:00 are the same instant: later id first.
    assert dates == [
        "2026-12-23T08:00:00Z",  # pydantic renders UTC instants with a trailing Z
        "2026-12-23T10:00:00+02:00",
        "2026-12-21T10:00:00Z",
        "2026-12-20T10:00:00Z",
    ]


def test_whitespace_only_body_is_rejected_with_422(client: TestClient) -> None:
    for body in ("   ", "\n\n", "\t \n"):
        res = _post(client, body, "2026-12-23T10:00:00Z")
        assert res.status_code == 422, body
    res = client.post(
        "/api/notes",
        json={"body": "", "client_id": str(uuid4()), "occurred_at": "2026-12-23T10:00:00Z"},
    )
    assert res.status_code == 422


def test_invalid_payload_is_rejected(client: TestClient) -> None:
    res = client.post(
        "/api/notes",
        json={"body": "x", "client_id": "not-a-uuid", "occurred_at": "x"},
    )
    assert res.status_code == 422
    res = _post(client, "x" * 20001, "2026-12-23T10:00:00Z")
    assert res.status_code == 422
    res = client.post(
        "/api/notes",
        json={
            "body": "x",
            "client_id": str(uuid4()),
            "occurred_at": "2026-12-23T10:00:00Z",
            "status": "citado",
        },
    )
    assert res.status_code == 422


def test_repeated_client_id_is_idempotent(client: TestClient) -> None:
    client_id = str(uuid4())
    first = _post(client, "primeira", "2026-12-23T10:00:00Z", client_id)
    second = _post(client, "primeira", "2026-12-23T10:00:00Z", client_id)
    assert first.status_code == 201
    assert second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    assert len(client.get("/api/notes").json()) == 1


def test_long_note_with_emoji_and_decomposed_diacritics_round_trips(client: TestClient) -> None:
    unit = "ção 😌 e\u0301 poe\u0301tica "  # composed ç/ã, decomposed é, emoji
    body = (unit * (10000 // len(unit) + 1))[:10000]
    assert len(body) == 10000  # length in code points
    res = _post(client, body, "2026-12-23T10:00:00Z")
    assert res.status_code == 201
    got = client.get(f"/api/notes/{res.json()['id']}").json()["body"]
    assert got == body
    assert got.encode("utf-8") == body.encode("utf-8")


def test_get_by_id_and_404(client: TestClient) -> None:
    created = _post(client, "uma nota", "2026-12-23T10:00:00Z").json()
    assert client.get(f"/api/notes/{created['id']}").json()["title"] == "uma nota"
    assert client.get("/api/notes/999999").status_code == 404


def test_security_headers_and_no_store_on_notes(client: TestClient) -> None:
    res = client.get("/api/notes")
    assert res.headers["cache-control"] == "no-store"
    assert "frame-ancestors 'none'" in res.headers["content-security-policy"]


def test_count_only_and_status_filter(client: TestClient) -> None:
    res = client.get("/api/notes?status=para_levar&count_only=1")
    assert res.status_code == 200
    assert res.json() == {"count": 0}
    _post(client, "uma", "2026-12-23T10:00:00Z").raise_for_status()
    _post(client, "duas", "2026-12-23T11:00:00Z").raise_for_status()
    assert client.get("/api/notes?status=para_levar&count_only=1").json() == {"count": 2}
    assert len(client.get("/api/notes?status=para_levar").json()) == 2
    # Phase 3: the three triage statuses are valid filters (empty lists here), unknown ones 422.
    assert client.get("/api/notes?status=citado").status_code == 200
    assert client.get("/api/notes?status=rola").json() == []
    assert client.get("/api/notes?status=concluido").status_code == 422
    assert client.get("/api/notes?count_only=2").status_code == 422
