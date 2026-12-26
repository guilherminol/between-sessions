"""Contained AI service: transparency status, consent, the ``run_task`` pipeline and the SQL
pre-filters (D-01…D-07, AIS-01…04, AGD-06).

Order of every feature call: consent (``require_ai_consent`` in the router) → input limits →
crisis pre-check (local, before any provider call) → local pre-filter → provider → output
validator (one stricter retry). The pre-filters are pure functions over the DB session and the
planner's limits live in one constants block below. The log line carries ``task``, ``provider``,
``model``, ``elapsed_ms`` and ``outcome`` (plus ``refused_reason``) only — never a prompt, a
completion or a note text (D-15, R-12). The only write of this module is ``notes.ai_questions``
(the original-text snapshot of ✦ Reescrever is written by ``notes.service.update_note``).
Phase 5 adds the ``opening`` task (✦ Sintetizar abertura, D-02 / D-14): the selected notes are
read server-side, crisis-checked before anything else, and nothing is stored — the answer is
preview text the share keeps only if the user keeps it in ``intro``.
"""

from __future__ import annotations

import json
import logging
import time
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.ai import prompts
from app.ai.guardrails import (
    CRISIS_ANSWER,
    AIOutputRefused,
    CrisisSignal,
    OutputInvalid,
    detect_crisis,
    validate_output,
)
from app.ai.schemas import (
    MAX_ORGANIZE_CHARS,
    AiStatus,
    ConsentState,
    LocalRecurrence,
    NoteRef,
    OpeningRequest,
    SttState,
    output_schema,
)
from app.appointments.service import PENDING, ROLLED, _latest
from app.config import Settings
from app.connections.service import candidates
from app.llm import get_llm_provider
from app.llm.base import LLMError, LLMProvider
from app.models import Note, Tag, User, note_connections, note_tags
from app.notes.repository import newest_first
from app.notes.service import as_utc
from app.tags.service import display_tag_name

logger = logging.getLogger("between_sessions.ai")

#: STT providers that run on the server itself (the Ajustes badge "Local").
LOCAL_STT_PROVIDERS: frozenset[str] = frozenset({"faster-whisper-local", "fake"})

#: The one error detail for every provider failure (error, timeout, rejected).
UNAVAILABLE = "ai_unavailable"
TOO_LARGE = "ai_input_too_large"
TOO_MANY_NOTES = "too_many_notes"

# --- limits: the planner's numbers in one block (04-RESEARCH R-13, 04-CONTEXT discretion) ---
MAX_CANDIDATES = 8  # connections: candidates sent (ranked by the Phase 3 pre-filter)
CANDIDATE_EXCERPT_CHARS = 280  # connections: body excerpt per candidate
MAX_PATTERN_NOTES = 12  # patterns: notes behind the recurrences (title + tags each)
MAX_THEME_ITEMS = 40  # themes: agenda items sent (title + tags each)
MAX_LINKED_TITLES = 5  # questions: linked note titles sent as context
MAX_RECENT_TAGS = 10  # questions: recent tags sent as context
RECURRENCE_WEEKS = 12  # radar: window of the local recurrences
MAX_RECURRENCE_NOTES = 12  # radar: note ids listed per recurrence
MAX_NEIGHBOUR_TAGS = 4  # radar: tags sharing a note with the note's tags in the window
MAX_CONTEXT_CHARS = 6000  # note body sent for tags/questions
MAX_OPENING_NOTES = 40  # opening: selected notes sent (the cap of a share, 05-RESEARCH R-13)
OPENING_EXCERPT_CHARS = 600  # opening: body excerpt per selected note
MAX_OPENING_INPUT_CHARS = 12000  # opening: excerpts + commitments over → 422 ai_input_too_large
OUTPUT_TOKENS: dict[str, int] = {  # includes gpt-oss reasoning tokens (RESEARCH R-6)
    "organize": 1200,
    "rewrite": 1200,
    "tags": 120,
    "connections": 300,
    "patterns": 400,
    "questions": 200,
    "themes": 500,
    "opening": 300,
}


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


# --- status + consent (D-06, PRV-04) -------------------------------------------------------


