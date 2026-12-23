"""ORM models: User, Credential, Session, Note, Tag, NoteTag and AudioFile.

``notes_fts`` (FTS5 virtual table kept in sync by triggers) lives only in the
Alembic migration; Phase 3 queries it directly with SQL. Phase 2 adds the tags
tables (reusable by Phase 3) and ``audio_files`` (opt-in encrypted audio).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Table,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    # Stable WebAuthn user handle (32 random bytes), generated at setup; never derived from the id.
    webauthn_user_id: Mapped[bytes | None] = mapped_column(LargeBinary, unique=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    credentials: Mapped[list[Credential]] = relationship(back_populates="user")
    notes: Mapped[list[Note]] = relationship(back_populates="user")


class Credential(Base):
    """A registered passkey (WebAuthn credential)."""

    __tablename__ = "credentials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    credential_id: Mapped[bytes] = mapped_column(LargeBinary, unique=True, nullable=False)
    public_key: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    sign_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    transports: Mapped[str | None] = mapped_column(Text, nullable=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    user: Mapped[User] = relationship(back_populates="credentials")


class Session(Base):
    """Server-side opaque session; only the SHA-256 of the token is stored."""

    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    challenge: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)


class Tag(Base):
    """A patient-defined tag (emotion, trigger or free); unique per user once normalized."""

    __tablename__ = "tags"
    __table_args__ = (UniqueConstraint("user_id", "normalized", name="uq_tags_user_normalized"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    normalized: Mapped[str] = mapped_column(String(40), nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # emotion | trigger | custom
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

class Note(Base):
    __tablename__ = "notes"
    __table_args__ = (UniqueConstraint("user_id", "client_id", name="uq_notes_user_client"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    client_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    title: Mapped[str] = mapped_column(String(80), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    # ISO 8601 string exactly as sent by the client (offset preserved); ordered by julianday().
    occurred_at: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="para_levar", nullable=False)
    # Phase 2 (voice): the STT text verbatim (never modified) and how the note was captured.
    raw_transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(8), default="text", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=_utcnow, server_default=func.current_timestamp(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=_utcnow,
        onupdate=_utcnow,
        server_default=func.current_timestamp(),
        nullable=False,
    )

    user: Mapped[User] = relationship(back_populates="notes")
    tags: Mapped[list[Tag]] = relationship(
        secondary="note_tags",
        order_by=[func.lower(Tag.name), Tag.id],
        collection_class=list,
        lazy="selectin",
    )
    audio: Mapped[AudioFile | None] = relationship(back_populates="note", lazy="selectin")


# Many-to-many between notes and tags (Phase 2; Phase 3 reuses it for one-tap tags).
note_tags = Table(
    "note_tags",
    Base.metadata,
    Column("note_id", ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id"), primary_key=True),
)




class AudioFile(Base):
    """Opt-in kept audio: the encrypted bytes live at ``audio/<public_id>.bin`` (D-02)."""

    __tablename__ = "audio_files"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    note_id: Mapped[int] = mapped_column(ForeignKey("notes.id"), unique=True, nullable=False)
    public_id: Mapped[uuid.UUID] = mapped_column(Uuid, unique=True, nullable=False)
    mime: Mapped[str] = mapped_column(String(64), nullable=False)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    # 12-byte AES-GCM nonce; the 16-byte authentication tag travels appended to the ciphertext.
    nonce: Mapped[bytes] = mapped_column(LargeBinary(12), nullable=False)
    # pending while the file is being written, ready once the ciphertext is on disk
    status: Mapped[str] = mapped_column(String(8), default="ready", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)

    note: Mapped[Note] = relationship(back_populates="audio")


class WebauthnChallenge(Base):
    """Single-use server-side challenge for a WebAuthn ceremony (register or authenticate).

    The browser only holds an opaque token in a short-lived HttpOnly cookie; the challenge
    itself never leaves the server and is deleted as soon as it is consumed or expires.
    """

    __tablename__ = "webauthn_challenges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # register | authenticate
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    challenge: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
