"""Phase 3 backend (AGD-01…AGD-05, PST-01): schema, agenda, close session, timeline, editing.

Task 1 of plan 03-01 lands the schema: migration ``0004_sessions_panel`` and the ORM models.
Task 4 lands the appointment flow: next agenda, close session, timeline, editing, commitments.
"""

from __future__ import annotations

from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import Engine, inspect, text
from sqlalchemy.orm import Session
from sqlalchemy.schema import CheckConstraint, PrimaryKeyConstraint, UniqueConstraint

from alembic import command
from app import models
from app.appointments import service
from app.config import Settings
from app.models import Note, User
from app.schemas import AppointmentUpdate

PHASE_2_HEAD = "0003_voice_tags_audio"
PHASE_3_HEAD = "0004_sessions_panel"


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


def _trigger_names(engine: Engine) -> set[str]:
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'trigger'")).all()
    return {str(r[0]) for r in rows}


def test_migration_0004_round_trip(
    settings: Settings, raw_engine: Engine, client: TestClient
) -> None:
    cfg = _alembic(settings)
    # At head (the client fixture migrated the encrypted file): tables, columns, FK and index.
    assert {"appointments", "commitments", "note_connections"} <= _tables(raw_engine)
    notes = _columns(raw_engine, "notes")
    assert notes["appointment_id"]["nullable"] is True
    notes_fks = {fk["referred_table"] for fk in inspect(raw_engine).get_foreign_keys("notes")}
    assert "appointments" in notes_fks
    assert "ix_notes_appointment_id" in {
        ix["name"] for ix in inspect(raw_engine).get_indexes("notes")
    }
    users = _columns(raw_engine, "users")
    assert users["next_appointment_on"]["nullable"] is True
    # Downgrade to the Phase 2 head removes everything 0004 added.
    command.downgrade(cfg, PHASE_2_HEAD)
    assert not ({"appointments", "commitments", "note_connections"} & _tables(raw_engine))
    assert "appointment_id" not in _columns(raw_engine, "notes")
    assert "next_appointment_on" not in _columns(raw_engine, "users")
    assert "ix_notes_appointment_id" not in {
        ix["name"] for ix in inspect(raw_engine).get_indexes("notes")
    }
    assert "appointments" not in {
        fk["referred_table"] for fk in inspect(raw_engine).get_foreign_keys("notes")
    }
    # notes was never rebuilt: the FTS5 triggers of migration 0001 are still in place.
    assert {"notes_ai", "notes_ad", "notes_au"} <= _trigger_names(raw_engine)
    # Back to the Phase 3 head on the same file (what a Phase 2 deployment goes through);
    # Phase 4 adds 0005 on top, so the target is named explicitly instead of "head".
    command.upgrade(cfg, PHASE_3_HEAD)
    assert {"appointments", "commitments", "note_connections"} <= _tables(raw_engine)
    assert "appointment_id" in _columns(raw_engine, "notes")
    assert "next_appointment_on" in _columns(raw_engine, "users")
    with raw_engine.connect() as conn:
        assert (
            conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == PHASE_3_HEAD
        )
    # The application's ORM maps Phase 4's columns too, so it serves requests at head only.
    command.upgrade(cfg, "head")
    assert client.get("/api/notes").status_code == 200


