"""STT settings (D-06, D-14): fake refused in production, keys required in production only."""

from __future__ import annotations

import pytest

from app.config import get_settings
from tests.test_production_config import _env


def _dev(monkeypatch: pytest.MonkeyPatch, **overrides: str) -> None:
    base = {
        "ENV": "development",
        "DB_KEY": "0f" * 32,
        "DB_PATH": "/tmp/between-sessions-dev-stt.db",
        "SETUP_SECRET": "s",
        "APP_ORIGIN": "http://localhost:5173",
        "RP_ID": "localhost",
        "STATIC_DIR": "/tmp/x",
        "GROQ_API_KEY": "",
        "OPENAI_API_KEY": "",
        "STT_PROVIDER": "groq",
    }
    base.update(overrides)
    for k, v in base.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()


def test_default_provider_is_groq(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STT_PROVIDER", "")
    _dev(monkeypatch)
    monkeypatch.delenv("STT_PROVIDER")
    settings = get_settings()
    assert settings.stt_provider == "groq"
    assert settings.groq_stt_model == "whisper-large-v3-turbo"
    assert settings.max_audio_seconds == 600 and settings.max_audio_bytes == 20 * 1024 * 1024
    get_settings.cache_clear()


def test_fake_provider_is_refused_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, STT_PROVIDER="fake")
    with pytest.raises(RuntimeError, match="fake is only allowed in development"):
        get_settings()
    get_settings.cache_clear()


@pytest.mark.parametrize("provider,key", [("groq", "GROQ_API_KEY"), ("openai", "OPENAI_API_KEY")])
def test_production_requires_the_provider_key(
    monkeypatch: pytest.MonkeyPatch, provider: str, key: str
) -> None:
    _env(monkeypatch, STT_PROVIDER=provider, GROQ_API_KEY="", OPENAI_API_KEY="")
    with pytest.raises(RuntimeError, match=f"{key} is required"):
        get_settings()
    get_settings.cache_clear()
    _env(monkeypatch, STT_PROVIDER=provider, GROQ_API_KEY="k", OPENAI_API_KEY="k")
    assert get_settings().stt_provider == provider
    get_settings.cache_clear()


def test_development_runs_without_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    _dev(monkeypatch, STT_PROVIDER="groq")
    assert get_settings().groq_api_key == ""
    get_settings.cache_clear()
    _dev(monkeypatch, STT_PROVIDER="fake")
    assert get_settings().stt_provider == "fake"
    get_settings.cache_clear()


def test_audio_limits_cannot_exceed_the_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    _dev(monkeypatch, MAX_AUDIO_SECONDS="601")
    with pytest.raises(RuntimeError, match="audio limits cannot exceed"):
        get_settings()
    get_settings.cache_clear()
    _dev(monkeypatch, MAX_AUDIO_BYTES=str(20 * 1024 * 1024 + 1))
    with pytest.raises(RuntimeError, match="audio limits cannot exceed"):
        get_settings()
    get_settings.cache_clear()


def test_unknown_provider_fails_fast_at_settings_construction(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Any value outside the Literal is refused by pydantic (a ValueError) before the app starts."""
    _dev(monkeypatch, STT_PROVIDER="azure")
    with pytest.raises(ValueError, match="stt_provider"):
        get_settings()
    get_settings.cache_clear()


# --- .env.example stays in sync with Settings (plan 02-04 Task 2) --------------------------


def test_env_example_variables_match_the_settings_fields() -> None:
    from pathlib import Path

    from app.config import Settings

    env_example = (Path(__file__).resolve().parents[2] / ".env.example").read_text(encoding="utf-8")
    documented = {
        line.split("=", 1)[0]
        for line in env_example.splitlines()
        if "=" in line and not line.startswith("#")
    }
    fields = {name.upper() for name in Settings.model_fields}
    stt_vars = {
        "STT_PROVIDER",
        "GROQ_API_KEY",
        "OPENAI_API_KEY",
        "OPENAI_STT_MODEL",
        "STT_LANGUAGE",
        "LOCAL_WHISPER_MODEL",
        "LOCAL_WHISPER_THREADS",
    }
    # Every documented STT variable is a real setting, and every STT setting is documented
    # (internal knobs such as MAX_AUDIO_BYTES and FFMPEG_BIN stay undocumented on purpose).
    assert stt_vars <= documented
    assert stt_vars <= fields
    compose_only = {"APP_PORT"}  # read by docker-compose.yml for the host port, not by the app
    assert documented - compose_only <= fields, sorted(documented - compose_only - fields)
