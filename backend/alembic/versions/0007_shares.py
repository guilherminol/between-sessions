"""shares: frozen share snapshots behind a hashed 256-bit token (Phase 5, D-03, D-04)

Revision ID: 0007_shares
Revises: 0006_note_original_body
Create Date: 2026-12-26

"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0007_shares"
down_revision: str | Sequence[str] | None = "0006_note_original_body"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Plain CREATE TABLE (no batch context): the table is new and nothing is rewritten.
    # `snapshot` is the share document JSON frozen at creation (no internal id inside); only the
    # SHA-256 of the token is stored, exactly like `sessions.token_hash`. The row goes with its
    # user (ON DELETE CASCADE) and the CHECK keeps the `text` mode — which never creates a
    # link — out of the table.
    op.create_table(
        "shares",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("token_hash", sa.Text(), nullable=False, unique=True),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("label", sa.String(length=40), nullable=True),
        sa.Column("snapshot", sa.Text(), nullable=False),
        sa.Column("note_count", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("mode IN ('hours24', 'single_use')", name="ck_shares_mode"),
    )


def downgrade() -> None:
    op.drop_table("shares")