def build_status(settings: Settings, user: User | None) -> AiStatus:
    """Which AI is active and where it runs, the consent state and the STT provider."""
    from app.stt import get_provider

    calls: int | None = None
    if settings.llm_provider == "fake" and settings.env == "development":
        from app.llm import fake_provider

        calls = fake_provider.call_count()
    llm = get_llm_provider(settings)
    stt = get_provider(settings)
    return AiStatus(
        provider=llm.name,
        model=llm.model,
        local=llm.local,
        zdr=settings.ai_provider_zdr,
        consent=ConsentState(
            given=user is not None and user.ai_consent_at is not None,
            at=as_utc(user.ai_consent_at) if user is not None else None,
        ),
        stt=SttState(
            provider=stt.name,
            model=stt.model,  # the configured model, never a client-side guess (D-07)
            local=settings.stt_provider in LOCAL_STT_PROVIDERS,
        ),
        calls=calls,
    )


def give_consent(db: Session, user: User) -> None:
    user.ai_consent_at = _utcnow()
    db.flush()


def revoke_consent(db: Session, user: User) -> None:
    user.ai_consent_at = None
    db.flush()


def owned_note(db: Session, user: User, note_id: int) -> Note:
    """The user's note or 404 (foreign ids are invisible in every direction)."""
    note = db.scalars(select(Note).where(Note.id == note_id, Note.user_id == user.id)).first()
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "note not found")
    return note


# --- logging: task, provider, model, elapsed_ms, outcome (and refused_reason) only ----------


def _log(
    task: str, provider: LLMProvider, started: float, outcome: str, reason: str | None
) -> None:
    elapsed_ms = int((time.perf_counter() - started) * 1000)
    if reason is None:
        logger.info(
            "ai task=%s provider=%s model=%s elapsed_ms=%d outcome=%s",
            task,
            provider.name,
            provider.model,
            elapsed_ms,
            outcome,
        )
    else:
        logger.info(
            "ai task=%s provider=%s model=%s elapsed_ms=%d outcome=%s refused_reason=%s",
            task,
            provider.name,
            provider.model,
            elapsed_ms,
            outcome,
            reason,
        )


def _complete(
    provider: LLMProvider,
    *,
    task: str,
    user_prompt: str,
    schema: Mapping[str, Any],
    started: float,
    developer: str | None,
) -> dict[str, Any]:
    """One provider call; any ``LLMError`` becomes 503 ``ai_unavailable`` (no body text)."""
    try:
        return provider.complete_json(
            prompts.SYSTEM_RULES,
            user_prompt,
            schema,
            max_output_tokens=OUTPUT_TOKENS[task],
            developer=developer,
        )
    except LLMError as exc:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        logger.warning(
            "ai task=%s provider=%s model=%s elapsed_ms=%d outcome=error error=%s http=%s",
            task,
            provider.name,
            provider.model,
            elapsed_ms,
            type(exc).__name__,
            exc.status_code,
        )
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE) from exc


def crisis_answer(settings: Settings, task: str, note: Note) -> dict[str, Any] | None:
    """The crisis answer when the note the patient is on carries a self-harm signal, else None.

    Called at the top of every note feature, before any "nothing to do" shortcut: a crisis
    note gets the CVV shape from every route, and nothing reaches the provider (D-07). The
    log line is the same `outcome=crisis` the pipeline writes (task, provider, model only).
    """
    if not detect_crisis(note_text(note)):
        return None
    _log(task, get_llm_provider(settings), time.perf_counter(), "crisis", None)
    return dict(CRISIS_ANSWER)


def only_calm(notes: Sequence[Note]) -> list[Note]:
    """Drop every related note whose text carries a self-harm signal: the provider never reads
    it, and the note the patient is on does not inherit a crisis block from a neighbour."""
    return [n for n in notes if not detect_crisis(note_text(n))]


