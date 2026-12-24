"""PLT-04 / PRV-03: production settings fail fast on unsafe values (plan 01-04)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from tests.conftest import TEST_SETUP_SECRET


def _env(monkeypatch: pytest.MonkeyPatch, **overrides: str) -> None:
    base = {
        "ENV": "production",
        "DB_KEY": "0f" * 32,
        "DB_PATH": "/tmp/between-sessions-prod-test.db",
        "SETUP_SECRET": TEST_SETUP_SECRET,
        "APP_ORIGIN": "https://sessions.example.com",
        "RP_ID": "sessions.example.com",
        "STATIC_DIR": "/tmp/between-sessions-no-static",
        "GROQ_API_KEY": "test-key-not-real",  # Phase 2: production requires the provider key
    }
    base.update(overrides)
    for key, value in base.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()


def test_production_settings_are_valid_and_cookies_are_secure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _env(monkeypatch)
    settings = get_settings()
    assert settings.cookie_secure is True
    assert settings.allowed_origins == ("https://sessions.example.com",)
    get_settings.cache_clear()


def test_development_cookies_are_not_secure(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, ENV="development", APP_ORIGIN="http://127.0.0.1:8080", RP_ID="127.0.0.1")
    assert get_settings().cookie_secure is False
    assert "http://localhost:5173" in get_settings().allowed_origins
    get_settings.cache_clear()


@pytest.mark.parametrize(
    "overrides",
    [
        {"APP_ORIGIN": "http://sessions.example.com"},  # not https
        {"APP_ORIGIN": "https://other.example.com"},  # not the RP_ID host
        {"APP_ORIGIN": "https://sessions.example.com:8443"},  # port is not part of RP_ID
    ],
)
def test_origin_must_equal_https_rp_id_in_production(
    monkeypatch: pytest.MonkeyPatch, overrides: dict[str, str]
) -> None:
    _env(monkeypatch, **overrides)
    with pytest.raises(RuntimeError, match="APP_ORIGIN"):
        get_settings()
    get_settings.cache_clear()


@pytest.mark.parametrize(
    "key",
    ["", "abc", "AB" * 32, "0f" * 31, "0f" * 33, "zz" * 32, "0f" * 32 + "@x"],
)
def test_db_key_must_be_64_lowercase_hex(monkeypatch: pytest.MonkeyPatch, key: str) -> None:
    _env(monkeypatch, DB_KEY=key)
    with pytest.raises(RuntimeError, match="DB_KEY"):
        get_settings()
    get_settings.cache_clear()


def test_empty_setup_secret_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SETUP_SECRET="")
    with pytest.raises(RuntimeError, match="SETUP_SECRET"):
        get_settings()
    get_settings.cache_clear()


def test_app_refuses_to_start_with_unsafe_production_settings(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _env(monkeypatch, APP_ORIGIN="http://sessions.example.com")
    with pytest.raises(RuntimeError):
        create_app()  # type: ignore[call-arg]
    get_settings.cache_clear()


def test_wrong_key_in_production_reports_503_not_data(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    _env(monkeypatch, DB_PATH=str(tmp_path / "prod.db"))
    app: Any = create_app(get_settings())
    with TestClient(app) as client:
        client.post(
            "/api/auth/setup",
            json={"setup_secret": TEST_SETUP_SECRET, "password": "correct horse battery staple"},
        )
        assert client.get("/api/health").status_code == 200
    get_settings.cache_clear()
    _env(monkeypatch, DB_KEY="f0" * 32, DB_PATH=str(tmp_path / "prod.db"))
    broken: Any = create_app(get_settings())
    with TestClient(broken, raise_server_exceptions=False) as client:
        res = client.get("/api/health")
        assert res.status_code == 503
        assert res.json() == {"status": "error", "db": "error"}
    get_settings.cache_clear()


# --- Phase 2 packaging (plan 02-04): ffmpeg, the local-stt profile, documented STT variables


ROOT = Path(__file__).resolve().parents[2]


def _read(name: str) -> str:
    return (ROOT / name).read_text(encoding="utf-8")


def test_dockerfile_installs_ffmpeg_and_gates_the_local_extra() -> None:
    dockerfile = _read("Dockerfile")
    assert "apt-get install -y --no-install-recommends ffmpeg" in dockerfile
    assert "rm -rf /var/lib/apt/lists/*" in dockerfile
    assert "--extra local-stt" in dockerfile
    assert "ARG INSTALL_LOCAL_STT=0" in dockerfile
    assert "AUDIO_DIR=/data/audio" in dockerfile
    # The ffmpeg layer sits before the non-root switch, so apt can write as root.
    assert dockerfile.index("--no-install-recommends ffmpeg") < dockerfile.index("USER app")


def test_compose_has_opt_in_local_stt_profile() -> None:
    compose = _read("docker-compose.yml")
    assert "app-local-stt" in compose
    assert "profiles:" in compose and 'profiles: ["local-stt"]' in compose
    assert "STT_PROVIDER: faster-whisper-local" in compose
    assert "mem_limit: 2g" in compose and "cpus: 4.0" in compose
    assert 'INSTALL_LOCAL_STT: "1"' in compose
    # The default topology is unchanged and repeated per service.
    assert compose.count("read_only: true") == 2
    assert compose.count("127.0.0.1:${APP_PORT:-8080}:8000") == 2
    assert "mem_limit: 512m" in compose  # the default service keeps its small limit


def test_env_example_documents_stt_without_secrets() -> None:
    env_example = _read(".env.example")
    for var in (
        "STT_PROVIDER",
        "GROQ_API_KEY",
        "OPENAI_API_KEY",
        "OPENAI_STT_MODEL",
        "STT_LANGUAGE",
        "LOCAL_WHISPER_MODEL",
        "LOCAL_WHISPER_THREADS",
    ):
        assert f"{var}=" in env_example, var
    # Keys are documented empty (a newline follows), never pre-filled.
    for line in env_example.splitlines():
        assert not (line.startswith("GROQ_API_KEY=") and line[len("GROQ_API_KEY=") :].strip())
        assert not (line.startswith("OPENAI_API_KEY=") and line[len("OPENAI_API_KEY=") :].strip())


def test_readme_documents_providers() -> None:
    readme = _read("README.md")
    assert "### Transcription providers" in readme
    assert "local-stt" in readme
    assert "Zero Data Retention" in readme
    assert "whisper-large-v3-turbo" in readme


# --- Phase 4 contained AI (plan 04-01): LLM settings, keys in production, compose passthrough


def test_production_default_llm_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch)
    settings = get_settings()
    assert settings.llm_provider == "groq" and settings.llm_model == ""
    assert settings.openrouter_api_key == ""
    assert settings.ollama_base_url == "http://127.0.0.1:11434/v1"
    assert settings.llm_timeout_seconds == 20.0
    assert settings.ai_provider_zdr is True
    get_settings.cache_clear()


def test_llm_fake_provider_is_refused_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, LLM_PROVIDER="fake")
    with pytest.raises(RuntimeError, match="LLM_PROVIDER=fake is only allowed in development"):
        get_settings()
    get_settings.cache_clear()


def test_production_requires_the_llm_provider_key(monkeypatch: pytest.MonkeyPatch) -> None:
    # STT on the local provider so that only the LLM key rule can fire for groq.
    _env(monkeypatch, LLM_PROVIDER="groq", STT_PROVIDER="faster-whisper-local", GROQ_API_KEY="")
    with pytest.raises(RuntimeError, match=r"GROQ_API_KEY is required when LLM_PROVIDER=groq"):
        get_settings()
    get_settings.cache_clear()
    _env(monkeypatch, LLM_PROVIDER="groq", STT_PROVIDER="faster-whisper-local", GROQ_API_KEY="k")
    assert get_settings().llm_provider == "groq"
    get_settings.cache_clear()
    _env(monkeypatch, LLM_PROVIDER="openrouter", OPENROUTER_API_KEY="")
    with pytest.raises(
        RuntimeError, match=r"OPENROUTER_API_KEY is required when LLM_PROVIDER=openrouter"
    ):
        get_settings()
    get_settings.cache_clear()
    _env(monkeypatch, LLM_PROVIDER="openrouter", OPENROUTER_API_KEY="k")
    assert get_settings().llm_provider == "openrouter"
    get_settings.cache_clear()


def test_production_accepts_the_local_llm_without_a_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, LLM_PROVIDER="ollama-local", OLLAMA_BASE_URL="http://ollama:11434/v1")
    assert get_settings().llm_provider == "ollama-local"
    get_settings.cache_clear()


def test_development_runs_the_llm_without_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(
        monkeypatch,
        ENV="development",
        APP_ORIGIN="http://127.0.0.1:8080",
        RP_ID="127.0.0.1",
        GROQ_API_KEY="",
        LLM_PROVIDER="fake",
    )
    assert get_settings().llm_provider == "fake"
    get_settings.cache_clear()
    _env(
        monkeypatch,
        ENV="development",
        APP_ORIGIN="http://127.0.0.1:8080",
        RP_ID="127.0.0.1",
        GROQ_API_KEY="",
        LLM_PROVIDER="openrouter",
    )
    assert get_settings().llm_provider == "openrouter"
    get_settings.cache_clear()


def test_compose_passes_the_llm_variables_through_to_the_app_service() -> None:
    compose = _read("docker-compose.yml")
    app_block = compose.split("app-local-stt:", 1)[0]  # the default `app` service only
    for line in (
        "LLM_PROVIDER: ${LLM_PROVIDER:-groq}",
        "LLM_MODEL: ${LLM_MODEL:-}",
        "OPENROUTER_API_KEY: ${OPENROUTER_API_KEY:-}",
        "OLLAMA_BASE_URL: ${OLLAMA_BASE_URL:-http://127.0.0.1:11434/v1}",
        "LLM_TIMEOUT_SECONDS: ${LLM_TIMEOUT_SECONDS:-20}",
        "AI_PROVIDER_ZDR: ${AI_PROVIDER_ZDR:-true}",
    ):
        assert line in app_block, line
    # Secrets are never pre-filled: the passthrough defaults to empty.
    assert "OPENROUTER_API_KEY: ${OPENROUTER_API_KEY:-}" in app_block