def test_models_map_the_tables() -> None:
    tables = models.Base.metadata.tables
    assert {"appointments", "commitments", "note_connections"} <= set(tables)
    assert (
        isinstance(models.Appointment, type) and models.Appointment.__tablename__ == "appointments"
    )
    assert isinstance(models.Commitment, type) and models.Commitment.__tablename__ == "commitments"

    appointments = tables["appointments"]
    assert [c.name for c in appointments.columns] == [
        "id",
        "user_id",
        "number",
        "held_on",
        "resonated",
        "mood",
        "created_at",
        "updated_at",
    ]
    assert appointments.columns["held_on"].nullable is False
    assert appointments.columns["resonated"].nullable is True
    assert appointments.columns["mood"].nullable is True
    assert ("user_id", "number") in {
        tuple(c.name for c in uc.columns)
        for uc in appointments.constraints
        if isinstance(uc, UniqueConstraint)
    }
    users_fk = next(fk for fk in appointments.foreign_keys if fk.parent.name == "user_id")
    assert users_fk.target_fullname == "users.id" and users_fk.ondelete == "CASCADE"

    commitments = tables["commitments"]
    assert [c.name for c in commitments.columns] == [
        "id",
        "user_id",
        "appointment_id",
        "text",
        "done",
        "position",
    ]
    assert commitments.columns["text"].type.length == 120
    assert commitments.columns["done"].nullable is False
    appointment_fk = next(
        fk for fk in commitments.foreign_keys if fk.parent.name == "appointment_id"
    )
    assert appointment_fk.target_fullname == "appointments.id"
    assert appointment_fk.ondelete == "CASCADE"
    assert ("appointment_id", "position") in {
        tuple(c.name for c in uc.columns)
        for uc in commitments.constraints
        if isinstance(uc, UniqueConstraint)
    }

    connections = tables["note_connections"]
    pk = next(c for c in connections.constraints if isinstance(c, PrimaryKeyConstraint))
    assert [c.name for c in pk.columns] == ["note_a_id", "note_b_id"]
    check = next(c for c in connections.constraints if isinstance(c, CheckConstraint))
    assert check.name == "ck_note_connections_order"
    assert "note_a_id < note_b_id" in str(check.sqltext)
    for fk in connections.foreign_keys:
        assert fk.target_fullname == "notes.id" and fk.ondelete == "CASCADE"

    assert "appointment_id" in models.Note.__table__.columns
    note_fk = next(
        fk for fk in models.Note.__table__.foreign_keys if fk.parent.name == "appointment_id"
    )
    assert note_fk.target_fullname == "appointments.id" and note_fk.ondelete == "SET NULL"
    assert models.Note.__table__.columns["appointment_id"].nullable is True
    assert "next_appointment_on" in models.User.__table__.columns
    assert models.User.__table__.columns["next_appointment_on"].type.length == 10
    assert models.User.__table__.columns["next_appointment_on"].nullable is True
    # The auth table keeps its name; the therapy-session record is `appointments`.
    assert models.Session.__tablename__ == "sessions"


# --- Task 4: agenda, close session, timeline, editing, commitments, next date ------------

APPOINTMENT_KEYS = {
    "id",
    "number",
    "held_on",
    "resonated",
    "mood",
    "triage",
    "commitments",
    "notes",
}
AGENDA_KEYS = {"number", "next_appointment_on", "commitments", "items", "rolled_from"}
TIMELINE_KEYS = {"sessions", "notes_since", "last_held_on"}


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


def _ids(items: list[dict[str, object]]) -> list[int]:
    return [int(n["id"]) for n in items]


def test_next_agenda_starts_at_session_1_with_para_lever_items(client: TestClient) -> None:
    older = _post(client, "Mais antiga", "2026-12-20T10:00:00Z")
    newer = _post(client, "Mais nova", "2026-12-22T10:00:00Z")
    res = client.get("/api/appointments/next")
    assert res.status_code == 200, res.text
    agenda = res.json()
    assert set(agenda) == AGENDA_KEYS
    assert agenda["number"] == 1
    assert agenda["next_appointment_on"] is None
    assert agenda["commitments"] == [] and agenda["rolled_from"] is None
    assert [n["id"] for n in agenda["items"]] == [newer["id"], older["id"]]  # date desc
    assert set(agenda["items"][0]) == set(newer)  # plain NoteRead items
    assert all(n["status"] == "para_levar" for n in agenda["items"])
    # The timeline without sessions: every note is "since the beginning", no session cards.
    res = client.get("/api/appointments")
    assert res.status_code == 200 and set(res.json()) == TIMELINE_KEYS
    timeline = res.json()
    assert timeline == {
        "sessions": [],
        "notes_since": [newer, older],
        "last_held_on": None,
    }