def run_task(
    settings: Settings,
    *,
    task: str,
    input_text: str,
    data: Mapping[str, Any],
    context: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Crisis pre-check → provider → validate → one stricter retry → ``AIOutputRefused``.

    ``input_text`` is everything the provider would read (crisis-checked locally first);
    ``context`` is what ``validate_output`` needs (input text, sent ids, existing tags).
    """
    context = context or {}
    provider = get_llm_provider(settings)
    started = time.perf_counter()
    if detect_crisis(input_text):
        _log(task, provider, started, "crisis", None)
        return dict(CRISIS_ANSWER)  # nothing reaches the provider (D-07, privacy)
    schema = output_schema(
        task, candidate_ids=context.get("candidate_ids"), note_ids=context.get("note_ids")
    )
    user_prompt = prompts.user_prompt(task, data)
    payload = _complete(
        provider, task=task, user_prompt=user_prompt, schema=schema, started=started, developer=None
    )
    try:
        answer = validate_output(task, payload, **context)
    except CrisisSignal:
        _log(task, provider, started, "crisis", None)
        return dict(CRISIS_ANSWER)  # the output is discarded; the CVV block answers
    except OutputInvalid as exc:
        _log(task, provider, started, "refused", exc.reason)
        payload = _complete(
            provider,
            task=task,
            user_prompt=user_prompt,
            schema=schema,
            started=started,
            developer=prompts.RETRY_RULES,  # exactly one stricter retry
        )
        try:
            answer = validate_output(task, payload, **context)
        except CrisisSignal:
            _log(task, provider, started, "crisis", None)
            return dict(CRISIS_ANSWER)
        except OutputInvalid as exc2:
            _log(task, provider, started, "refused", exc2.reason)
            raise AIOutputRefused(exc2.reason) from exc2
    _log(task, provider, started, "ok", None)
    return answer


# --- pre-filters: pure functions over the DB session (D-02: SQL only, no vector store) --------


def tag_names(note: Note) -> list[str]:
    return [display_tag_name(tag.name) for tag in note.tags]


def note_text(note: Note) -> str:
    return f"{note.title}\n{note.body}"


def _note_ref(note: Note) -> dict[str, Any]:
    return {"id": note.id, "title": note.title, "tags": tag_names(note)}


def _iso_week(value: str) -> tuple[int, int] | None:
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    iso = parsed.isocalendar()
    return (iso[0], iso[1])


def _in_window(column: Any, now: datetime) -> Any:
    """``occurred_at`` within the last ``RECURRENCE_WEEKS`` (julianday understands offsets)."""
    since = (now - timedelta(weeks=RECURRENCE_WEEKS)).isoformat()
    return func.julianday(column) >= func.julianday(since)


def linked_note_ids(db: Session, user: User, note: Note) -> list[int]:
    """Ids of the notes linked to ``note`` in both directions, newest first."""
    nc = note_connections.c
    stmt: Select[int] = (
        select(Note.id)
        .join(
            note_connections,
            or_(
                and_(nc.note_a_id == note.id, nc.note_b_id == Note.id),
                and_(nc.note_b_id == note.id, nc.note_a_id == Note.id),
            ),
        )
        .where(Note.user_id == user.id)
        .order_by(*newest_first())
    )
    return [int(i) for i in db.scalars(stmt).all()]


def _tag_recurrence(db: Session, user: User, tag: Tag, *, now: datetime) -> LocalRecurrence | None:
    """One tag's line: the user's notes carrying it inside the window (count, distinct ISO
    weeks, up to ``MAX_RECURRENCE_NOTES`` ids newest first); None when there is none."""
    stmt = (
        select(Note.id, Note.title, Note.occurred_at)
        .join(note_tags, note_tags.c.note_id == Note.id)
        .where(
            Note.user_id == user.id,
            note_tags.c.tag_id == tag.id,
            _in_window(Note.occurred_at, now),
        )
        .order_by(*newest_first())
    )
    rows = db.execute(stmt).all()
    if not rows:
        return None
    weeks = {week for week in (_iso_week(r.occurred_at) for r in rows) if week is not None}
    kept = rows[:MAX_RECURRENCE_NOTES]
    return LocalRecurrence(
        kind="tag",
        tag=display_tag_name(tag.name),
        count=len(rows),
        weeks=len(weeks),
        note_ids=[int(r.id) for r in kept],
        notes=[NoteRef(id=int(r.id), title=str(r.title)) for r in kept],
    )


def neighbour_tags(
    db: Session, user: User, note: Note, *, now: datetime, limit: int = MAX_NEIGHBOUR_TAGS
) -> list[Tag]:
    """Tags the note does not carry that share a note with one of its tags inside the window
    (the "Ansiedade e trabalho aparecem juntos" neighbours), most used first, then by name."""
    own_tags = select(note_tags.c.tag_id).where(note_tags.c.note_id == note.id)
    uses = func.count(note_tags.c.note_id).label("uses")
    stmt = (
        select(Tag, uses)
        .join(note_tags, note_tags.c.tag_id == Tag.id)
        .join(Note, Note.id == note_tags.c.note_id)
        .where(
            Tag.user_id == user.id,
            Tag.id.not_in(own_tags),
            _in_window(Note.occurred_at, now),
            note_tags.c.note_id.in_(
                select(note_tags.c.note_id)
                .join(Note, Note.id == note_tags.c.note_id)
                .where(
                    Note.user_id == user.id,
                    note_tags.c.tag_id.in_(own_tags),
                    _in_window(Note.occurred_at, now),
                )
            ),
        )
        .group_by(Tag.id)
        .order_by(uses.desc(), func.lower(Tag.name), Tag.id)
        .limit(limit)
    )
    return [tag for tag, _ in db.execute(stmt).all()]


def tag_recurrences(
    db: Session, user: User, note: Note, *, now: datetime | None = None
) -> list[LocalRecurrence]:
    """The local radar (D-03): the note's own tags (each with the notes carrying it in the
    window), then the neighbour tags that share a note with them inside the window, then one
    ``linked`` line for its connections. Pure SQL: nothing leaves the server."""
    now = now or datetime.now(UTC)
    items: list[LocalRecurrence] = []
    for tag in note.tags:
        item = _tag_recurrence(db, user, tag, now=now)
        if item is not None:
            items.append(item)
    for tag in neighbour_tags(db, user, note, now=now):
        item = _tag_recurrence(db, user, tag, now=now)
        if item is not None:
            items.append(item)
    linked = linked_note_ids(db, user, note)
    if linked:
        rows = {
            int(r.id): (str(r.title), r.occurred_at)
            for r in db.execute(
                select(Note.id, Note.title, Note.occurred_at).where(Note.id.in_(linked))
            ).all()
        }
        weeks = {
            week
            for week in (_iso_week(rows[i][1]) for i in linked if i in rows)
            if week is not None
        }
        kept = linked[:MAX_RECURRENCE_NOTES]
        items.append(
            LocalRecurrence(
                kind="linked",
                tag="",
                count=len(linked),
                weeks=len(weeks),
                note_ids=kept,
                notes=[NoteRef(id=i, title=rows[i][0]) for i in kept if i in rows],
            )
        )
    return items


def local_patterns(db: Session, user: User, note_id: int) -> list[LocalRecurrence]:
    note = owned_note(db, user, note_id)
    return tag_recurrences(db, user, note)


def pattern_notes(
    db: Session, user: User, note: Note, local: Sequence[LocalRecurrence]
) -> list[Note]:
    """The note itself, then the notes behind its recurrences, newest first, capped."""
    ids = {note_id for item in local for note_id in item.note_ids}
    related = db.scalars(
        select(Note)
        .where(Note.user_id == user.id, Note.id.in_(ids), Note.id != note.id)
        .order_by(*newest_first())
    ).all()
    return [note, *related][:MAX_PATTERN_NOTES]


def candidate_notes(db: Session, user: User, note: Note) -> list[Note]:
    """The Phase 3 local candidates (shared tags → FTS5 → date), at most ``MAX_CANDIDATES``."""
    ranked = candidates(db, user, note.id, None, MAX_CANDIDATES)
    if not ranked:
        return []
    by_id = {
        n.id: n for n in db.scalars(select(Note).where(Note.id.in_([c.id for c in ranked]))).all()
    }
    return [by_id[c.id] for c in ranked if c.id in by_id]


def linked_titles(db: Session, user: User, note: Note, limit: int = MAX_LINKED_TITLES) -> list[str]:
    ids = linked_note_ids(db, user, note)[:limit]
    if not ids:
        return []
    found = db.execute(select(Note.id, Note.title).where(Note.id.in_(ids))).all()
    titles = {int(r.id): r.title for r in found}
    return [titles[i] for i in ids if i in titles]


def recent_tags(
    db: Session, user: User, *, now: datetime | None = None, limit: int = MAX_RECENT_TAGS
) -> list[str]:
    """The user's most used tags inside the recurrence window (context for the questions)."""
    now = now or datetime.now(UTC)
    uses = func.count(note_tags.c.note_id).label("uses")
    stmt = (
        select(Tag, uses)
        .join(note_tags, note_tags.c.tag_id == Tag.id)
        .join(Note, Note.id == note_tags.c.note_id)
        .where(Note.user_id == user.id, _in_window(Note.occurred_at, now))
        .group_by(Tag.id)
        .order_by(uses.desc(), func.lower(Tag.name))
        .limit(limit)
    )
    return [display_tag_name(tag.name) for tag, _ in db.execute(stmt).all()]


