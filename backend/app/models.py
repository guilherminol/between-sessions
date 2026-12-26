"""ORM models: User, Credential, Session, Note, Tag, NoteTag, AudioFile, Appointment, Commitment
and Share.

``notes_fts`` (FTS5 virtual table kept in sync by triggers) lives only in the
Alembic migration; Phase 3 queries it directly with SQL. Phase 2 adds the tags
tables (reusable by Phase 3) and ``audio_files`` (opt-in encrypted audio).
Phase 3 adds the therapy-session record (``appointments``; ``sessions`` is the
auth table), ``commitments`` and the canonical ``note_connections`` pairs.
Phase 4 adds the AI consent on ``users`` and the saved reflective questions on ``notes``.
Phase 5 adds ``shares``: a frozen document snapshot behind a hashed token.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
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
    false,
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
    # Phase 3: optional date of the next appointment as ``YYYY-MM-DD`` (edited on the agenda, D-02).
    next_appointment_on: Mapped[str | None] = mapped_column(String(10), nullable=True)
    # Phase 4: the highlighted LGPD consent for the on-demand AI (D-06); null = not given/revoked.
    ai_consent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    credentials: Mapped[list[Credential]] = relationship(back_populates="user")
    notes: Mapped[list[Note]] = relationship(back_populates="user")
    shares: Mapped[list[Share]] = relationship(back_populates="user")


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
    # Phase 4 polish (✦ Reescrever): the typed note's body as it was before its first AI accept
    # (``PATCH … preserve_original``), written once and never changed; voice notes keep none
    # because ``raw_transcript`` already is their original.
    original_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Phase 3: the session that last moved this note on the agenda (rolled or triaged); the
    # session record may be deleted without touching the note.
    appointment_id: Mapped[int | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Phase 4: the last reflective questions the on-demand AI produced (JSON list, PT-BR) and
    # when; the AI module writes nothing else on a note (D-05, R-10).
    ai_questions: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_questions_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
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
    appointment: Mapped[Appointment | None] = relationship(back_populates="notes")


# Many-to-many between notes and tags (Phase 2; Phase 3 reuses it for one-tap tags).
note_tags = Table(
    "note_tags",
    Base.metadata,
    Column("note_id", ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tags.id"), primary_key=True),
)

# Manual bidirectional connections (Phase 3, D-06): one row per pair, stored with
# note_a_id < note_b_id; reads union both directions (no ORM relationship, explicit SQL).
note_connections = Table(
    "note_connections",
    Base.metadata,
    Column("note_a_id", ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
    Column("note_b_id", ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
    CheckConstraint("note_a_id < note_b_id", name="ck_note_connections_order"),
    Column(
        "created_at",
        DateTime,
        default=_utcnow,
        server_default=func.current_timestamp(),
        nullable=False,
    ),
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


class Commitment(Base):
    """One of the week's commitments of a closed session; ``done`` is toggled from the agenda."""

    __tablename__ = "commitments"
    __table_args__ = (
        UniqueConstraint("appointment_id", "position", name="uq_commitments_position"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    appointment_id: Mapped[int] = mapped_column(
        ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(String(120), nullable=False)
    done: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    appointment: Mapped[Appointment] = relationship(back_populates="commitments")


class Appointment(Base):
    """A closed therapy session (``sessions`` is the auth table).

    Records the triage, what resonated, the mood and the week's commitments (PST-01).
    """

    __tablename__ = "appointments"
    __table_args__ = (UniqueConstraint("user_id", "number", name="uq_appointments_user_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)  # 1, 2, … per user (D-02)
    # ISO 8601 instant of the session, normalized from the client's string (offset preserved).
    held_on: Mapped[str] = mapped_column(String(40), nullable=False)
    resonated: Mapped[str | None] = mapped_column(Text, nullable=True)
    mood: Mapped[str | None] = mapped_column(String(16), nullable=True)  # mais_leve | pensativo | …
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

    commitments: Mapped[list[Commitment]] = relationship(
        back_populates="appointment",
        order_by="Commitment.position",
        collection_class=list,
        lazy="selectin",
    )
    # Notes moved by this session (rolled pending items and triaged notes).
    notes: Mapped[list[Note]] = relationship(back_populates="appointment", order_by="Note.id")


class Share(Base):
    """A frozen share snapshot behind a hashed 256-bit token (Phase 5, D-03, D-04).

    ``snapshot`` is the share document JSON taken at creation: editing or deleting a note
    afterwards never changes it, and it carries no internal id. Only the SHA-256 of the token
    is stored (``token_hash``), like the auth ``sessions`` table. ``mode`` is ``hours24`` (valid
    until ``expires_at``) or ``single_use`` (valid until the first open sets ``used_at``);
    ``revoked_at`` invalidates either immediately. Timestamps are naive UTC like every model.
    """

    __tablename__ = "shares"
    __table_args__ = (CheckConstraint("mode IN ('hours24', 'single_use')", name="ck_shares_mode"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    # The optional alias of the byline ("De Maria"); null = anonymous.
    label: Mapped[str | None] = mapped_column(String(40), nullable=True)
    snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    note_count: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=_utcnow, server_default=func.current_timestamp(), nullable=False
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    user: Mapped[User] = relationship(back_populates="shares")
