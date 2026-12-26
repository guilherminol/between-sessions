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


@pytest.fixture(autouse=True)
def _fresh_login_limiter() -> Iterator[None]:
    """The login throttle is process-wide; every test starts with a clean slate."""
    from app.auth.rate_limit import login_limiter

    login_limiter.clear()
    yield
    login_limiter.clear()


@pytest.fixture(autouse=True)
def _fresh_public_limiter() -> Iterator[None]:
    """The public share page's throttle is process-wide too (plan 05-04): a clean slate per test."""
    from app.share.rate_limit import public_limiter

    public_limiter.clear()
    yield
    public_limiter.clear()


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


def _setup_owner(c: TestClient) -> None:
    res = c.post(
        "/api/auth/setup",
        json={"setup_secret": TEST_SETUP_SECRET, "password": "correct horse battery staple"},
    )
    assert res.status_code == 201, res.text


@pytest.fixture
def client(app: Any) -> Iterator[TestClient]:
    """Default stack: the owner exists (created through setup) and is logged in."""
    with TestClient(app) as c:
        _setup_owner(c)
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


# --- access fixtures (plan 01-02) -------------------------------------------------

OWNER_PASSWORD = "correct horse battery staple"


@pytest.fixture
def dev_settings(settings: Settings) -> Settings:
    return settings


@pytest.fixture
def client_no_user(settings: Settings) -> Iterator[TestClient]:
    """Fresh stack without an owner (setup_required)."""
    with TestClient(create_app(settings)) as c:
        yield c


@pytest.fixture
def client_owner(client: TestClient) -> Iterator[TestClient]:
    """Stack whose owner exists (created through the setup endpoint) and is logged in."""
    yield client


@pytest.fixture
def production_settings(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Settings]:
    monkeypatch.setenv("ENV", "production")
    monkeypatch.setenv("DB_KEY", TEST_KEY)
    monkeypatch.setenv("DB_PATH", str(tmp_path / "prod" / "test.db"))
    monkeypatch.setenv("SETUP_SECRET", TEST_SETUP_SECRET)
    monkeypatch.setenv("APP_ORIGIN", "https://sessions.example.com")
    monkeypatch.setenv("RP_ID", "sessions.example.com")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "no-static"))
    # Phase 2: production requires the key of the configured provider (groq by default).
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")
    get_settings.cache_clear()
    yield Settings()
    get_settings.cache_clear()


# --- speech-to-text fixtures (plan 02-01) ---------------------------------------


def wav_bytes(seconds: float = 3.0, rate: int = 16000, freq: float = 440.0) -> bytes:
    """A 16 kHz mono 16-bit sine with a RIFF/WAVE header (content is irrelevant to providers)."""
    import io
    import math
    import struct

    n = int(seconds * rate)
    data = bytearray(n * 2)
    for i in range(n):
        struct.pack_into("<h", data, i * 2, int(math.sin(2 * math.pi * freq * i / rate) * 8000))
    buf = io.BytesIO()
    buf.write(b"RIFF")
    buf.write(struct.pack("<I", 36 + len(data)))
    buf.write(b"WAVEfmt ")
    buf.write(struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16))
    buf.write(b"data")
    buf.write(struct.pack("<I", len(data)))
    buf.write(bytes(data))
    return buf.getvalue()


@pytest.fixture
def stt_settings(settings: Settings, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Settings:
    """Development settings on the fake provider with a temporary audio directory."""
    audio_dir = tmp_path / "audio"
    monkeypatch.setenv("STT_PROVIDER", "fake")
    monkeypatch.setenv("AUDIO_DIR", str(audio_dir))
    get_settings.cache_clear()
    s = Settings()
    s.audio_dir = str(audio_dir)
    s.max_audio_bytes = 20 * 1024 * 1024
    return s


@pytest.fixture
def stt_client(stt_settings: Settings) -> Iterator[TestClient]:
    """Logged-in stack on the fake provider (the audio directory stays observable)."""
    with TestClient(create_app(stt_settings)) as c:
        _setup_owner(c)
        yield c


@pytest.fixture
def audio_dir(stt_settings: Settings) -> Path:
    return Path(stt_settings.audio_dir)


# --- contained-AI fixtures (plan 04-01) ---------------------------------------------


@pytest.fixture
def ai_settings(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> Iterator[Settings]:
    """Development settings on the fake LLM provider; the fake state is reset around each test."""
    from app.llm import fake_provider

    monkeypatch.setenv("LLM_PROVIDER", "fake")
    get_settings.cache_clear()
    fake_provider.reset()
    yield Settings()
    fake_provider.reset()
    get_settings.cache_clear()


@pytest.fixture
def ai_client(ai_settings: Settings) -> Iterator[TestClient]:
    """Logged-in stack on the fake LLM provider (``fake_provider.call_count()`` is per test)."""
    with TestClient(create_app(ai_settings)) as c:
        _setup_owner(c)
        yield c
