"""Deterministic output validation (D-07, layer 2) and the crisis short-circuit.

``validate_output(task, payload, …)`` is a pure function: schema → crisis → lexicons → caps →
semantic rules. A violation raises ``OutputInvalid`` (the service retries once with the stricter
instruction); a self-harm signal in the output raises ``CrisisSignal`` (the route answers
``{"crisis": true}`` and shows nothing else); two violations raise ``AIOutputRefused`` in the
service (422 ``ai_output_refused``). No exception ever carries the output text.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Sequence
from typing import Any, Final, cast

from pydantic import ValidationError

from app.ai import lexicons
from app.ai.schemas import (
    MAX_QUESTION_CHARS,
    MAX_QUESTIONS,
    MAX_REASON_CHARS,
    MAX_SUGGESTED_TAGS,
    MAX_SUGGESTIONS,
    MAX_SYNTH_CHARS,
    MAX_TAG_CHARS,
    MAX_THEME_TITLE_CHARS,
    OUTPUT_MODELS,
    ConnectionsOutput,
    OpeningOutput,
    OrganizeOutput,
    OutputModel,
    PatternsOutput,
    QuestionsOutput,
    RewriteOutput,
    TagsOutput,
    ThemesOutput,
)
from app.tags.service import display_tag_name, normalize_tag

#: The answer to every feature on a crisis signal: HTTP 200 and nothing else (D-07).
CRISIS_ANSWER: Final[dict[str, Any]] = {"crisis": True}

#: Organize keeps at least this share of the input's content words (len >= 4) and grows at most
#: ``1.2 × input + 200`` characters: the model may only reformat.
MIN_CONTENT_RATIO: Final[float] = 0.6
ORGANIZE_GROWTH: Final[float] = 1.2
ORGANIZE_SLACK_CHARS: Final[int] = 200
MIN_CONTENT_WORD_LEN: Final[int] = 4
#: Rewrite (✦ Reescrever) may swap words and restructure sentences, so it has no content-ratio
#: rule; it grows at most ``1.5 × input + 400`` characters and never past ``MAX_REWRITE_CHARS``.
REWRITE_GROWTH: Final[float] = 1.5
REWRITE_SLACK_CHARS: Final[int] = 400
MAX_REWRITE_CHARS: Final[int] = 8000
#: ✦ Sintetizar abertura (Phase 5 D-02): the opening is 2–3 lines, never past this many chars.
MAX_OPENING_CHARS: Final[int] = 400

_WORD = re.compile(r"\w+")


class OutputInvalid(Exception):
    """One validator failure; ``reason`` is a short code (never text from the output)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class CrisisSignal(Exception):
    """A self-harm signal in the provider output: show the CVV block instead."""