def test_close_session_triages_rolls_pending_and_numbers_sessions(client: TestClient) -> None:
    n1 = _post(client, "Nota um", "2026-12-20T10:00:00Z")
    n2 = _post(client, "Nota dois", "2026-12-21T10:00:00Z", tags=["ansiedade"])
    n3 = _post(client, "Nota três", "2026-12-22T10:00:00Z")
    n4 = _post(client, "Nota quatro", "2026-12-23T10:00:00Z")  # left pending → rolls
    res = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-24T18:30:00-03:00",
            "triage": [
                {"note_id": n1["id"], "status": "citado"},
                {"note_id": n2["id"], "status": "nao_rolar"},
                {"note_id": n3["id"], "status": "rola"},
            ],
            "resonated": "  Percebi que tenho medo de errar.  ",
            "mood": "pensativo",
            "commitments": ["Caminhar três vezes", "Dormir antes de meia-noite"],
        },
    )
    assert res.status_code == 201, res.text
    session1 = res.json()
    assert set(session1) == APPOINTMENT_KEYS
    assert session1["number"] == 1 and isinstance(session1["id"], int)
    assert session1["held_on"] == "2026-12-24T18:30:00-03:00"
    assert session1["resonated"] == "Percebi que tenho medo de errar."
    assert session1["mood"] == "pensativo"
    assert session1["triage"] == {"citado": 1, "rola": 2, "nao_rolar": 1}  # explicit rola + rolled
    assert [(c["text"], c["done"]) for c in session1["commitments"]] == [
        ("Caminhar três vezes", False),
        ("Dormir antes de meia-noite", False),
    ]
    assert set(session1["commitments"][0]) == {"id", "text", "done"}
    notes_by_id = {n["id"]: n for n in session1["notes"]}
    assert {n["status"] for n in session1["notes"]} == {"citado", "rola", "nao_rolar"}
    assert notes_by_id[n4["id"]]["status"] == "rola"  # the pending note rolled into this session
    assert all(set(n) == {"id", "title", "status"} for n in session1["notes"])
    assert client.get(f"/api/notes/{n4['id']}").json()["status"] == "rola"
    # Notes carry the session that last moved them (the agenda chip "Rolou da #N").
    for note_id in (n1["id"], n2["id"], n3["id"], n4["id"]):
        assert client.get(f"/api/notes/{note_id}").json()["appointment_id"] == session1["id"]
    assert client.get("/api/notes?status=para_levar&count_only=1").json() == {"count": 0}
    assert len(client.get("/api/notes?status=rola").json()) == 2
    assert client.get("/api/notes?status=citado&count_only=1").json() == {"count": 1}
    assert client.get("/api/notes?status=nao_rolar&count_only=1").json() == {"count": 1}
    # The agenda now points at session 2 with the two rola items and session 1's commitments.
    agenda = client.get("/api/appointments/next").json()
    assert agenda["number"] == 2 and agenda["rolled_from"] == 1
    assert [n["id"] for n in agenda["items"]] == [n4["id"], n3["id"]]  # rola, date desc
    assert agenda["commitments"] == session1["commitments"]

    # Session 2: one triaged, no commitments; the remaining rola note keeps rolling.
    res = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-31T18:30:00-03:00",
            "triage": [{"note_id": n3["id"], "status": "citado"}],
            "commitments": [],
        },
    )
    assert res.status_code == 201, res.text
    session2 = res.json()
    assert session2["number"] == 2
    assert session2["triage"] == {"citado": 1, "rola": 0, "nao_rolar": 0}
    assert session2["resonated"] is None and session2["mood"] is None
    assert session2["commitments"] == [] and session2["notes"] == [
        {"id": n3["id"], "title": "Nota três", "status": "citado"}
    ]
    agenda = client.get("/api/appointments/next").json()
    assert agenda["number"] == 3 and agenda["rolled_from"] == 2
    assert [n["id"] for n in agenda["items"]] == [n4["id"]]
    assert agenda["items"][0]["appointment_id"] == session1["id"]  # still rolled by session 1
    assert agenda["commitments"] == []
    assert client.get(f"/api/notes/{n2['id']}").json()["status"] == "nao_rolar"
    assert client.get(f"/api/notes/{n3['id']}").json()["appointment_id"] == session2["id"]


