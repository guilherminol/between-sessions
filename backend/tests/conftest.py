"""Shared fixtures: a temporary SQLCipher file per test, a TestClient and a raw engine.

Environment variables are set BEFORE ``app.main`` is imported so the module-level
``app`` never sees a missing ``DB_KEY``.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

TEST_KEY = "0f" * 32  # 64 hex chars (never a real key)
WRONG_KEY = "f0" * 32
TEST_SETUP_SECRET = "test-setup-secret"
BASE_ENV = {
    "ENV": "development",
    "DB_KEY": TEST_KEY,
    "DB_PATH": "/tmp/between-sessions-import-only.db",
    "SETUP_SECRET": TEST_SETUP_SECRET,
    "APP_ORIGIN": "http://127.0.0.1:8080",
    "RP_ID": "127.0.0.1",
    "STATIC_DIR": "/tmp/between-sessions-no-static",
}

for _k, _v in BASE_ENV.items():
    os.environ.setdefault(_k, _v)

from app.config import Settings, get_settings  # noqa: E402
from app.db import engine_factory, make_session_factory  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture
def test_key() -> str:
    return TEST_KEY


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    d = tmp_path / "data"
    d.mkdir()
    return d


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, data_dir: Path) -> Iterator[Settings]:
    monkeypatch.setenv("ENV", "development")
    monkeypatch.setenv("DB_KEY", TEST_KEY)
    monkeypatch.setenv("DB_PATH", str(data_dir / "test.db"))
    monkeypatch.setenv("SETUP_SECRET", TEST_SETUP_SECRET)
    monkeypatch.setenv("APP_ORIGIN", "http://127.0.0.1:8080")
    monkeypatch.setenv("RP_ID", "127.0.0.1")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "no-static"))
    get_settings.cache_clear()
    s = Settings()
    yield s
    get_settings.cache_clear()


@pytest.fixture
def app(settings: Settings) -> Any:
    return create_app(settings)


@pytest.fixture
def client(app: Any) -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db_session(settings: Settings) -> Iterator[Session]:
    engine = engine_factory(settings.db_path, settings.db_key)
    factory = make_session_factory(engine)
    db: Session = factory()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture
def raw_engine(settings: Settings) -> Iterator[Engine]:
    engine = engine_factory(settings.db_path, settings.db_key)
    try:
        yield engine
    finally:
        engine.dispose()


def sql_scalar(engine: Engine, statement: str) -> Any:
    with engine.connect() as conn:
        return conn.execute(text(statement)).scalar()
