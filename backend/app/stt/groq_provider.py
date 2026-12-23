"""Groq adapter (``whisper-large-v3-turbo`` by default) over the official ``groq`` SDK (STT-01).

The client is built lazily on the first call so the config endpoint (badge) works in
development without a key; an empty key then fails with a clear ``ProviderError``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import httpx

from app.stt.base import (
    ProviderError,
    ProviderTimeout,
    TranscriptionResult,
    map_provider_status,
)

if TYPE_CHECKING:
    import groq
else:
    groq = None  # imported lazily so the module imports even if the SDK is absent

TIMEOUT_SECONDS = 60.0
CONNECT_SECONDS = 10.0
MAX_RETRIES = 2


class GroqProvider:
    name = "groq"

    def __init__(self, api_key: str, model: str, timeout: float = TIMEOUT_SECONDS) -> None:
        self.model = model
        self._api_key = api_key
        self._timeout = timeout
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            if not self._api_key:
                raise ProviderError("groq api key not configured")
            import groq as _groq

            self._client = _groq.Groq(
                api_key=self._api_key,
                timeout=httpx.Timeout(self._timeout, connect=CONNECT_SECONDS),
                max_retries=MAX_RETRIES,
            )
        return self._client

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        import groq as _groq

        client = self._get_client()
        try:
            res = client.audio.transcriptions.create(
                model=self.model,
                file=(filename, audio, mime),
                language=language,
                response_format="json",
                temperature=0.0,
            )
        except _groq.APIStatusError as exc:
            raise map_provider_status(exc.status_code) from exc
        except httpx.TimeoutException as exc:
            raise ProviderTimeout("groq timeout") from exc
        except httpx.HTTPError as exc:
            raise ProviderError("groq transport error") from exc
        text: str = res.text or ""
        return TranscriptionResult(text=text, model=self.model, duration_ms=None)