def test_close_session_rejects_foreign_or_unknown_notes_and_too_many_commitments(
    client: TestClient, db_session: Session
) -> None:
    n1 = _post(client, "Nota um")
    n2 = _post(client, "Nota dois")
    db_session.expire_all()
    other = User(username="other", password_hash="x")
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
    base: dict[str, object] = {"held_on": "2026-12-24T18:30:00-03:00"}
    for payload in (
        {**base, "triage": [{"note_id": 999999, "status": "citado"}]},
        {**base, "triage": [{"note_id": foreign.id, "status": "rola"}]},
        {**base, "triage": [{"note_id": "x", "status": "rola"}]},
        {**base, "triage": [{"note_id": n1["id"], "status": "para_levar"}]},
        {
            **base,
            "triage": [
                {"note_id": n1["id"], "status": "rola"},
                {"note_id": n1["id"], "status": "citado"},
            ],
        },
        {**base, "triage": [{"note_id": n1["id"], "status": "rola"}] * 201},
        {**base, "commitments": ["um"] * 11},
        {**base, "commitments": ["x" * 121]},
        {**base, "commitments": ["ok", "   "]},
        {**base, "commitments": "texto"},
        {**base, "mood": "feliz"},
        {**base, "resonated": "x" * 2001},
        {**base, "held_on": "ontem à noite"},
        {**base, "held_on": "1999-01-01T00:00:00Z"},
        {**base, "held_on": "2999-01-01T00:00:00Z"},
        {"resonated": "sem data"},
    ):
        res = client.post("/api/appointments", json=payload)
        assert res.status_code == 422, payload
    # Nothing was created and nothing moved.
    assert client.get("/api/appointments").json()["sessions"] == []
    assert client.get("/api/notes?status=para_levar&count_only=1").json() == {"count": 2}
    assert client.get("/api/appointments/next").json()["number"] == 1
    _ = n2


def test_timeline_lists_sessions_newest_first_with_notes_since(client: TestClient) -> None:
    n1 = _post(client, "Nota um", "2026-12-20T10:00:00Z")
    n2 = _post(client, "Nota dois", "2026-12-22T10:00:00Z")
    n3 = _post(client, "Nota três", "2026-12-26T10:00:00Z")
    n4 = _post(client, "Nota quatro", "2026-12-28T10:00:00Z")
    first = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-23T18:30:00-03:00",
            "triage": [{"note_id": n1["id"], "status": "citado"}],
        },
    )
    assert first.status_code == 201
    second = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-27T09:00:00Z",
            "triage": [{"note_id": n2["id"], "status": "rola"}],
            "commitments": ["Ligar para a médica"],
            "mood": "mais_leve",
        },
    )
    assert second.status_code == 201
    res = client.get("/api/appointments")
    assert res.status_code == 200, res.text
    timeline = res.json()
    assert set(timeline) == TIMELINE_KEYS
    assert [s["number"] for s in timeline["sessions"]] == [2, 1]
    assert timeline["sessions"][0] == second.json()  # nothing moved since session 2 closed
    assert set(timeline["sessions"][0]) == APPOINTMENT_KEYS
    # Session 1's card lost n2 to session 2 (a note belongs to the session that last moved it).
    assert timeline["sessions"][1]["id"] == first.json()["id"]
    assert timeline["sessions"][1]["notes"] == [
        {"id": n1["id"], "title": "Nota um", "status": "citado"},
        {"id": n3["id"], "title": "Nota três", "status": "rola"},
        {"id": n4["id"], "title": "Nota quatro", "status": "rola"},
    ]
    assert timeline["sessions"][1]["triage"] == {"citado": 1, "rola": 2, "nao_rolar": 0}
    assert timeline["sessions"][0]["notes"] == [
        {"id": n2["id"], "title": "Nota dois", "status": "rola"}
    ]
    assert timeline["sessions"][0]["commitments"][0]["text"] == "Ligar para a médica"
    # Notes dated after the latest held_on, newest first, whatever their status.
    assert timeline["last_held_on"] == "2026-12-27T09:00:00Z"
    assert [n["id"] for n in timeline["notes_since"]] == [n4["id"]]
    assert set(timeline["notes_since"][0]) == set(n4)
    _ = n3
    assert client.get("/api/appointments/next").json()["rolled_from"] == 2


