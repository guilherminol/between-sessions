"""Pydantic schemas of ``/api/ai/*``: transparency status, consent, requests and answers, plus
the output models the provider must fill and the strict JSON schema derived from them.

Every provider output carries ``crisis``: the system prompt lets the model flag a self-harm
signal it may have seen; the service then answers ``{"crisis": true}`` and nothing else. Answer
limits are explicit here and enforced again by ``guardrails.validate_output``.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

# --- status + consent (D-06, PRV-04) -------------------------------------------------------


class ConsentState(BaseModel):
    given: bool
    at: datetime | None = None  # instant (UTC) of the current consent, null when revoked


class SttState(BaseModel):
    provider: str
    #: The configured STT model, reported by the server so the transparency drawer never shows a
    #: client-side guess (Phase 5 D-07, PRV-04).
    model: str
    local: bool


class AiStatus(BaseModel):
    """``GET /api/ai/status``: which AI is active, external or local, consent, and the STT badge."""

    provider: str
    model: str
    local: bool
    zdr: bool
    consent: ConsentState
    stt: SttState
    #: Development + fake only: the fake provider's call counter (plan 04-05 e2e).
    calls: int | None = None


# --- crisis answer (D-07): HTTP 200, no other key -----------------------------------------


class CrisisResponse(BaseModel):
    crisis: Literal[True]


# --- limits (one block; the validator and the pre-filters read the same numbers) -----------

MAX_ORGANIZE_CHARS = 6000  # over → 422 ai_input_too_large
MAX_REASON_CHARS = 140
MAX_QUESTION_CHARS = 140
MAX_THEME_TITLE_CHARS = 40
MAX_SYNTH_CHARS = 360
MAX_SUGGESTED_TAGS = 5
MAX_SUGGESTIONS = 3
MAX_QUESTIONS = 2
MAX_TAG_CHARS = 40  # same as the notes API (app.schemas.MAX_TAG_CHARS)

# --- requests -------------------------------------------------------------------------------


class OrganizeRequest(BaseModel):
    """``POST /api/ai/notes/{id}/organize``: the text to reformat (the cap is checked by the
    service so that an oversized text answers 422 ``ai_input_too_large``, not a validation list)."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        """Whitespace-only text is refused here, before any provider call (422)."""
        if not value.strip():
            raise ValueError("text must not be blank")
        return value


class RewriteRequest(OrganizeRequest):
    """``POST /api/ai/notes/{id}/rewrite`` (✦ Reescrever): the same single text, same rules."""


class OpeningRequest(BaseModel):
    """``POST /api/ai/share/opening`` (✦ Sintetizar abertura, Phase 5 D-02): the selected notes,
    read server-side — never their text. The 40-note and 12 000-char caps are checked by the
    service so they answer 422 ``too_many_notes`` / ``ai_input_too_large``, not a validation list.
    """

    model_config = ConfigDict(extra="forbid")

    note_ids: list[int] = Field(min_length=1)
    include_commitments: bool = False


# --- provider output models (what the model must fill) --------------------------------------


class _Strict(BaseModel):
    """No extra keys, every field required, no type coercion (JSON types only)."""

    model_config = ConfigDict(extra="forbid", strict=True)


class OutputModel(_Strict):
    """A provider output; ``crisis`` lets the model flag a self-harm signal (``crisis: true`` →
    the route answers ``{"crisis": true}``)."""

    crisis: bool


class OrganizeOutput(OutputModel):
    body: str


class RewriteOutput(OutputModel):
    """Same shape as organize: the reformulated text (validated by its own rules)."""

    body: str


class OpeningOutput(OutputModel):
    """✦ Sintetizar abertura: 2–3 first-person lines over the selected notes (≤ 400 chars)."""

    opening: str


class TagsOutput(OutputModel):
    tags: list[str]


class ConnectionSuggestion(_Strict):
    note_id: int
    reason: str


class ConnectionsOutput(OutputModel):
    suggestions: list[ConnectionSuggestion]


class PatternsOutput(OutputModel):
    synth: str
    note_ids: list[int]


class QuestionsOutput(OutputModel):
    questions: list[str]


class ThemeGroupOutput(_Strict):
    title: str
    note_ids: list[int]


class ThemesOutput(OutputModel):
    groups: list[ThemeGroupOutput]


OUTPUT_MODELS: dict[str, type[OutputModel]] = {
    "organize": OrganizeOutput,
    "rewrite": RewriteOutput,
    "tags": TagsOutput,
    "connections": ConnectionsOutput,
    "patterns": PatternsOutput,
    "questions": QuestionsOutput,
    "themes": ThemesOutput,
    "opening": OpeningOutput,
}

#: JSON Schema keywords the providers' constrained decoding does not support (the validator
#: enforces every length itself), plus metadata that carries no constraint (the root ``title``
#: is set to the task name afterwards).
_UNSUPPORTED_KEYWORDS: frozenset[str] = frozenset(
    {"minLength", "maxLength", "minItems", "maxItems", "default", "description", "title"}
)


def _inline_refs(node: Any, defs: dict[str, Any]) -> Any:
    """Replace ``{"$ref": "#/$defs/X"}`` by the definition itself (no ``$defs`` for Ollama)."""
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            return _inline_refs(defs[ref[len("#/$defs/") :]], defs)
        return {k: _inline_refs(v, defs) for k, v in node.items() if k != "$defs"}
    if isinstance(node, list):
        return [_inline_refs(v, defs) for v in node]
    return node


def _prune(node: Any) -> Any:
    if isinstance(node, dict):
        return {k: _prune(v) for k, v in node.items() if k not in _UNSUPPORTED_KEYWORDS}
    if isinstance(node, list):
        return [_prune(v) for v in node]
    return node


def _require_every_field(node: Any) -> None:
    """Strict mode: every property required (pitfall 1), every object closed."""
    if isinstance(node, dict):
        if node.get("type") == "object":
            node["required"] = list(node["properties"])
            node["additionalProperties"] = False
        for value in node.values():
            _require_every_field(value)
    elif isinstance(node, list):
        for value in node:
            _require_every_field(value)


def output_schema(
    task: str,
    *,
    candidate_ids: Sequence[int] | None = None,
    note_ids: Sequence[int] | None = None,
) -> dict[str, Any]:
    """The strict JSON schema sent to the provider for ``task`` (``title`` names the task).

    ``candidate_ids`` restricts ``suggestions[].note_id`` and ``note_ids`` restricts
    ``patterns.note_ids[]`` to the ids actually sent (D-02): a hallucinated id cannot even be
    produced; the validator refuses it anyway.
    """
    raw: dict[str, Any] = dict(OUTPUT_MODELS[task].model_json_schema())
    inlined: dict[str, Any] = _inline_refs(raw, dict(raw.get("$defs", {})))
    schema: dict[str, Any] = _prune(inlined)
    schema["title"] = task
    properties = schema["properties"]
    if candidate_ids is not None and "suggestions" in properties:
        item = properties["suggestions"]["items"]
        item["properties"]["note_id"]["enum"] = [int(i) for i in candidate_ids]
    if note_ids is not None and "note_ids" in properties:
        properties["note_ids"]["items"]["enum"] = [int(i) for i in note_ids]
    _require_every_field(schema)
    return schema


# --- answers (what the routes return) -------------------------------------------------------


class OrganizeResponse(BaseModel):
    """Preview only: nothing is written until the client PATCHes the note with ``body``."""

    body: str


class RewriteResponse(BaseModel):
    """Preview only, like organize; Aceitar PATCHes ``body`` with ``preserve_original``."""

    body: str


class OpeningResponse(BaseModel):
    """Preview text only (D-02): nothing is stored by the route — the share keeps whatever
    opening the user keeps in the ``intro`` field when it creates a link."""

    opening: str


class TagsResponse(BaseModel):
    tags: list[str]


class ConnectionSuggestionRead(BaseModel):
    note_id: int
    reason: str


class ConnectionsResponse(BaseModel):
    suggestions: list[ConnectionSuggestionRead]


LocalKind = Literal["tag", "linked"]


class NoteRef(BaseModel):
    """A note the client can link to: its id and title (never its body)."""

    id: int
    title: str


class LocalRecurrence(BaseModel):
    """A deterministic recurrence from SQL: a tag shared by ``count`` notes over ``weeks``
    distinct weeks (``kind="tag"``), or the note's connections (``kind="linked"``, ``tag=""``).
    ``notes`` mirrors ``note_ids`` with the titles the radar links to."""

    kind: LocalKind
    tag: str
    count: int
    weeks: int
    note_ids: list[int]
    notes: list[NoteRef]


class PatternsResponse(BaseModel):
    """``POST …/patterns``: the local radar plus the on-demand synthesis; ``related`` carries the
    titles of the synthesized ``note_ids`` for the "Notas relacionadas" links."""

    local: list[LocalRecurrence]
    synth: str
    note_ids: list[int]
    related: list[NoteRef]


class LocalPatternsResponse(BaseModel):
    """``GET …/patterns``: the local radar only, no provider call, no consent needed."""

    local: list[LocalRecurrence]


class QuestionsResponse(BaseModel):
    questions: list[str] = Field(min_length=1, max_length=MAX_QUESTIONS)


class ThemeGroupRead(BaseModel):
    title: str
    note_ids: list[int]


class ThemesResponse(BaseModel):
    groups: list[ThemeGroupRead]
