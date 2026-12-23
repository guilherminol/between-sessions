"""voice notes: raw transcript + source, tags, note_tags and audio_files

Revision ID: 0003_voice_tags_audio
Revises: 0002_webauthn
Create Date: 2026-12-23

"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0003_voice_tags_audio"
down_revision: Union[str, Sequence[str], None] = "0002_webauthn"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("notes") as batch:
        batch.add_column(sa.Column("raw_transcript", sa.Text(), nullable=True))
        batch.add_column(
            sa.Column("source", sa.String(length=8), nullable=False, server_default="text")
        )

    op.create_table(
        "tags",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(length=40), nullable=False),
        sa.Column("normalized", sa.String(length=40), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("uq_tags_user_normalized", "tags", ["user_id", "normalized"], unique=True)

    op.create_table(
        "note_tags",
        sa.Column(
            "note_id", sa.Integer(), sa.ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("tag_id", sa.Integer(), sa.ForeignKey("tags.id"), primary_key=True),
    )

    op.create_table(
        "audio_files",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("note_id", sa.Integer(), sa.ForeignKey("notes.id"), nullable=False, unique=True),
        sa.Column("public_id", sa.Uuid(), nullable=False, unique=True),
        sa.Column("mime", sa.String(length=64), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("nonce", sa.LargeBinary(), nullable=False),
        sa.Column("status", sa.String(length=8), nullable=False, server_default="ready"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("audio_files")
    op.drop_table("note_tags")
    op.drop_index("uq_tags_user_normalized", table_name="tags")
    op.drop_table("tags")
    with op.batch_alter_table("notes") as batch:
        batch.drop_column("source")
        batch.drop_column("raw_transcript")
