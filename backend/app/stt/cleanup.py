"""Light cleanup of a raw transcript (D-01): whitespace and line breaks only, never an LLM.

``raw_transcript`` is stored verbatim; ``light_clean`` only produces the editable
preview the patient sees first (CAP-06). Nothing else changes — no punctuation,
no casing, no words.
"""

from __future__ import annotations

import re

_SPACES = re.compile(r"[ \t]{2,}")
_BLANK_LINES = re.compile(r"\n{3,}")


def light_clean(raw: str) -> str:
    """Normalize line endings, trim line ends, collapse space runs and blank-line runs."""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    lines = [_SPACES.sub(" ", line).strip() for line in text.split("\n")]
    text = "\n".join(lines)
    text = _BLANK_LINES.sub("\n\n", text)
    return text.strip()
