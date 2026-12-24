"""Text generation behind one protocol, selected by ``LLM_PROVIDER`` (D-01, D-16).

``get_llm_provider`` is the only entry point; adapters are imported lazily.
"""

from __future__ import annotations

from app.llm.base import (
    DEFAULT_MODELS,
    LLMError,
    LLMProvider,
    LLMRejected,
    LLMTimeout,
    get_llm_provider,
    map_llm_status,
)

__all__ = [
    "DEFAULT_MODELS",
    "LLMError",
    "LLMProvider",
    "LLMRejected",
    "LLMTimeout",
    "get_llm_provider",
    "map_llm_status",
]
