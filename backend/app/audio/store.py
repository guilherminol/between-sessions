"""Encrypted audio files under ``audio_dir`` next to the SQLCipher database (D-02).

Default path: nothing is ever written here. Opt-in path: ``save`` inserts the row as
``pending``, writes ``audio/<public_id>.bin`` atomically (tmp + ``os.replace``) and marks
it ``ready``. ``delete`` removes the file first, then the row. ``sweep_orphans`` drops any
``.bin`` without a ``ready`` row (a crash between write and row, or a restored database).
"""

from __future__ import annotations

import logging
import os
import uuid
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.audio.crypto import decrypt_file, derive_audio_key, encrypt_file, file_aad
from app.config import Settings
from app.models import AudioFile, Note, User

logger = logging.getLogger("between_sessions.audio")
PENDING = "pending"
READY = "ready"


class AudioStore:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._dir = Path(settings.audio_dir)

    @property
    def directory(self) -> Path:
        return self._dir

    def _ensure_dir(self) -> Path:
        self._dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        return self._dir

    def _path(self, public_id: uuid.UUID) -> Path:
        return self._dir / f"{public_id}.bin"

    def save(
        self,
        db: Session,
        user: User,
        note: Note,
        data: bytes,
        mime: str,
        duration_ms: int,
    ) -> AudioFile:
        if note.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
        existing = self._existing(db, note.id)
        if existing is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "audio already attached")
        if len(data) > self._settings.max_audio_bytes:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "audio too large")
        directory = self._ensure_dir()
        public_id = uuid.uuid4()
        aad = file_aad(public_id.bytes)
        nonce, ciphertext = encrypt_file(derive_audio_key(self._settings.db_key), data, aad)

        audio = AudioFile(
            note_id=note.id,
            public_id=public_id,
            mime=mime,
            duration_ms=duration_ms,
            size_bytes=len(data),
            nonce=nonce,
            status=PENDING,
        )
        db.add(audio)
        try:
            db.flush()  # the row exists before the file lands (sweep_orphans can see it)
        except IntegrityError as exc:
            # Two attaches raced past the lookup above: one row per note, the other answers 409.
            db.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, "audio already attached") from exc

        target = self._path(public_id)
        tmp = target.with_suffix(".bin.tmp")
        with open(tmp, "wb") as fh:
            fh.write(ciphertext)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, target)
        os.chmod(target, 0o600)
        audio.status = READY
        db.flush()
        _ = directory
        return audio

    def _existing(self, db: Session, note_id: int) -> AudioFile | None:
        return db.scalars(select(AudioFile).where(AudioFile.note_id == note_id)).first()

    def read(self, db: Session, user: User, note_id: int) -> tuple[AudioFile, bytes]:
        """Owner-checked decrypt (tests and the Phase 5 export)."""
        note = db.scalars(select(Note).where(Note.id == note_id, Note.user_id == user.id)).first()
        if note is None or note.audio is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
        audio = note.audio
        ciphertext = self._path(audio.public_id).read_bytes()
        plaintext = decrypt_file(
            derive_audio_key(self._settings.db_key),
            bytes(audio.nonce),
            ciphertext,
            file_aad(audio.public_id.bytes),
        )
        return audio, plaintext

    def delete(self, db: Session, audio: AudioFile) -> None:
        """Remove the file first, then the row: a missing file is a leftover, never a stray row."""
        path = self._path(audio.public_id)
        path.unlink(missing_ok=True)
        db.delete(audio)
        db.flush()

    def sweep_orphans(self, db: Session) -> int:
        """Delete ``*.bin`` files without a ``ready`` row; return how many were removed."""
        if not self._dir.exists():
            return 0
        known = {
            str(public_id)
            for (public_id,) in db.execute(
                select(AudioFile.public_id).where(AudioFile.status == READY)
            ).all()
        }
        removed = 0
        for path in self._dir.glob("*.bin"):
            if path.stem not in known:
                path.unlink(missing_ok=True)
                removed += 1
        for stray in self._dir.glob("*.tmp"):
            stray.unlink(missing_ok=True)
            removed += 1
        return removed
