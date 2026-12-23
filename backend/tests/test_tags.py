"""Tags (CAP-06, D-08): normalization, upsert keeping kind, limits, listing and isolation."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Tag, User
from app.tags.service import SUGGESTED_KINDS, normalize_tag, resolve_tags
from tests.conftest import TEST_SETUP_SECRET, _setup_owner


def test_normalize_keeps_diacritics_and_collapses_whitespace() -> None:
    assert normalize_tag("  Trabalho  ") == "trabalho"
    assert normalize_tag("Alívio   da   culpa") == "alívio da culpa"
    assert SUGGESTED_KINDS["alívio"] == "emotion" and SUGGESTED_KINDS["trabalho"] == "trigger"


def test_resolve_creates_normalizes_and_keeps_existing_kind(
    db_session: Session, client: TestClient
) -> None:
    user = db_session.get(User, 1)
    assert user is not None
    first = resolve_tags(db_session, user, ["certeza", "Trabalho"], SUGGESTED_KINDS)
    assert [(t.name, t.normalized, t.kind) for t in first] == [
        ("certeza", "certeza", "custom"),
        ("Trabalho", "trabalho", "trigger"),
    ]
    # Second time: same names with other casing reuse the rows and keep the stored kind/name.
    again = resolve_tags(db_session, user, ["trabalho", "CERTEZA"], SUGGESTED_KINDS)
    assert [t.id for t in again] == [first[1].id, first[0].id]
    assert again[0].name == "Trabalho" and again[1].kind == "custom"
    # Duplicates inside one request collapse to one row.
    assert len(resolve_tags(db_session, user, ["a", "A", " a "])) == 1
    db_session.commit()


def test_list_tags_orders_by_usage_then_name(db_session: Session, client: TestClient) -> None:
    user = db_session.get(User, 1)
    assert user is not None
    tags = resolve_tags(db_session, user, ["zeta", "alfa", "beta"], SUGGESTED_KINDS)
    db_session.commit()  # the app reads through its own connection
    listed = client.get("/api/tags").json()
    # No note uses any tag yet: all zero, ordered by name.
    assert [t["name"] for t in listed] == ["alfa", "beta", "zeta"]
    assert all(t["usage_count"] == 0 for t in listed)
    assert {t["kind"] for t in listed} == {"custom"}
    assert len(tags) == 3
    db_session.rollback()


def test_voice_note_counts_tag_usage_and_lists_it(client: TestClient) -> None:
    client.post(
        "/api/notes",
        json={
            "body": "Nota com tags",
            "client_id": "11111111-1111-4111-8111-111111111111",
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "source": "voice",
            "tags": ["ansiedade", "trabalho"],
        },
    )
    listed = client.get("/api/tags").json()
    counts = {t["name"]: t["usage_count"] for t in listed}
    assert counts["ansiedade"] == 1 and counts["trabalho"] == 1
    by_name = {t["name"]: t for t in listed}
    assert by_name["ansiedade"]["kind"] == "emotion" and by_name["trabalho"]["kind"] == "trigger"


@pytest.mark.parametrize(
    "tags",
    [["a"] * 11, ["x" * 41], ["  "], ["ok", ""]],
)
def test_invalid_tags_are_422(client: TestClient, tags: list[str]) -> None:
    res = client.post(
        "/api/notes",
        json={
            "body": "Corpo",
            "client_id": "22222222-2222-4222-8222-222222222222",
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "tags": tags,
        },
    )
    assert res.status_code == 422


def test_tags_never_cross_users(settings, db_session: Session) -> None:  # type: ignore[no-untyped-def]
    from app.main import create_app

    with TestClient(create_app(settings)) as c:
        _setup_owner(c)
        c.post(
            "/api/notes",
            json={
                "body": "dono",
                "client_id": "33333333-3333-4333-8333-333333333333",
                "occurred_at": "2026-12-23T22:42:00-03:00",
                "tags": ["minha"],
            },
        )
        # A second user created directly in the database sees none of the owner's tags.
        other = User(username="other", password_hash="x")
        db_session.add(other)
        db_session.flush()
        assert db_session.scalar(Tag.__table__.select().where(Tag.user_id == other.id)) is None
        assert resolve_tags(db_session, other, ["minha"])[0].user_id == other.id
        assert len(db_session.query(Tag).filter(Tag.normalized == "minha").all()) == 2


def test_tags_endpoint_requires_a_session(settings) -> None:  # type: ignore[no-untyped-def]
    from app.main import create_app

    with TestClient(create_app(settings)) as c:
        assert c.get("/api/tags").status_code == 401
        _setup_owner(c)
        assert c.get("/api/tags").status_code == 200


def test_setup_secret_constant_unchanged() -> None:
    assert TEST_SETUP_SECRET  # guards the import used by the second-user helper
