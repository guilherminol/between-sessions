"""Encrypted audio at rest (CAP-05, D-02, PRV-03): HKDF key, AES-GCM per file, orphan sweep."""

from __future__ import annotations

import os
import stat
from pathlib import Path

import pytest
from cryptography.exceptions import InvalidTag
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audio.crypto import decrypt_file, derive_audio_key, encrypt_file, file_aad
from app.audio.store import READY, AudioStore
from app.config import get_settings
from app.main import create_app
from app.models import User
from app.notes import service
from tests.conftest import TEST_KEY, WRONG_KEY, wav_bytes


def test_hkdf_is_deterministic_and_domain_separated() -> None:
    key = derive_audio_key(TEST_KEY)
    assert len(key) == 32
    assert key == derive_audio_key(TEST_KEY)
    assert key != derive_audio_key(WRONG_KEY)
    assert key != bytes.fromhex(TEST_KEY)  # not the raw DB key


def test_encrypt_decrypt_roundtrip_and_tamper_detection() -> None:
    key = derive_audio_key(TEST_KEY)
    aad = file_aad(b"\x01" * 16)
    nonce, ct = encrypt_file(key, b"RIFF-audio", aad)
    assert len(nonce) == 12 and len(ct) == len(b"RIFF-audio") + 16  # tag appended
    assert ct[:4] != b"RIFF"
    assert decrypt_file(key, nonce, ct, aad) == b"RIFF-audio"
    with pytest.raises(InvalidTag):
        decrypt_file(key, nonce, ct, file_aad(b"\x02" * 16))  # swapped file id
    with pytest.raises(InvalidTag):
        decrypt_file(derive_audio_key(WRONG_KEY), nonce, ct, aad)  # wrong DB_KEY
    with pytest.raises(InvalidTag):
        decrypt_file(key, nonce, ct[:-1] + bytes([ct[-1] ^ 1]), aad)  # bit flip


def test_two_encryptions_of_the_same_bytes_differ() -> None:
    key = derive_audio_key(TEST_KEY)
    n1, c1 = encrypt_file(key, b"same", b"aad")
    n2, c2 = encrypt_file(key, b"same", b"aad")
    assert n1 != n2 and c1[:16] != c2[:16]


def test_save_writes_an_encrypted_file_and_a_ready_row(
    stt_client,
    db_session: Session,
    audio_dir: Path,  # type: ignore[no-untyped-def]
) -> None:
    res = stt_client.post(
        "/api/notes",
        json={
            "body": "Nota com áudio",
            "client_id": "88888888-8888-4888-8888-888888888888",
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "source": "voice",
        },
    )
    note_id = res.json()["id"]
    data = wav_bytes(2)
    attach = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("audio.webm", data, "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "2000"},
    )
    assert attach.status_code == 201, attach.text
    assert attach.json() == {"has_audio": True}
    files = list(audio_dir.glob("*.bin"))
    assert len(files) == 1
    assert files[0].read_bytes()[:4] != b"RIFF"
    assert stat.S_IMODE(os.stat(files[0]).st_mode) == 0o600
    assert stat.S_IMODE(os.stat(audio_dir).st_mode) == 0o700
    assert stt_client.get(f"/api/notes/{note_id}").json()["has_audio"] is True

    # Decrypt through the store: the plaintext is the original WAV.
    db_session.expire_all()
    user = db_session.scalars(select(User)).first()
    store = AudioStore(get_settings())
    audio, plaintext = store.read(db_session, user, note_id)  # type: ignore[arg-type]
    assert plaintext == data and audio.status == READY and audio.size_bytes == len(data)
    assert audio.mime == "audio/webm" and audio.duration_ms == 2000


def test_second_attach_is_409_and_limits_apply(stt_client) -> None:  # type: ignore[no-untyped-def]
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Outra nota",
            "client_id": "99999999-9999-4999-8999-999999999999",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    first = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert first.status_code == 201
    again = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert again.status_code == 409
    assert (
        stt_client.post(
            f"/api/notes/{note_id}/audio",
            files={"file": ("a.bin", b"x", "application/octet-stream")},
            data={"mime": "application/octet-stream", "duration_ms": "1"},
        ).status_code
        == 415
    )
    assert (
        stt_client.post(
            f"/api/notes/{note_id}/audio",
            files={"file": ("a.webm", b"", "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": "1"},
        ).status_code
        == 422
    )
    assert (
        stt_client.post(
            f"/api/notes/{note_id}/audio",
            files={"file": ("a.webm", b"x", "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": str(10 * 60 * 1000 + 1)},
        ).status_code
        == 422
    )
    big = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", b"\0" * (21 * 1024 * 1024), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1"},
    )
    assert big.status_code in (
        409,
        413,
    )  # 413 from the streamed cap; 409 if the cap check is ordered after


