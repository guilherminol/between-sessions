"""OpenRouter adapter (D-01): the per-request ZDR routing flag plus the attribution headers.

``extra_body={"provider": {"zdr": True}}`` restricts routing to Zero Data Retention endpoints;
the workspace privacy setting must also say "ZDR only" (deploy checklist, 04-RESEARCH R-3).
"""

from __future__ import annotations

from typing import Any

from app.llm.base import DEFAULT_MODELS, _OpenAICompat


class OpenRouterProvider(_OpenAICompat):
    name = "openrouter"
    BASE_URL = "https://openrouter.ai/api/v1"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODELS["openrouter"],
        timeout: float = 20.0,
        *,
        referer: str = "http://localhost:5173",
        title: str = "Entre Sessões",
        zdr: bool = True,
    ) -> None:
        extra_body: dict[str, Any] = {"provider": {"zdr": True}} if zdr else {}
        super().__init__(
            api_key=api_key,
            base_url=self.BASE_URL,
            model=model,
            timeout=timeout,
            extra_body=extra_body or None,
            extra_headers={"HTTP-Referer": referer, "X-Title": title},
        )
