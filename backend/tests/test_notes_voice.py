"""Voice notes (CAP-01, CAP-05): raw transcript kept, source, tags, Phase 1 text notes intact."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from app.models import AudioFile

RAW = "  Percebi que penso tanto   antes de agir\n\n\nque travo sempre que não tenho garantia.  "


def _voice_payload(client_id: str, **extra: object) -> dict[str, object]:
    return {
        "body": "Percebi que penso tanto antes de agir\n\nque travo sempre que não tenho garantia.",
        "client_id": client_id,
        "occurred_at": "2026-12-23T22:42:00-03:00",
        "source": "voice",
        "raw_transcript": RAW,
        "tags": ["certeza", "Trabalho"],
        **extra,
    }


def test_voice_note_keeps_raw_transcript_source_and_tags(stt_client: TestClient) -> None:
    res = stt_client.post("/api/notes", json=_voice_payload("44444444-4444-4444-8444-444444444444"))
    assert res.status_code == 201, res.text
    note = res.json()
    assert note["source"] == "voice"
    assert note["raw_transcript"] == RAW
    assert note["body"].startswith("Percebi que penso tanto antes")
    assert note["title"] == "Percebi que penso tanto antes de agir"
    assert [(t["name"], t["kind"]) for t in note["tags"]] == [
        ("Certeza", "custom"),
        ("Trabalho", "trigger"),
    ]
    assert note["has_audio"] is False
    got = stt_client.get(f"/api/notes/{note['id']}").json()
    assert got == note


def test_text_note_from_phase_1_is_unchanged(client: TestClient) -> None:
    res = client.post(
        "/api/notes",
        json={
            "body": "Culpa no domingo",
            "client_id": "55555555-5555-4555-8555-555555555555",
            "occurred_at": "2026-12-23T10:00:00-03:00",
        },
    )
    assert res.status_code == 201
    note = res.json()
    assert note["source"] == "text" and note["raw_transcript"] is None
    assert note["tags"] == [] and note["has_audio"] is False


def test_repeated_client_id_with_voice_fields_is_idempotent(stt_client: TestClient) -> None:
    cid = "66666666-6666-4666-8666-666666666666"
    assert stt_client.post("/api/notes", json=_voice_payload(cid)).status_code == 201
    res = stt_client.post("/api/notes", json=_voice_payload(cid))
    assert res.status_code == 200
    assert len(stt_client.get("/api/notes").json()) == 1


def test_transcribe_then_save_end_to_end_with_the_fake_provider(
    stt_client: TestClient, audio_dir: Path
) -> None:
    """Tracer: upload → fake transcript → reviewed note with raw transcript and tags."""
    from tests.conftest import wav_bytes

    tr = stt_client.post(
        "/api/transcriptions",
        files={"file": ("audio.webm", wav_bytes(3), "audio/webm")},
        data={"language": "pt", "duration_ms": "3000"},
    )
    assert tr.status_code == 200
    transcript = tr.json()
    res = stt_client.post(
        "/api/notes",
        json={
            "body": transcript["cleaned_text"],
            "client_id": "77777777-7777-4777-8777-777777777777",
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "source": "voice",
            "raw_transcript": transcript["raw_transcript"],
            "tags": ["ansiedade"],
        },
    )
    assert res.status_code == 201
    note = res.json()
    assert note["raw_transcript"] == transcript["raw_transcript"]
    assert note["tags"] == [{"id": note["tags"][0]["id"], "name": "Ansiedade", "kind": "emotion"}]
    assert not audio_dir.exists() or not any(audio_dir.iterdir())


# --- opt-in audio flow (plan 02-01 Task 4) ------------------------------------------


def test_full_opt_in_flow_attach_then_delete_cascades(
    stt_client: TestClient, audio_dir: Path
) -> None:
    note = stt_client.post(
        "/api/notes",
        json=_voice_payload("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"),
    ).json()
    assert note["has_audio"] is False
    from tests.conftest import wav_bytes

    attach = stt_client.post(
        f"/api/notes/{note['id']}/audio",
        files={"file": ("audio.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert attach.status_code == 201
    assert len(list(audio_dir.glob("*.bin"))) == 1
    listed = stt_client.get("/api/notes").json()
    assert [n["has_audio"] for n in listed if n["id"] == note["id"]] == [True]
    assert stt_client.delete(f"/api/notes/{note['id']}").status_code == 204
    assert list(audio_dir.glob("*.bin")) == []
    with TestClient(create_app(get_settings())) as _:
        pass
    from sqlalchemy import select

    from app.db import engine_factory, make_session_factory

    engine = engine_factory(get_settings().db_path, get_settings().db_key)
    with make_session_factory(engine)() as db:
        assert db.scalars(select(AudioFile)).all() == []
    engine.dispose()


def test_attach_requires_a_session_and_a_known_note(stt_client: TestClient, settings) -> None:  # type: ignore[no-untyped-def]
    with TestClient(create_app(settings)) as anonymous:
        res = anonymous.post(
            "/api/notes/1/audio",
            files={"file": ("a.webm", b"x", "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": "1"},
        )
        assert res.status_code == 401
        assert anonymous.delete("/api/notes/1").status_code == 401
    assert (
        stt_client.post(
            "/api/notes/999999/audio",
            files={"file": ("a.webm", b"x", "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": "1"},
        ).status_code
        == 404
    )
    assert stt_client.delete("/api/notes/999999").status_code == 404
