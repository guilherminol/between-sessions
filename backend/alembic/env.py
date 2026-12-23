"""Alembic environment: opens the SQLCipher file through the application's engine factory.

No database URL is set here or in alembic.ini — the key travels only through the
environment (``DB_KEY``), exactly as the application does (Pitfall 13).
"""

from __future__ import annotations

from alembic import context

from app import models  # noqa: F401  (registers the ORM models on Base.metadata)
from app.config import Settings, get_settings
from app.db import Base, engine_factory

config = context.config
target_metadata = Base.metadata


def _settings() -> Settings:
    cached = config.attributes.get("settings")
    return cached if isinstance(cached, Settings) else get_settings()


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (emit SQL without a live connection)."""
    settings = _settings()
    context.configure(
        url=f"sqlite+pysqlcipher:///{settings.db_path}",
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations with a live connection opened by the engine factory (key applied)."""
    settings = _settings()
    engine = engine_factory(settings.db_path, settings.db_key)
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
