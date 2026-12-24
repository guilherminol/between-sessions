"""Ollama adapter (``ollama-local``, D-01) for self-hosted machines with more hardware.

Optional: the project's VPS (1 vCPU / 3.8 GiB, no GPU) is not a supported host (carried D-14).
Ollama's ``/v1/chat/completions`` honours ``response_format`` ``json_schema`` and accepts any
non-empty API key (04-RESEARCH R-11).
"""

from __future__ import annotations

from app.llm.base import DEFAULT_MODELS, _OpenAICompat

#: Ollama ignores the key; the SDK refuses to build a client without one.
PLACEHOLDER_KEY = "ollama"


class OllamaProvider(_OpenAICompat):
    name = "ollama-local"
    local = True

    def __init__(
        self,
        base_url: str,
        model: str = DEFAULT_MODELS["ollama-local"],
        timeout: float = 20.0,
    ) -> None:
        super().__init__(api_key=PLACEHOLDER_KEY, base_url=base_url, model=model, timeout=timeout)
