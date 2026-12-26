"""Application settings.

Every runtime knob comes from the environment (Docker Compose ``.env``). Secrets
(``DB_KEY``, ``SETUP_SECRET``) are never written to code, logs or committed files.
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

DB_KEY_PATTERN = re.compile(r"[0-9a-f]{64}")

# Origins accepted on mutating requests while ENV=development (Vite dev server, local uvicorn).
DEVELOPMENT_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    env: Literal["development", "production"] = "development"
    app_name: str = "Entre Sessões"
    db_path: str = "/data/between-sessions.db"
    db_key: str  # 64 hex chars (openssl rand -hex 32)
    app_origin: str = "http://localhost:5173"
    rp_id: str = "localhost"
    setup_secret: str
    session_ttl_seconds: int = 30 * 24 * 3600
    static_dir: str = "/app/static"
    # Speech-to-text (Phase 2): provider selected by env, keys never in code or logs.
    stt_provider: Literal["groq", "openai", "faster-whisper-local", "fake"] = "groq"
    stt_language: str = "pt"
    groq_api_key: str = ""
    groq_stt_model: str = "whisper-large-v3-turbo"
    openai_api_key: str = ""
    openai_stt_model: str = "whisper-1"
    local_whisper_model: str = "small"
    local_whisper_threads: int = 2
    audio_dir: str = "/data/audio"
    max_audio_bytes: int = 20 * 1024 * 1024
    max_audio_seconds: int = 600
    ffmpeg_bin: str = "ffmpeg"
    ffprobe_bin: str = "ffprobe"
    # Contained AI (Phase 4): the LLM provider behind ``/api/ai/*``, keys never in code or logs.
    llm_provider: Literal["groq", "openrouter", "ollama-local", "fake"] = "groq"
    llm_model: str = ""  # empty = the provider's default (app.llm.base.DEFAULT_MODELS)
    openrouter_api_key: str = ""
    ollama_base_url: str = "http://127.0.0.1:11434/v1"
    llm_timeout_seconds: float = 20.0
    # Transparency flag shown in Ajustes; on OpenRouter it also routes to ZDR endpoints only.
    ai_provider_zdr: bool = True
    # Selective sharing (Phase 5): the origin of the link the patient copies (empty = the app
    # origin) and the per-IP limit of the public page (plan 05-04).
    public_base_url: str = ""
    share_rate_limit_per_minute: int = 30

    @property
    def cookie_secure(self) -> bool:
        return self.env == "production"

    @property
    def share_base_url(self) -> str:
        """Origin of ``/s/{token}``: ``PUBLIC_BASE_URL`` when set, else the app's own."""
        return self.public_base_url.rstrip("/") or self.app_origin

    @property
    def allowed_origins(self) -> tuple[str, ...]:
        """Origins accepted by the Origin check: the configured one plus dev origins."""
        if self.env == "development":
            return (self.app_origin, *DEVELOPMENT_ORIGINS)
        return (self.app_origin,)

    def validate_runtime(self) -> None:
        """Fail fast on unsafe or unusable configuration (called by get_settings)."""
        if not DB_KEY_PATTERN.fullmatch(self.db_key):
            raise RuntimeError("DB_KEY must be 64 lowercase hex chars (openssl rand -hex 32)")
        if not self.setup_secret:
            raise RuntimeError("SETUP_SECRET must not be empty")
        if self.env == "production" and self.app_origin != f"https://{self.rp_id}":
            raise RuntimeError("APP_ORIGIN must equal https://<RP_ID> in production")
        if not self.rp_id:
            raise RuntimeError("RP_ID must not be empty")
        # Phase 2: the fake provider exists for automated tests only (D-14).
        if self.stt_provider == "fake" and self.env == "production":
            raise RuntimeError("STT_PROVIDER=fake is only allowed in development")
        # Provider keys are required in production only; the local stack and tests run without.
        if self.env == "production" and self.stt_provider == "groq" and not self.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is required when STT_PROVIDER=groq")
        if self.env == "production" and self.stt_provider == "openai" and not self.openai_api_key:
            raise RuntimeError("OPENAI_API_KEY is required when STT_PROVIDER=openai")
        # Phase 4: the fake LLM provider exists for automated tests only (D-01).
        if self.llm_provider == "fake" and self.env == "production":
            raise RuntimeError("LLM_PROVIDER=fake is only allowed in development")
        if self.env == "production" and self.llm_provider == "groq" and not self.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is required when LLM_PROVIDER=groq")
        if (
            self.env == "production"
            and self.llm_provider == "openrouter"
            and not self.openrouter_api_key
        ):
            raise RuntimeError("OPENROUTER_API_KEY is required when LLM_PROVIDER=openrouter")
        if self.max_audio_seconds > 600 or self.max_audio_bytes > 20 * 1024 * 1024:
            raise RuntimeError("audio limits cannot exceed 10 minutes / 20 MB")


@lru_cache
def get_settings() -> Settings:
    # Required fields (DB_KEY, SETUP_SECRET) come from the environment.
    settings = Settings()  # type: ignore[call-arg]
    settings.validate_runtime()
    return settings