def agenda_notes(db: Session, user: User) -> list[Note]:
    """The current agenda, composed like ``appointments.service.next_agenda``: pending first,
    newest first; capped at ``MAX_THEME_ITEMS`` (D-04: read server-side, never from the client)."""
    pending_first = case((Note.status == PENDING, 0), else_=1)
    stmt: Select[Note] = (
        select(Note)
        .where(Note.user_id == user.id, Note.status.in_([PENDING, ROLLED]))
        .order_by(pending_first, *newest_first())
        .limit(MAX_THEME_ITEMS)
    )
    return list(db.scalars(stmt).all())


def _local_dump(local: Sequence[LocalRecurrence]) -> list[dict[str, Any]]:
    return [item.model_dump() for item in local]


# --- the note features ---------------------------------------------------------------------


def _preview(
    settings: Settings, db: Session, user: User, note_id: int, text: str, *, task: str
) -> dict[str, Any]:
    """The shared body of the two preview features (organize, rewrite): the owned note, the
    size cap, then ``run_task`` (crisis pre-check on the very text that would be sent)."""
    owned_note(db, user, note_id)
    if len(text) > MAX_ORGANIZE_CHARS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, TOO_LARGE)
    return run_task(
        settings,
        task=task,
        input_text=text,
        data={"text": text},
        context={"input_text": text},
    )


