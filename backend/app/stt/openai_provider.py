"""OpenAI adapter (``whisper-1`` by default, overridable) over the official ``openai`` SDK.

The 3.x SDK rides on ``httpx2`` (pydantic's fork), so its timeout type is
``httpx2.Timeout`` — never ``httpx.Timeout`` (RESEARCH Pitfall 8). The client is built
lazily: the OpenAI SDK refuses an empty key at construction, and the config endpoint
(badge) must still work in development without one.
"""

from __future__ import annotations

from typing import Any

import httpx2

from app.stt.base import (
    ProviderError,
    ProviderTimeout,
    TranscriptionResult,
    map_provider_status,
)

TIMEOUT_SECONDS = 60.0
CONNECT_SECONDS = 10.0
MAX_RETRIES = 2


class OpenAIProvider:
    name = "openai"

    def __init__(self, api_key: str, model: str, timeout: float = TIMEOUT_SECONDS) -> None:
        self.model = model
        self._api_key = api_key
        self._timeout = timeout
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            if not self._api_key:
                raise ProviderError("openai api key not configured")
            import openai

            self._client = openai.OpenAI(
                api_key=self._api_key,
                timeout=httpx2.Timeout(self._timeout, connect=CONNECT_SECONDS),
                max_retries=MAX_RETRIES,
            )
        return self._client

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        import openai

        client = self._get_client()
        try:
            res = client.audio.transcriptions.create(
                model=self.model,
                file=(filename, audio, mime),
                language=language,
            )
        except openai.APIStatusError as exc:
            raise map_provider_status(exc.status_code) from exc
        except httpx2.TimeoutException as exc:
            raise ProviderTimeout("openai timeout") from exc
        except httpx2.HTTPError as exc:
            raise ProviderError("openai transport error") from exc
        text: str = res.text or ""
        return TranscriptionResult(text=text, model=self.model, duration_ms=None)
