"""note original text: notes.original_body (the typed note's body before its first AI accept)

Revision ID: 0006_note_original_body
Revises: 0005_contained_ai
Create Date: 2026-12-25

"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_note_original_body"
down_revision: str | Sequence[str] | None = "0005_contained_ai"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Plain ALTER TABLE ADD COLUMN (no batch context): `notes` carries the FTS5 triggers and is
    # the parent of foreign keys, so the table must not be rebuilt. The column is nullable and
    # nothing is rewritten: every existing row answers `original_body: null`.
    op.add_column("notes", sa.Column("original_body", sa.Text(), nullable=True))


def downgrade() -> None:
    # Native DROP COLUMN (SQLite >= 3.35): the FTS5 triggers and the child rows stay.
    op.drop_column("notes", "original_body")
