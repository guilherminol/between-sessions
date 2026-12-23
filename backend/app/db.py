"""Database access: one engine factory over SQLCipher for app, Alembic and tests.

The whole SQLite file is encrypted by SQLCipher through the ``sqlite+pysqlcipher``
dialect with the self-contained ``sqlcipher3`` module (FTS5 compiled in). The key
comes only from ``Settings.db_key``. Nothing else in the application may open the
database file (never the stdlib ``sqlite3``).
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import sqlcipher3
from fastapi import Request
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.sql import text

from app.config import Settings


class Base(DeclarativeBase):
    pass


def engine_factory(db_path: str, key: str) -> Engine:
    """Open ``db_path`` as a SQLCipher-encrypted SQLite database keyed with ``key``."""
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite+pysqlcipher://:{key}@/{db_path}",
        module=sqlcipher3,
        connect_args={"check_same_thread": False},
        pool_pre_ping=True,
    )

    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn: Any, _record: Any) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys = ON")
        cur.execute("PRAGMA journal_mode = WAL")
        cur.close()

    return engine


def make_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db(request: Request) -> Iterator[Session]:
    """FastAPI dependency: yield a Session bound to the application engine."""
    factory: sessionmaker[Session] = request.app.state.session_factory
    db: Session = factory()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def check_connection(engine: Engine) -> str | None:
    """Return the SQLCipher version when the database opens, None otherwise."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            version: str | None = conn.execute(text("PRAGMA cipher_version")).scalar()
            return str(version) if version else None
    except Exception:
        return None


def run_migrations(settings: Settings | None = None) -> None:
    """Apply Alembic migrations through the same engine factory (same key, same dialect)."""
    from alembic.config import Config

    from alembic import command

    backend_root = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_root / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_root / "alembic"))
    if settings is not None:
        cfg.attributes["settings"] = settings
    command.upgrade(cfg, "head")
