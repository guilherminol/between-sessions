"""webauthn user handle and single-use ceremony challenges

Revision ID: 0002_webauthn
Revises: 0001_initial
Create Date: 2026-12-23

"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0002_webauthn"
down_revision: Union[str, Sequence[str], None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("webauthn_user_id", sa.LargeBinary(), nullable=True))
        batch.create_unique_constraint("uq_users_webauthn_user_id", ["webauthn_user_id"])

    op.create_table(
        "webauthn_challenges",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("challenge", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("webauthn_challenges")
    with op.batch_alter_table("users") as batch:
        batch.drop_constraint("uq_users_webauthn_user_id", type_="unique")
        batch.drop_column("webauthn_user_id")
