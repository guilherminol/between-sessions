"""sessions panel: appointments, commitments, note_connections, notes.appointment_id, users.next_appointment_on

Revision ID: 0004_sessions_panel
Revises: 0003_voice_tags_audio
Create Date: 2026-12-24

"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_sessions_panel"
down_revision: str | Sequence[str] | None = "0003_voice_tags_audio"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Therapy-session record, numbered per user (the auth table keeps the name `sessions`).
    op.create_table(
        "appointments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("held_on", sa.String(length=40), nullable=False),
        sa.Column("resonated", sa.Text(), nullable=True),
        sa.Column("mood", sa.String(length=16), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.UniqueConstraint("user_id", "number", name="uq_appointments_user_number"),
    )

    # The week's commitments of one session; `position` keeps the order the user typed them in.
    op.create_table(
        "commitments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "appointment_id",
            sa.Integer(),
            sa.ForeignKey("appointments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("text", sa.String(length=120), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.UniqueConstraint("appointment_id", "position", name="uq_commitments_position"),
    )

    # Bidirectional note connections: one row per pair, always stored with note_a_id < note_b_id.
    op.create_table(
        "note_connections",
        sa.Column(
            "note_a_id",
            sa.Integer(),
            sa.ForeignKey("notes.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "note_b_id",
            sa.Integer(),
            sa.ForeignKey("notes.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.CheckConstraint("note_a_id < note_b_id", name="ck_note_connections_order"),
    )

    # Plain ALTER TABLE ADD COLUMN: `notes` and `users` are parents of foreign keys and
    # `notes` carries the FTS5 triggers, so neither table may be rebuilt (Alembic's batch
    # mode would copy-and-move the table). SQLite accepts an inline REFERENCES on ADD COLUMN.
    op.execute(
        "ALTER TABLE notes ADD COLUMN appointment_id INTEGER "
        "REFERENCES appointments (id) ON DELETE SET NULL"
    )
    op.create_index("ix_notes_appointment_id", "notes", ["appointment_id"])
    op.add_column("users", sa.Column("next_appointment_on", sa.String(length=10), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "next_appointment_on")
    op.drop_index("ix_notes_appointment_id", table_name="notes")
    op.drop_column("notes", "appointment_id")  # native DROP COLUMN (SQLite >= 3.35): triggers stay
    op.drop_table("note_connections")
    op.drop_table("commitments")
    op.drop_table("appointments")