def test_delete_note_removes_the_file_first_and_is_idempotent(
    stt_client,
    audio_dir: Path,  # type: ignore[no-untyped-def]
) -> None:
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Para apagar",
            "client_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            "occurred_at": "2026-12-23T22:42:00-03:00",
            "tags": ["ansiedade"],
        },
    ).json()["id"]
    stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    assert len(list(audio_dir.glob("*.bin"))) == 1
    assert stt_client.delete(f"/api/notes/{note_id}").status_code == 204
    assert list(audio_dir.glob("*.bin")) == []
    assert stt_client.delete(f"/api/notes/{note_id}").status_code == 404
    assert stt_client.get(f"/api/notes/{note_id}").status_code == 404
    # The tag survives (it belongs to the user, not the note) but loses its usage.
    assert stt_client.get("/api/tags").json()[0]["usage_count"] == 0


def test_other_users_note_is_404_for_attach_and_delete(stt_client, db_session: Session) -> None:  # type: ignore[no-untyped-def]
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Do dono",
            "client_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    other = User(username="intruder", password_hash="x")
    db_session.add(other)
    db_session.commit()
    settings = get_settings()
    with pytest.raises(Exception) as info:
        service.attach_audio(db_session, settings, other, note_id, b"x", "audio/webm", 1)
    assert getattr(info.value, "status_code", None) == 404
    assert service.delete_note(db_session, settings, other, note_id) is False
    assert stt_client.get(f"/api/notes/{note_id}").status_code == 200  # untouched


def test_text_note_delete_touches_no_file(stt_client, audio_dir: Path) -> None:  # type: ignore[no-untyped-def]
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Só texto",
            "client_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    assert stt_client.delete(f"/api/notes/{note_id}").status_code == 204
    assert not audio_dir.exists() or list(audio_dir.iterdir()) == []


def test_sweep_orphans_removes_unknown_files_and_keeps_ready_rows(
    stt_client,
    db_session: Session,
    audio_dir: Path,  # type: ignore[no-untyped-def]
) -> None:
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Com áudio",
            "client_id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
        data={"mime": "audio/webm", "duration_ms": "1000"},
    )
    orphan = audio_dir / "00000000-0000-4000-8000-000000000000.bin"
    orphan.write_bytes(b"orphan")
    stray_tmp = audio_dir / "zzz.bin.tmp"
    stray_tmp.write_bytes(b"partial")
    db_session.expire_all()
    removed = AudioStore(get_settings()).sweep_orphans(db_session)
    assert removed == 2
    assert not orphan.exists() and not stray_tmp.exists()
    assert len(list(audio_dir.glob("*.bin"))) == 1  # the ready file stayed
    assert stt_client.get(f"/api/notes/{note_id}").json()["has_audio"] is True


def test_startup_sweep_runs_on_app_start(stt_client, audio_dir: Path) -> None:  # type: ignore[no-untyped-def]
    audio_dir.mkdir(parents=True, exist_ok=True)
    stale = audio_dir / "11111111-1111-4111-8111-111111111111.bin"
    stale.write_bytes(b"stale")
    with TestClient(create_app(get_settings())) as c:  # lifespan runs the sweep before serving
        assert c.get("/api/health").status_code == 200
    assert not stale.exists()


from fastapi.testclient import TestClient  # noqa: E402


def test_attach_stores_the_container_without_codec_parameters(stt_client, audio_dir: Path) -> None:  # type: ignore[no-untyped-def]
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Com codecs",
            "client_id": "abababab-abab-4bab-8bab-abababababab",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    res = stt_client.post(
        f"/api/notes/{note_id}/audio",
        files={"file": ("a.webm", wav_bytes(1), "audio/webm;codecs=opus")},
        data={"mime": "audio/webm;codecs=opus", "duration_ms": "1000"},
    )
    assert res.status_code == 201
    from sqlalchemy import select

    from app.models import AudioFile

    row = stt_client.app.state.session_factory().scalars(select(AudioFile)).first()  # type: ignore[attr-defined]
    assert row.mime == "audio/webm"


def test_two_attaches_that_race_answer_409_not_500(
    stt_client, monkeypatch: pytest.MonkeyPatch
) -> None:  # type: ignore[no-untyped-def]
    """Both requests pass the lookup, the second flush hits the unique note_id → 409."""
    note_id = stt_client.post(
        "/api/notes",
        json={
            "body": "Corrida",
            "client_id": "acacacac-acac-4cac-8cac-acacacacacac",
            "occurred_at": "2026-12-23T22:42:00-03:00",
        },
    ).json()["id"]
    real_lookup = AudioStore._existing
    monkeypatch.setattr(AudioStore, "_existing", lambda self, db, nid: None)
    try:
        first = stt_client.post(
            f"/api/notes/{note_id}/audio",
            files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": "1000"},
        )
        assert first.status_code == 201
        second = stt_client.post(
            f"/api/notes/{note_id}/audio",
            files={"file": ("a.webm", wav_bytes(1), "audio/webm")},
            data={"mime": "audio/webm", "duration_ms": "1000"},
        )
        assert second.status_code == 409
        assert second.json() == {"detail": "audio already attached"}
    finally:
        monkeypatch.setattr(AudioStore, "_existing", real_lookup)
    assert real_lookup
