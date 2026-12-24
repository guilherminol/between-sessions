"""Groq adapter (default, D-01) over the ``openai`` SDK pointed at Groq's OpenAI-compatible API.

Zero Data Retention is an account-level Data Controls setting on Groq (no request flag): the
deploy checklist confirms the owner's toggle covers chat completions (04-RESEARCH R-3).
"""

from __future__ import annotations

from app.llm.base import DEFAULT_MODELS, _OpenAICompat


class GroqProvider(_OpenAICompat):
    name = "groq"
    BASE_URL = "https://api.groq.com/openai/v1"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODELS["groq"],
        timeout: float = 20.0,
    ) -> None:
        super().__init__(api_key=api_key, base_url=self.BASE_URL, model=model, timeout=timeout)
