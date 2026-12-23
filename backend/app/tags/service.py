"""Tag business rules: normalization, upsert-by-name keeping the stored kind, listing with usage."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Tag, User, note_tags

# Seed names shown as suggested chips in the review sheet (UI-SPEC Copywriting Contract).
# A free-typed name that matches a seed (after normalization) gets the seed's kind.
SUGGESTED_KINDS: dict[str, str] = {
    "ansiedade": "emotion",
    "culpa": "emotion",
    "tristeza": "emotion",
    "raiva": "emotion",
    "alívio": "emotion",
    "gratidão": "emotion",
    "cansaço": "emotion",
    "esperança": "emotion",
    "trabalho": "trigger",
    "família": "trigger",
    "relacionamento": "trigger",
    "sono": "trigger",
    "dinheiro": "trigger",
    "saúde": "trigger",
}


def normalize_tag(name: str) -> str:
    """Lowercase with inner whitespace runs collapsed; diacritics are kept (PT-BR)."""
    return " ".join(name.split()).lower()


def display_tag_name(name: str) -> str:
    """Stored and shown form: whitespace collapsed, first letter uppercase, diacritics kept.

    ``"término da terapia"`` -> ``"Término da terapia"``. De-duplication still goes through
    ``normalize_tag`` (the ``normalized`` column), so ``ansiedade`` and ``Ansiedade`` are one tag.
    """
    collapsed = " ".join(name.split())
    return collapsed[:1].upper() + collapsed[1:]


def resolve_tags(
    db: Session, user: User, names: list[str], kinds: dict[str, str] | None = None
) -> list[Tag]:
    """Return the user's tag rows for ``names`` (in order, de-duplicated), creating missing ones.

    An existing tag keeps its stored ``name`` and ``kind``; a new tag is stored with its display
    name (``display_tag_name``, owner's choice 2026-12-23) and takes the kind from
    ``kinds[normalized]`` or ``custom``.
    """
    kinds = kinds or {}
    resolved: list[Tag] = []
    seen: set[str] = set()
    for raw in names:
        normalized = normalize_tag(raw)
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        existing = db.scalars(
            select(Tag).where(Tag.user_id == user.id, Tag.normalized == normalized)
        ).first()
        if existing is None:
            existing = Tag(
                user_id=user.id,
                name=display_tag_name(raw),
                normalized=normalized,
                kind=kinds.get(normalized, "custom"),
            )
            db.add(existing)
            db.flush()
        resolved.append(existing)
    return resolved


def list_tags(db: Session, user: User) -> list[tuple[Tag, int]]:
    """The user's tags with usage counts, most used first, then by name."""
    count = func.count(note_tags.c.note_id).label("usage_count")
    stmt = (
        select(Tag, count)
        .outerjoin(note_tags, note_tags.c.tag_id == Tag.id)
        .where(Tag.user_id == user.id)
        .group_by(Tag.id)
        .order_by(count.desc(), func.lower(Tag.name).asc(), Tag.id.asc())
    )
    return [(tag, int(usage or 0)) for tag, usage in db.execute(stmt).all()]
