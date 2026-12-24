"""Phase 3 kept audio (D-05, PRV-03): authenticated streaming playback and audio-only deletion.

The bytes are decrypted in memory per request (``AudioStore.read``) and streamed with manual
single-range ``206`` support; plaintext never touches the disk; the answer is never cached.
"""

from __future__ import annotations

from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.main import create_app
from app.models import AudioFile, User
from app.notes.service import delete_audio_only, parse_range, read_audio_bytes
from tests.conftest import wav_bytes

WAV = wav_bytes(1)


def _note_with_audio(stt_client: TestClient, body: str = "Nota com áudio") -> tuple[int, bytes]:
    res = stt_client.post(
        "/api/notes",
        json={
            "body": body,
            "client_id": str(uuid4()),
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "source": "voice",
            "raw_transcript": "  " + body + "  ",
        },
    )
    assert res.status_code == 201, res.text
    note_id = int(res.json()["id"])
    attach = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("audio.webm", WAV, "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert attach.status_code == 201, attach.text
    return note_id, WAV


def _files_under(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file() and p.suffix != ".db"]


def test_get_audio_streams_full_body_with_no_store(
    stt_client: TestClient, settings: Settings
) -> None:
    note_id, data = _note_with_audio(stt_client)
    res = stt_client.get(f"/api/notes/{note_id}/audio")
    assert res.status_code == 200, res.text
    assert res.content == data  # the decrypted upload, byte for byte
    assert res.headers["content-type"].startswith("audio/webm")
    assert res.headers["accept-ranges"] == "bytes"
    assert res.headers["cache-control"] == "no-store"
    assert res.headers["content-disposition"] == "inline"
    assert res.headers["content-length"] == str(len(data))
    # Real-phone finding (Phase 3): 200 here, but the browser refused `<audio src="blob:…">`
    # because the CSP had no `media-src`; the answer must allow same-origin and blob media.
    assert "media-src 'self' blob:;" in res.headers["content-security-policy"]
    assert "content-range" not in res.headers
    assert "etag" not in res.headers and "last-modified" not in res.headers
    # Without a session the route does not exist for the caller.
    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.get(f"/api/notes/{note_id}/audio").status_code == 401
        assert anonymous.delete(f"/api/notes/{note_id}/audio").status_code == 401


def test_range_request_returns_206_slice(stt_client: TestClient) -> None:
    note_id, data = _note_with_audio(stt_client)
    total = len(data)
    res = stt_client.get(f"/api/notes/{note_id}/audio", headers={"Range": "bytes=4-11"})
    assert res.status_code == 206, res.text
    assert res.headers["content-range"] == f"bytes 4-11/{total}"
    assert res.headers["content-length"] == "8"
    assert res.headers["accept-ranges"] == "bytes" and res.headers["cache-control"] == "no-store"
    assert res.headers["content-type"].startswith("audio/webm")
    assert res.content == data[4:12]
    for header, expected in (
        ("bytes=0-0", f"bytes 0-0/{total}"),
        ("bytes=12-", f"bytes 12-{total - 1}/{total}"),
        ("bytes=-5", f"bytes {total - 5}-{total - 1}/{total}"),
        (f"bytes={total - 1}-{total - 1}", f"bytes {total - 1}-{total - 1}/{total}"),
        ("bytes=0-100000", f"bytes 0-{total - 1}/{total}"),
    ):
        res = stt_client.get(f"/api/notes/{note_id}/audio", headers={"Range": header})
        assert res.status_code == 206, header
        assert res.headers["content-range"] == expected, header
        start, end = (int(x) for x in expected.split(" ")[1].split("/")[0].split("-"))
        assert res.content == data[start : end + 1], header


def test_invalid_or_unsatisfiable_range_returns_200(stt_client: TestClient) -> None:
    note_id, data = _note_with_audio(stt_client)
    total = len(data)
    for header in (
        "bytes=999999-",
        f"bytes={total + 1}-",
        "bytes=5-2",
        "bytes=0-1,3-4",
        "bytes=abc",
        "bytes=-",
        "bytes=",
        "bytes=-0",
        "items=0-1",
        "bytes= 0-1",
        "bytes=0-1 ",
        "bytes=+1-2",
    ):
        res = stt_client.get(f"/api/notes/{note_id}/audio", headers={"Range": header})
        assert res.status_code == 200, header
        assert res.content == data and "content-range" not in res.headers, header


def test_parse_range_unit() -> None:
    assert parse_range(None, 10) is None
    assert parse_range("", 10) is None
    assert parse_range("bytes=0-4", 10) == (0, 4)
    assert parse_range("bytes=4-9", 10) == (4, 9)
    assert parse_range("bytes=4-100", 10) == (4, 9)
    assert parse_range("bytes=7-", 10) == (7, 9)
    assert parse_range("bytes=-3", 10) == (7, 9)
    assert parse_range("bytes=-30", 10) == (0, 9)
    for header in (
        "bytes=10-",
        "bytes=11-12",
        "bytes=-0",
        "bytes=5-2",
        "bytes=0-1,2-3",
        "bytes=a-b",
        "bytes=1.0-2",
        "items=0-1",
        "bytes=",
        "bytes=-",
        "bytes=0-1 ",
        " bytes=0-1",
        "Bytes=0-1",
    ):
        assert parse_range(header, 10) is None, header
    assert parse_range("bytes=0-", 0) is None
    assert parse_range("bytes=0-0", 1) == (0, 0)


def test_audio_404_without_audio_or_for_another_user(
    stt_client: TestClient, db_session: Session, settings: Settings
) -> None:
    plain = stt_client.post(
        "/api/notes",
        json={
            "body": "Sem áudio",
            "client_id": str(uuid4()),
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()
    plain_id = int(plain["id"])
    assert stt_client.get(f"/api/notes/{plain_id}/audio").status_code == 404
    assert stt_client.delete(f"/api/notes/{plain_id}/audio").status_code == 404
    assert stt_client.get("/api/notes/999999/audio").status_code == 404
    assert stt_client.delete("/api/notes/999999/audio").status_code == 404
    assert (
        stt_client.get(f"/api/notes/{plain_id}/audio", headers={"Range": "bytes=0-1"}).status_code
        == 404
    )
    # The plain note is untouched by the audio-only DELETE.
    assert stt_client.get(f"/api/notes/{plain_id}").json()["body"] == "Sem áudio"

    note_id, _ = _note_with_audio(stt_client, "Com áudio")
    db_session.expire_all()
    other = User(username="intruder", password_hash="x")
    db_session.add(other)
    db_session.commit()
    with pytest.raises(HTTPException) as info:
        read_audio_bytes(db_session, settings, other, note_id)
    assert info.value.status_code == 404
    with pytest.raises(HTTPException) as info:
        delete_audio_only(db_session, settings, other, note_id)
    assert info.value.status_code == 404
    db_session.expire_all()
    assert db_session.scalars(select(AudioFile)).first() is not None
    assert stt_client.get(f"/api/notes/{note_id}/audio").status_code == 200


def test_delete_audio_only_keeps_the_note(
    stt_client: TestClient, db_session: Session, audio_dir: Path, tmp_path: Path
) -> None:
    note_id, data = _note_with_audio(stt_client)
    before = stt_client.get(f"/api/notes/{note_id}").json()
    assert before["has_audio"] is True and before["body"] == "Nota com áudio"
    assert len(list(audio_dir.glob("*.bin"))) == 1

    # Playback leaves no plaintext anywhere on disk (the ciphertext is all that exists).
    assert stt_client.get(f"/api/notes/{note_id}/audio").content == data
    files = _files_under(tmp_path)
    assert len(list(audio_dir.glob("*.bin"))) == 1
    for path in files:
        raw = path.read_bytes()
        assert data not in raw, path
        assert data[:12] not in raw, path  # the RIFF/WAVE header never appears in clear

    res = stt_client.delete(f"/api/notes/{note_id}/audio")
    assert res.status_code == 204 and res.content == b""
    after = stt_client.get(f"/api/notes/{note_id}").json()
    assert after["has_audio"] is False
    assert {k: v for k, v in after.items() if k != "has_audio"} == {
        k: v for k, v in before.items() if k != "has_audio"
    }
    assert list(audio_dir.glob("*.bin")) == []
    db_session.expire_all()
    assert db_session.scalars(select(AudioFile)).all() == []
    assert stt_client.delete(f"/api/notes/{note_id}/audio").status_code == 404
    assert stt_client.get(f"/api/notes/{note_id}/audio").status_code == 404
    assert stt_client.get("/api/notes").json()[0]["has_audio"] is False
    # The note itself still deletes normally afterwards.
    assert stt_client.delete(f"/api/notes/{note_id}").status_code == 204