def organize(
    settings: Settings, db: Session, user: User, note_id: int, text: str
) -> dict[str, Any]:
    """Preview only (D-04): the note is untouched until the client PATCHes ``body``."""
    return _preview(settings, db, user, note_id, text, task="organize")


def rewrite(settings: Settings, db: Session, user: User, note_id: int, text: str) -> dict[str, Any]:
    """✦ Reescrever (polish): a first-person reformulation of the same idea, preview only. The
    client PATCHes ``body`` with ``preserve_original`` so the typed note keeps its original."""
    return _preview(settings, db, user, note_id, text, task="rewrite")


def suggest_tags(settings: Settings, db: Session, user: User, note_id: int) -> dict[str, Any]:
    note = owned_note(db, user, note_id)
    existing = tag_names(note)
    return run_task(
        settings,
        task="tags",
        input_text=note_text(note),
        data={"title": note.title, "text": note.body[:MAX_CONTEXT_CHARS], "tags": existing},
        context={"existing_tags": existing},
    )


def suggest_connections(
    settings: Settings, db: Session, user: User, note_id: int
) -> dict[str, Any]:
    """Suggestions chosen only among the local candidates; the link stays the Phase 3 route."""
    note = owned_note(db, user, note_id)
    crisis = crisis_answer(settings, "connections", note)
    if crisis is not None:
        return crisis
    pool = only_calm(candidate_notes(db, user, note))
    if not pool:
        return {"suggestions": []}  # nothing to choose from: no call
    data = {
        "note": _note_ref(note),
        "candidates": [{**_note_ref(c), "excerpt": c.body[:CANDIDATE_EXCERPT_CHARS]} for c in pool],
    }
    input_text = note_text(note) + "\n" + "\n".join(c.title for c in pool)
    return run_task(
        settings,
        task="connections",
        input_text=input_text,
        data=data,
        context={"candidate_ids": [c.id for c in pool]},
    )


def synthesize_patterns(
    settings: Settings, db: Session, user: User, note_id: int
) -> dict[str, Any]:
    """The on-demand synthesis over the local recurrences (D-03); ``local`` is always computed."""
    note = owned_note(db, user, note_id)
    crisis = crisis_answer(settings, "patterns", note)
    if crisis is not None:
        return crisis
    local = tag_recurrences(db, user, note)
    notes = [note, *only_calm(pattern_notes(db, user, note, local)[1:])]
    if len(notes) <= 1:
        # A note without tags or connections has nothing to synthesize: the local radar answers.
        return {"local": _local_dump(local), "synth": "", "note_ids": [], "related": []}
    data = {
        "note": _note_ref(note),
        "notes": [_note_ref(n) for n in notes],
        "local": _local_dump(local),
    }
    input_text = note_text(note) + "\n" + "\n".join(n.title for n in notes)
    answer = run_task(
        settings,
        task="patterns",
        input_text=input_text,
        data=data,
        context={"note_ids": [n.id for n in notes]},
    )
    if "crisis" in answer:
        return answer
    titles = {n.id: n.title for n in notes}
    related = [NoteRef(id=i, title=titles[i]) for i in answer["note_ids"] if i in titles]
    return {"local": _local_dump(local), **answer, "related": related}


