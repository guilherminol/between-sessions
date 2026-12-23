"""CAP-02 / D-05: idempotent client_id, client date preserved, sanity window (plan 01-03)."""

from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient


def _post(client: TestClient, body: str, occurred_at: str, client_id: str) -> object:
    return client.post(
        "/api/notes", json={"body": body, "client_id": client_id, "occurred_at": occurred_at}
    )


def test_same_client_id_creates_one_row_201_then_200(client: TestClient) -> None:
    client_id = str(uuid4())
    first = _post(client, "nota offline", "2026-12-23T09:00:00-03:00", client_id)
    second = _post(client, "nota offline", "2026-12-23T09:00:00-03:00", client_id)
    third = _post(client, "nota offline", "2026-12-23T09:00:00-03:00", client_id)
    assert first.status_code == 201
    assert second.status_code == 200 and second.json()["id"] == first.json()["id"]
    assert third.status_code == 200 and third.json()["id"] == first.json()["id"]
    notes = client.get("/api/notes").json()
    assert len(notes) == 1
    assert notes[0]["client_id"] == client_id


def test_client_date_is_preserved_exactly(client: TestClient) -> None:
    res = _post(client, "escrito às 22h40", "2026-12-22T22:40:00-03:00", str(uuid4()))
    assert res.status_code == 201
    assert res.json()["occurred_at"] == "2026-12-22T22:40:00-03:00"
    stored = client.get(f"/api/notes/{res.json()['id']}").json()["occurred_at"]
    assert stored == "2026-12-22T22:40:00-03:00"


def test_out_of_order_arrivals_still_list_by_client_date(client: TestClient) -> None:
    # Synced newest first, then older ones arriving later.
    ids = {
        "newest": str(uuid4()),
        "middle": str(uuid4()),
        "oldest": str(uuid4()),
    }
    _post(client, "newest", "2026-12-23T12:00:00Z", ids["newest"]).raise_for_status()
    _post(client, "oldest", "2026-12-20T12:00:00Z", ids["oldest"]).raise_for_status()
    _post(client, "middle", "2026-12-22T12:00:00Z", ids["middle"]).raise_for_status()
    titles = [n["title"] for n in client.get("/api/notes").json()]
    assert titles == ["newest", "middle", "oldest"]


def test_occurred_at_outside_sanity_window_is_422(client: TestClient) -> None:
    assert _post(client, "muito antiga", "1999-12-31T23:59:59Z", str(uuid4())).status_code == 422
    assert _post(client, "futuro distante", "2030-01-01T00:00:00Z", str(uuid4())).status_code == 422
    # A few hours ahead (clock skew) is fine.
    assert _post(client, "agora mesmo", "2026-12-24T02:00:00Z", str(uuid4())).status_code == 201