def test_edit_session_resonated_mood_and_commitments(
    client: TestClient, db_session: Session
) -> None:
    n1 = _post(client, "Nota um")
    created = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-24T18:30:00-03:00",
            "triage": [{"note_id": n1["id"], "status": "citado"}],
            "resonated": "Primeira versão",
            "mood": "cansado",
            "commitments": ["Primeiro", "Segundo"],
        },
    )
    assert created.status_code == 201
    session = created.json()
    sid = session["id"]
    c1, c2 = session["commitments"]
    url = f"/api/appointments/{sid}"

    # Absent keys keep their values; present keys replace them.
    res = client.patch(url, json={"resonated": "Texto revisado", "mood": "mais_leve"})
    assert res.status_code == 200, res.text
    edited = res.json()
    assert set(edited) == APPOINTMENT_KEYS
    assert edited["resonated"] == "Texto revisado" and edited["mood"] == "mais_leve"
    assert edited["commitments"] == [c1, c2]
    assert edited["number"] == 1 and edited["triage"] == session["triage"]
    assert edited["notes"] == session["notes"]
    res = client.patch(url, json={})
    assert res.status_code == 200 and res.json() == edited

    # The commitments list is replaced as a whole; an ``id`` keeps that row (and its done flag).
    res = client.patch(
        url,
        json={
            "commitments": [
                {"text": "Novo"},
                {"id": c2["id"], "text": "Segundo revisado", "done": True},
            ]
        },
    )
    assert res.status_code == 200, res.text
    commitments = res.json()["commitments"]
    assert [(c["id"], c["text"], c["done"]) for c in commitments] == [
        (commitments[0]["id"], "Novo", False),
        (c2["id"], "Segundo revisado", True),
    ]
    assert commitments[0]["id"] != c1["id"] and commitments[0]["id"] != c2["id"]
    assert client.get("/api/appointments/next").json()["commitments"] == commitments
    # ``position`` reorders when given; otherwise the list order rules.
    res = client.patch(
        url,
        json={"commitments": [{"text": "A"}, {"text": "B", "position": 0}, {"text": "C"}]},
    )
    assert [c["text"] for c in res.json()["commitments"]] == ["B", "A", "C"]
    res = client.patch(url, json={"commitments": []})
    assert res.json()["commitments"] == []
    res = client.patch(url, json={"resonated": None, "mood": None})
    assert res.json()["resonated"] is None and res.json()["mood"] is None
    assert client.get("/api/appointments").json()["sessions"][0] == res.json()

    for payload in (
        {"resonated": "x" * 2001},
        {"mood": "feliz"},
        {"commitments": [{"text": ""}]},
        {"commitments": [{"text": "x" * 121}]},
        {"commitments": [{"text": "um"}] * 11},
        {"commitments": [{"done": True}]},
        {"commitments": "lista"},
        {"commitments": [{"id": "x", "text": "ok"}]},
        {"number": 2},
        {"held_on": "2027-01-01T00:00:00Z"},
    ):
        assert client.patch(url, json=payload).status_code == 422, payload
    assert (
        client.patch(url, json={"commitments": [{"id": 999999, "text": "alheio"}]}).status_code
        == 200
    )

    # Another user sees none of it.
    db_session.expire_all()
    other = User(username="intruder", password_hash="x")
    db_session.add(other)
    db_session.commit()
    with pytest.raises(HTTPException) as info:
        service.edit_session(db_session, other, int(sid), AppointmentUpdate(resonated="Roubado"))
    assert info.value.status_code == 404
    assert service.set_commitment_done(db_session, other, int(c2["id"]), False) is False
    assert client.get("/api/appointments").json()["sessions"][0]["resonated"] is None
    assert client.patch("/api/appointments/999999", json={"resonated": "x"}).status_code == 404