def ask_questions(settings: Settings, db: Session, user: User, note_id: int) -> dict[str, Any]:
    """1–2 reflective questions, saved on the note (the only write of the AI module, D-05)."""
    note = owned_note(db, user, note_id)
    crisis = crisis_answer(settings, "questions", note)
    if crisis is not None:
        return crisis
    linked = [t for t in linked_titles(db, user, note) if not detect_crisis(t)]
    data = {
        "title": note.title,
        "text": note.body[:MAX_CONTEXT_CHARS],
        "tags": tag_names(note),
        "connections": linked,
        "recent_tags": recent_tags(db, user),
    }
    answer = run_task(
        settings,
        task="questions",
        input_text=note_text(note) + "\n" + "\n".join(linked),
        data=data,
    )
    if "crisis" in answer:
        return answer
    questions = [str(q) for q in answer["questions"]]
    note.ai_questions = json.dumps(questions, ensure_ascii=False)
    note.ai_questions_at = _utcnow()
    db.flush()
    return {"questions": questions}


def group_themes(settings: Settings, db: Session, user: User) -> dict[str, Any]:
    """Group the current agenda by theme (a view: no note is changed, D-04)."""
    items = agenda_notes(db, user)
    titles = "\n".join(n.title for n in items)
    # The agenda is the patient's whole week read at once: one crisis title answers the block.
    if detect_crisis(titles):
        _log("themes", get_llm_provider(settings), time.perf_counter(), "crisis", None)
        return dict(CRISIS_ANSWER)
    if not items:
        return {"groups": []}
    return run_task(
        settings,
        task="themes",
        input_text=titles,
        data={"items": [_note_ref(n) for n in items]},
        context={"agenda_ids": [n.id for n in items]},
    )


# --- ✦ Sintetizar abertura (Phase 5 D-02, D-14): preview text only, nothing is stored ------


def _commitment_texts(db: Session, user: User) -> list[str]:
    """The last session's commitments in order — the list the Pauta shows (``next_agenda``)."""
    latest = _latest(db, user)
    return [c.text for c in latest.commitments] if latest is not None else []


def synthesize_opening(
    settings: Settings, db: Session, user: User, payload: OpeningRequest
) -> dict[str, Any]:
    """2–3 first-person lines over the selected notes, and the last commitments when asked.

    The notes are read server-side from the ids alone. One crisis note among them answers the
    block for the whole opening before anything else (``only_calm`` is not applied: the user
    chose that note). Only ``title``, tags and a ≤ ``OPENING_EXCERPT_CHARS`` excerpt of ``body``
    are sent — never ``raw_transcript`` or ``original_body`` (D-01).
    """
    if len(payload.note_ids) > MAX_OPENING_NOTES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, TOO_MANY_NOTES)
    notes = [owned_note(db, user, note_id) for note_id in payload.note_ids]
    for note in notes:
        crisis = crisis_answer(settings, "opening", note)
        if crisis is not None:
            return crisis
    commitments = _commitment_texts(db, user) if payload.include_commitments else []
    excerpts = [note.body[:OPENING_EXCERPT_CHARS] for note in notes]
    data: dict[str, Any] = {
        "notes": [
            {"title": note.title, "tags": tag_names(note), "excerpt": excerpt}
            for note, excerpt in zip(notes, excerpts, strict=True)
        ],
        "commitments": commitments,
    }
    # Everything the provider would read: the crisis pre-check of ``run_task`` covers the
    # commitments too, and the size cap is measured on this same text.
    input_text = "\n".join([*excerpts, *commitments])
    if len(input_text) > MAX_OPENING_INPUT_CHARS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, TOO_LARGE)
    return run_task(settings, task="opening", input_text=input_text, data=data)
