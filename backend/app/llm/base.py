"""``LLMProvider`` protocol, error types, the shared OpenAI-compatible adapter, the factory (D-01).

Mirrors ``app/stt/base.py`` (D-16): adapters translate a provider failure into exactly one of
``LLMError`` / ``LLMRejected`` / ``LLMTimeout`` and the AI service maps them to generic HTTP
codes. No adapter ever includes a provider response body, a prompt or a completion in an
exception message or log (D-15). The installed ``openai`` SDK speaks to Groq, OpenRouter and
Ollama through ``base_url`` (04-RESEARCH § 2), so no new package is needed.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any, Literal, Protocol, runtime_checkable

import httpx2

from app.config import Settings

LLMProviderName = Literal["groq", "openrouter", "ollama-local", "fake"]

#: Model used when ``LLM_MODEL`` is empty (04-RESEARCH R-1, R-2, R-11).
DEFAULT_MODELS: dict[str, str] = {
    "groq": "openai/gpt-oss-120b",
    "openrouter": "openai/gpt-oss-120b",
    "ollama-local": "qwen3:4b",
    "fake": "fake-pt-BR",
}

#: Statuses that mean "the provider did not answer in time" (like STT's 408/504).
TIMEOUT_STATUS_CODES: frozenset[int] = frozenset({408, 504})


class LLMError(Exception):
    """A provider call failed (5xx, network, bad key, bad output)."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class LLMRejected(LLMError):
    """The provider refused the request (HTTP 4xx other than timeouts)."""


class LLMTimeout(LLMError):
    """The provider did not answer in time (408/504 or a transport timeout)."""


def map_llm_status(status_code: int | None) -> LLMError:
    """Turn a provider HTTP status into the one exception the service understands.

    Only the status code travels: the provider body is never copied into the message.
    """
    if status_code in TIMEOUT_STATUS_CODES:
        return LLMTimeout("llm provider timed out", status_code=status_code)
    if status_code is not None and 400 <= status_code < 500:
        return LLMRejected("llm provider rejected the request", status_code=status_code)
    return LLMError("llm provider error", status_code=status_code)


@runtime_checkable
class LLMProvider(Protocol):
    """One method, four implementations (groq, openrouter, ollama-local, fake).

    ``complete_json`` sends ``system`` (+ the optional stricter ``developer`` instruction) and
    ``user`` with a strict ``json_schema`` ``response_format`` and returns the parsed JSON object.
    The Pydantic output models and the deterministic validator live in ``app.ai.guardrails``:
    they decide whether the payload is acceptable, so the adapter only guarantees "a JSON object".
    """

    name: str
    model: str
    local: bool

    def complete_json(
        self,
        system: str,
        user: str,
        schema: Mapping[str, Any],
        *,
        max_output_tokens: int,
        reasoning_effort: str = "low",
        developer: str | None = None,
    ) -> dict[str, Any]: ...


CONNECT_SECONDS = 5.0
MAX_RETRIES = 1


class _OpenAICompat:
    """The shared OpenAI-compatible chat adapter (Groq, OpenRouter, Ollama ``/v1``).

    The client is built lazily so ``GET /api/ai/status`` works in development without a key; an
    empty key then fails with a clear ``LLMError``. The 3.x SDK rides on ``httpx2``, so its
    timeout type is ``httpx2.Timeout``. The stricter ``developer`` instruction is carried inside
    the system turn: Ollama passes unknown roles through to the model template, so the adapters
    never send a ``developer`` role.
    """

    name = ""
    local = False

    def __init__(
        self,
        *,
        api_key: str,
        base_url: str,
        model: str,
        timeout: float,
        extra_body: dict[str, Any] | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.model = model
        self._api_key = api_key
        self._base_url = base_url
        self._timeout = timeout
        self._extra_body = extra_body
        self._extra_headers = extra_headers
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            if not self._api_key:
                raise LLMError(f"{self.name} api key not configured")
            import openai

            self._client = openai.OpenAI(
                api_key=self._api_key,
                base_url=self._base_url,
                timeout=httpx2.Timeout(self._timeout, connect=CONNECT_SECONDS),
                max_retries=MAX_RETRIES,
            )
        return self._client

    def complete_json(
        self,
        system: str,
        user: str,
        schema: Mapping[str, Any],
        *,
        max_output_tokens: int,
        reasoning_effort: str = "low",
        developer: str | None = None,
    ) -> dict[str, Any]:
        import openai

        client = self._get_client()
        system_turn = f"{system}\n\n{developer}" if developer else system
        request: dict[str, Any] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_turn},
                {"role": "user", "content": user},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": str(schema.get("title") or "output"),
                    "strict": True,
                    "schema": dict(schema),
                },
            },
            "reasoning_effort": reasoning_effort,
            "max_completion_tokens": max_output_tokens,
        }
        if self._extra_body:
            request["extra_body"] = dict(self._extra_body)
        if self._extra_headers:
            request["extra_headers"] = dict(self._extra_headers)
        try:
            res = client.chat.completions.create(**request)
        except openai.APIStatusError as exc:
            raise map_llm_status(exc.status_code) from exc
        except (openai.APITimeoutError, httpx2.TimeoutException) as exc:
            raise LLMTimeout(f"{self.name} timeout") from exc
        except (openai.APIError, httpx2.HTTPError) as exc:
            raise LLMError(f"{self.name} transport error") from exc
        content: str = res.choices[0].message.content or ""
        if not content.strip():
            raise LLMError(f"{self.name} returned no content")
        try:
            payload: Any = json.loads(content)
        except ValueError as exc:
            raise LLMError(f"{self.name} returned invalid json") from exc
        if not isinstance(payload, dict):
            raise LLMError(f"{self.name} returned a non-object")
        return payload


def get_llm_provider(settings: Settings) -> LLMProvider:
    """Build the adapter named by ``settings.llm_provider`` (no code change per provider)."""
    match settings.llm_provider:
        case "groq":
            from app.llm.groq_provider import GroqProvider

            return GroqProvider(
                settings.groq_api_key, _model(settings, "groq"), settings.llm_timeout_seconds
            )
        case "openrouter":
            from app.llm.openrouter_provider import OpenRouterProvider

            return OpenRouterProvider(
                settings.openrouter_api_key,
                _model(settings, "openrouter"),
                settings.llm_timeout_seconds,
                referer=settings.app_origin,
                title=settings.app_name,
                zdr=settings.ai_provider_zdr,
            )
        case "ollama-local":
            from app.llm.ollama_provider import OllamaProvider

            return OllamaProvider(
                settings.ollama_base_url,
                _model(settings, "ollama-local"),
                settings.llm_timeout_seconds,
            )
        case "fake":
            from app.llm.fake_provider import FakeProvider

            return FakeProvider()
        case _:
            raise ValueError(f"unknown LLM_PROVIDER: {settings.llm_provider!r}")


def _model(settings: Settings, provider: str) -> str:
    """``LLM_MODEL`` when set, else the provider's documented default."""
    return settings.llm_model or DEFAULT_MODELS[provider]
