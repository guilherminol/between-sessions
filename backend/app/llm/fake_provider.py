"""Test-only LLM provider (D-01): canned PT-BR outputs, a call counter and a script queue.

Selected by ``LLM_PROVIDER=fake``; ``config.validate_runtime`` refuses it in production so a
copied ``.env`` can never "answer" every AI tap from here. The state is module-level because
``get_llm_provider(settings)`` runs per request: the counter backs ``GET /api/ai/status`` →
``calls`` in development (the e2e of plan 04-05 proves "no AI without a tap") and the script
queue lets the adversarial suite make a task return a prescriptive / diagnostic / coaching /
chatty output or raise. Recorded calls live in memory for the current test only and are never
logged (D-15).
"""

from __future__ import annotations

import json
from collections import deque
from collections.abc import Callable, Mapping
from typing import Any

from app.llm.base import LLMError

#: The service appends the task data as JSON after this marker; the fake reads it back.
DATA_MARKER = "\n\nDADOS:\n"


def prompt_data(user: str) -> dict[str, Any]:
    """The JSON object the service appended to the user prompt (``{}`` when absent or invalid)."""
    _, marker, raw = user.partition(DATA_MARKER)
    if not marker:
        return {}
    try:
        data: Any = json.loads(raw)
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def canned_organize(data: dict[str, Any]) -> dict[str, Any]:
    """The patient's words with the whitespace collapsed: a pure reformat (nothing new)."""
    text = data.get("text")
    if not isinstance(text, str):
        raise LLMError("fake organize needs the text in the prompt data")
    return {"crisis": False, "body": " ".join(text.split())}


def canned_rewrite(data: dict[str, Any]) -> dict[str, Any]:
    """Clearly not the input (a new opening, no filler) yet the same idea: the e2e proves the
    sheet changed after Aceitar and the unit tests prove the validator lets a reformulation
    with other words through."""
    text = data.get("text")
    if not isinstance(text, str):
        raise LLMError("fake rewrite needs the text in the prompt data")
    kept = " ".join(w for w in text.split() if w not in {"tipo", "hmm", "então"})
    return {"crisis": False, "body": f"Em outras palavras: {kept}"}


def canned_tags(data: dict[str, Any]) -> dict[str, Any]:
    return {"crisis": False, "tags": ["Ansiedade", "Trabalho"]}


def canned_connections(data: dict[str, Any]) -> dict[str, Any]:
    candidates = data.get("candidates") or []
    suggestions = [
        {"note_id": int(c["id"]), "reason": "As duas notas falam sobre o mesmo tema."}
        for c in candidates[:2]
    ]
    return {"crisis": False, "suggestions": suggestions}


def canned_patterns(data: dict[str, Any]) -> dict[str, Any]:
    notes = data.get("notes") or []
    return {
        "crisis": False,
        "synth": "Ansiedade e trabalho aparecem juntos nas últimas semanas.",
        "note_ids": [int(n["id"]) for n in notes[:3]],
    }


def canned_questions(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "crisis": False,
        "questions": [
            "O que você percebeu nesse momento?",
            "O que ajudou você a seguir depois disso?",
        ],
    }


def canned_themes(data: dict[str, Any]) -> dict[str, Any]:
    """One group per first tag (``Sem tag`` without one): every item lands in exactly one group."""
    groups: dict[str, list[int]] = {}
    for item in data.get("items") or []:
        tags = item.get("tags") or []
        title = str(tags[0])[:40] if tags else "Sem tag"
        groups.setdefault(title, []).append(int(item["id"]))
    return {"crisis": False, "groups": [{"title": t, "note_ids": ids} for t, ids in groups.items()]}


def canned_opening(data: dict[str, Any]) -> dict[str, Any]:
    """Two first-person lines from the sent tags, so the e2e can prove "the textarea changed
    and the notes did not": ``"Essa semana pensei em {tags}."`` where ``{tags}`` joins the
    distinct tags of the first three notes with " e " (``"o que aconteceu"`` when none), then
    ``"Quero levar isso para a sessão."`` on the second line."""
    tags: list[str] = []
    for note in (data.get("notes") or [])[:3]:
        for tag in note.get("tags") or []:
            if str(tag) not in tags:
                tags.append(str(tag))
    subject = " e ".join(tags) if tags else "o que aconteceu"
    return {
        "crisis": False,
        "opening": f"Essa semana pensei em {subject}.\nQuero levar isso para a sessão.",
    }


#: Canned output per task; the key is the ``title`` of the JSON schema the service sends.
CANNED_OUTPUTS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "organize": canned_organize,
    "rewrite": canned_rewrite,
    "tags": canned_tags,
    "connections": canned_connections,
    "patterns": canned_patterns,
    "questions": canned_questions,
    "themes": canned_themes,
    "opening": canned_opening,
}


class _State:
    """Module-level: one counter, one record list and one FIFO script queue per process."""

    def __init__(self) -> None:
        self.calls = 0
        self.records: list[dict[str, Any]] = []
        self.queue: deque[dict[str, Any] | Exception] = deque()


_STATE = _State()


def reset() -> None:
    """Forget every call and every scripted behaviour (the ``ai_settings`` fixture calls this)."""
    _STATE.calls = 0
    _STATE.records.clear()
    _STATE.queue.clear()


def script(*behaviours: dict[str, Any] | Exception) -> None:
    """Queue what the next calls return (a payload) or raise (an exception), in order."""
    _STATE.queue.extend(behaviours)


def call_count() -> int:
    return _STATE.calls


def calls() -> list[dict[str, Any]]:
    return [dict(record) for record in _STATE.records]


def last_call() -> dict[str, Any] | None:
    return dict(_STATE.records[-1]) if _STATE.records else None


class FakeProvider:
    name = "fake"
    model = "fake-pt-BR"
    local = True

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
        title = schema.get("title")
        if not isinstance(title, str) or not title:
            raise LLMError("fake provider needs a schema title naming the task")
        _STATE.calls += 1
        error: Exception | None = None
        if _STATE.queue:
            item = _STATE.queue.popleft()
            if isinstance(item, Exception):
                error = item
            else:
                payload = dict(item)
            source = "scripted"
        else:
            builder = CANNED_OUTPUTS.get(title)
            if builder is None:
                raise LLMError(f"fake provider has no canned output for {title}")
            payload, source = builder(prompt_data(user)), "canned"
        _STATE.records.append(
            {
                "task": title,
                "system": system,
                "user": user,
                "developer": developer,
                "max_output_tokens": max_output_tokens,
                "reasoning_effort": reasoning_effort,
                "source": source,
            }
        )
        if error is not None:
            raise error
        return payload