def test_commitment_done_toggles(client: TestClient) -> None:
    n1 = _post(client, "Nota um")
    created = client.post(
        "/api/appointments",
        json={
            "held_on": "2026-12-24T18:30:00-03:00",
            "triage": [{"note_id": n1["id"], "status": "citado"}],
            "commitments": ["Caminhar", "Ler"],
        },
    ).json()
    first, second = created["commitments"]
    res = client.patch(f"/api/commitments/{first['id']}", json={"done": True})
    assert res.status_code == 204 and res.content == b""
    agenda = client.get("/api/appointments/next").json()
    assert [(c["text"], c["done"]) for c in agenda["commitments"]] == [
        ("Caminhar", True),
        ("Ler", False),
    ]
    assert client.patch(f"/api/commitments/{second['id']}", json={"done": True}).status_code == 204
    assert client.patch(f"/api/commitments/{first['id']}", json={"done": False}).status_code == 204
    timeline = client.get("/api/appointments").json()
    assert [(c["done"]) for c in timeline["sessions"][0]["commitments"]] == [False, True]
    assert client.patch(f"/api/commitments/{first['id']}", json={"done": False}).status_code == 204
    assert client.patch(f"/api/commitments/{first['id']}", json={}).status_code == 422
    assert client.patch(f"/api/commitments/{first['id']}", json={"done": "sim"}).status_code == 422
    assert client.patch("/api/commitments/999999", json={"done": True}).status_code == 404
    assert client.patch("/api/commitments/abc", json={"done": True}).status_code == 422


def test_next_date_patch(client: TestClient) -> None:
    res = client.patch("/api/appointments/next", json={"next_appointment_on": "2027-01-07"})
    assert res.status_code == 200, res.text
    assert res.json() == {"next_appointment_on": "2027-01-07"}
    assert client.get("/api/appointments/next").json()["next_appointment_on"] == "2027-01-07"
    res = client.patch("/api/appointments/next", json={"next_appointment_on": None})
    assert res.status_code == 200 and res.json() == {"next_appointment_on": None}
    assert client.get("/api/appointments/next").json()["next_appointment_on"] is None
    for value in (
        "2027-13-40",
        "07/01/2027",
        "2027-1-7",
        "2027-02-30",
        "",
        20270107,
        "2027-01-07T00:00:00Z",
    ):
        res = client.patch("/api/appointments/next", json={"next_appointment_on": value})
        assert res.status_code == 422, value
    assert client.patch("/api/appointments/next", json={}).status_code == 422
    assert client.get("/api/appointments/next").json()["next_appointment_on"] is None


def test_appointments_routes_require_a_session(client: TestClient, settings: Settings) -> None:
    from app.main import create_app

    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.get("/api/appointments").status_code == 401
        assert anonymous.get("/api/appointments/next").status_code == 401
        assert (
            anonymous.patch(
                "/api/appointments/next", json={"next_appointment_on": None}
            ).status_code
            == 401
        )
        assert (
            anonymous.post(
                "/api/appointments", json={"held_on": "2026-12-24T18:30:00Z"}
            ).status_code
            == 401
        )
        assert anonymous.patch("/api/appointments/1", json={}).status_code == 401
        assert anonymous.patch("/api/commitments/1", json={"done": True}).status_code == 401
        assert anonymous.get("/api/notes/1/connections").status_code == 401
        assert anonymous.get("/api/notes/1/connections/candidates").status_code == 401
        assert anonymous.post("/api/notes/1/connections", json={"other_id": 2}).status_code == 401
        assert anonymous.delete("/api/notes/1/connections/2").status_code == 401
        assert anonymous.patch("/api/notes/1", json={"title": "x"}).status_code == 401
    _ = client