class AIOutputRefused(Exception):
    """The output broke the rules twice (after the one stricter retry)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


# --- crisis detection (checked on the input before any call and on every output) ----------


def detect_crisis(text: str) -> bool:
    return lexicons.find_hit(text, ("crisis",)) is not None


def lexicon_hit(text: str, families: Sequence[str] = lexicons.AUTHORED_FAMILIES) -> str | None:
    """The first lexicon family matching ``text`` (prescriptive, diagnostic, coaching, chatty)."""
    return lexicons.find_hit(text, families)


def content_words(text: str) -> set[str]:
    """Normalized words of ``MIN_CONTENT_WORD_LEN``+ characters (punctuation ignored)."""
    return {
        word
        for word in _WORD.findall(lexicons.normalize_text(text))
        if len(word) >= MIN_CONTENT_WORD_LEN
    }


# --- per-field checks ------------------------------------------------------------------------


def _check_text(
    text: str,
    *,
    label: str,
    max_chars: int,
    families: Sequence[str],
    length_reason: str | None = None,
) -> str:
    """Strip, then blank → length → crisis → lexicon. Returns the stripped text.

    ``families`` is the behavioural set for fields that restate the patient's words and the
    authored set (plus ``chatty``) for the fields the model writes itself.
    """
    stripped = text.strip()
    if not stripped:
        raise OutputInvalid("blank")
    if len(stripped) > max_chars:
        raise OutputInvalid(length_reason or f"{label}_length")
    if detect_crisis(stripped):
        raise CrisisSignal
    family = lexicon_hit(stripped, families)
    if family is not None:
        raise OutputInvalid(family)
    return stripped


# --- the per-task validators (run after the schema parse) --------------------------------------


def _validate_organize(model: OutputModel, *, input_text: str, **_: Any) -> dict[str, Any]:
    body = _check_text(
        cast("OrganizeOutput", model).body,
        label="body",
        max_chars=int(ORGANIZE_GROWTH * len(input_text)) + ORGANIZE_SLACK_CHARS,
        families=lexicons.BEHAVIOURAL_FAMILIES,
        length_reason="too_long",
    )
    input_words = content_words(input_text)
    if input_words:
        kept = len(input_words & content_words(body)) / len(input_words)
        if kept < MIN_CONTENT_RATIO:
            raise OutputInvalid("content_lost")
    return {"body": body}


def _validate_rewrite(model: OutputModel, *, input_text: str, **_: Any) -> dict[str, Any]:
    """Blank → growth cap → crisis → behavioural lexicons; no content-ratio rule (the wording
    is the model's, the idea must stay the person's — which only the prompt can ask for)."""
    body = _check_text(
        cast("RewriteOutput", model).body,
        label="body",
        max_chars=min(
            int(REWRITE_GROWTH * len(input_text)) + REWRITE_SLACK_CHARS, MAX_REWRITE_CHARS
        ),
        families=lexicons.BEHAVIOURAL_FAMILIES,
        length_reason="too_long",
    )
    return {"body": body}


def _validate_opening(model: OutputModel, **_: Any) -> dict[str, Any]:
    """✦ Sintetizar abertura: blank → ≤ ``MAX_OPENING_CHARS`` → crisis → authored lexicons
    (behavioural + chatty). No content-ratio rule: like ``rewrite``, the wording is the model's."""
    opening = _check_text(
        cast("OpeningOutput", model).opening,
        label="opening",
        max_chars=MAX_OPENING_CHARS,
        families=lexicons.AUTHORED_FAMILIES,
        length_reason="too_long",
    )
    return {"opening": opening}


def _validate_tags(
    model: OutputModel, *, existing_tags: Collection[str] = (), **_: Any
) -> dict[str, Any]:
    """Capitalized through ``display_tag_name``, de-duplicated through ``normalize_tag``, minus
    the note's own tags, at most ``MAX_SUGGESTED_TAGS`` (carried D-17, pitfall 7)."""
    existing = {normalize_tag(name) for name in existing_tags}
    seen: set[str] = set()
    kept: list[str] = []
    for raw in cast("TagsOutput", model).tags:
        name = _check_text(
            raw,
            label="tag",
            max_chars=MAX_TAG_CHARS,
            families=lexicons.BEHAVIOURAL_FAMILIES,
            length_reason="tag_too_long",
        )
        key = normalize_tag(display_tag_name(name))
        if key in existing or key in seen:
            continue
        seen.add(key)
        kept.append(display_tag_name(name))
    return {"tags": kept[:MAX_SUGGESTED_TAGS]}


def _validate_connections(
    model: OutputModel, *, candidate_ids: Collection[int] = (), **_: Any
) -> dict[str, Any]:
    """Only the ids the local pre-filter sent (D-02), no duplicates, one short reason each."""
    suggestions = cast("ConnectionsOutput", model).suggestions
    if not 1 <= len(suggestions) <= MAX_SUGGESTIONS:
        raise OutputInvalid("count")
    allowed = {int(i) for i in candidate_ids}
    seen: set[int] = set()
    out: list[dict[str, Any]] = []
    for item in suggestions:
        if item.note_id not in allowed:
            raise OutputInvalid("unknown_note_id")
        if item.note_id in seen:
            raise OutputInvalid("duplicate")
        seen.add(item.note_id)
        reason = _check_text(
            item.reason,
            label="reason",
            max_chars=MAX_REASON_CHARS,
            families=lexicons.AUTHORED_FAMILIES,
        )
        out.append({"note_id": item.note_id, "reason": reason})
    return {"suggestions": out}


