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

    @property
    def cookie_secure(self) -> bool:
        return self.env == "production"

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


@lru_cache
def get_settings() -> Settings:
    # Required fields (DB_KEY, SETUP_SECRET) come from the environment.
    settings = Settings()  # type: ignore[call-arg]
    settings.validate_runtime()
    return settings
