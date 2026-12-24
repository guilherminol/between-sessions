"""contained AI: users.ai_consent_at (LGPD consent), notes.ai_questions + notes.ai_questions_at

Revision ID: 0005_contained_ai
Revises: 0004_sessions_panel
Create Date: 2026-12-24

"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_contained_ai"
down_revision: str | Sequence[str] | None = "0004_sessions_panel"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Plain ALTER TABLE ADD COLUMN (no batch context): `users` and `notes` are parents of
    # foreign keys and `notes` carries the FTS5 triggers, so neither table may be rebuilt.
    # Both columns are nullable and nothing is rewritten: consent is per user, the reflective
    # questions are a JSON list saved by the AI module (the only thing it ever writes).
    op.add_column("users", sa.Column("ai_consent_at", sa.DateTime(), nullable=True))
    op.add_column("notes", sa.Column("ai_questions", sa.Text(), nullable=True))
    op.add_column("notes", sa.Column("ai_questions_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    # Native DROP COLUMN (SQLite >= 3.35): the FTS5 triggers and the child rows stay.
    op.drop_column("notes", "ai_questions_at")
    op.drop_column("notes", "ai_questions")
    op.drop_column("users", "ai_consent_at")