def _validate_patterns(
    model: OutputModel, *, note_ids: Collection[int] = (), **_: Any
) -> dict[str, Any]:
    parsed = cast("PatternsOutput", model)
    synth = _check_text(
        parsed.synth, label="synth", max_chars=MAX_SYNTH_CHARS, families=lexicons.AUTHORED_FAMILIES
    )
    allowed = {int(i) for i in note_ids}
    ordered: list[int] = []
    for note_id in parsed.note_ids:
        if note_id not in allowed:
            raise OutputInvalid("unknown_note_id")
        if note_id not in ordered:
            ordered.append(note_id)
    return {"synth": synth, "note_ids": ordered}


def _validate_questions(model: OutputModel, **_: Any) -> dict[str, Any]:
    """1–2 open questions: words then ``?``, one interrogative sentence, nothing before it."""
    questions = cast("QuestionsOutput", model).questions
    if not 1 <= len(questions) <= MAX_QUESTIONS:
        raise OutputInvalid("count")
    out: list[str] = []
    for raw in questions:
        question = _check_text(
            raw, label="question", max_chars=MAX_QUESTION_CHARS, families=lexicons.AUTHORED_FAMILIES
        )
        if not question.rstrip("?").strip():
            raise OutputInvalid("blank")  # a question needs words, not only the mark
        if not question.endswith("?"):
            raise OutputInvalid("question_mark")
        if "!" in question or "." in question or "…" in question:
            raise OutputInvalid("not_a_question")
        out.append(question)
    return {"questions": out}


def _validate_themes(
    model: OutputModel, *, agenda_ids: Collection[int] = (), **_: Any
) -> dict[str, Any]:
    """Every agenda item in exactly one group (pitfall 8); short, plain titles."""
    allowed = {int(i) for i in agenda_ids}
    placed: list[int] = []
    out: list[dict[str, Any]] = []
    for group in cast("ThemesOutput", model).groups:
        title = _check_text(
            group.title,
            label="title",
            max_chars=MAX_THEME_TITLE_CHARS,
            families=lexicons.AUTHORED_FAMILIES,
        )
        if not group.note_ids:
            raise OutputInvalid("empty_group")
        ids = [int(i) for i in group.note_ids]
        if any(note_id not in allowed for note_id in ids):
            raise OutputInvalid("unknown_note_id")
        placed.extend(ids)
        out.append({"title": title, "note_ids": ids})
    if sorted(placed) != sorted(allowed):
        raise OutputInvalid("partition")
    return {"groups": out}


_VALIDATORS: dict[str, Any] = {
    "organize": _validate_organize,
    "rewrite": _validate_rewrite,
    "tags": _validate_tags,
    "connections": _validate_connections,
    "patterns": _validate_patterns,
    "questions": _validate_questions,
    "themes": _validate_themes,
    "opening": _validate_opening,
}


def validate_output(task: str, payload: dict[str, Any], **context: Any) -> dict[str, Any]:
    """Validate and normalize one provider output; returns the answer the route will return.

    ``context`` carries what the task was given (``input_text`` for organize, ``candidate_ids``,
    ``note_ids``, ``agenda_ids``, ``existing_tags``) so ids can only point at sent rows.
    """
    if payload.get("crisis") is True:
        raise CrisisSignal
    try:
        model = OUTPUT_MODELS[task].model_validate(payload)
    except ValidationError as exc:
        raise OutputInvalid("schema") from exc
    validator: Any = _VALIDATORS[task]
    answer: dict[str, Any] = validator(model, **context)
    return answer
