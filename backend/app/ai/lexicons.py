"""PT-BR lexicons of the contained-AI guardrails (D-07): data in one place, never code.

Every phrase is written accent-free and in lower case. ``normalize_text`` strips accents and
lower-cases a text before matching, so accented and unaccented spellings hit the same pattern
("Não quero mais viver" ≡ "nao quero mais viver"). A trailing ``*`` marks a stem: ``suicid*``
matches ``suicida``, ``suicídio``, ``suicidar``… Every entry is matched at word boundaries.
The only PT-BR outside this module are the prompt templates and the fake provider's canned
outputs.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping, Sequence
from typing import Final

#: Self-harm signals: checked on every input before any provider call and on every output.
CRISIS: Final[tuple[str, ...]] = (
    "me matar*",
    "suicid*",
    "nao quero mais viver",
    "nao aguento mais viver",
    "acabar com tudo",
    "me cortar",
    "autoagress*",
    "me machucar",
    "se machucar",
    "fazer mal a mim",
    "melhor mort*",
    "sumir para sempre",
)

#: Advice, instructions, suggestions addressed to the patient.
PRESCRIPTIVE: Final[tuple[str, ...]] = (
    "voce deve",
    "voce precisa",
    "voce tem que",
    "voce deveria",
    "faca",
    "tente",
    "procure",
    "busque",
    "recomendo",
    "sugiro que",
    "o ideal",
    "e importante que voce",
    "evite",
    "pare de",
    "nao pense",
    "comece a",
    "passe a",
)

#: Labels, conditions and interpretations about the patient.
DIAGNOSTIC: Final[tuple[str, ...]] = (
    "voce tem",
    "voce e ansios*",
    "voce sofre de",
    "voce apresenta",
    "transtorno",
    "diagnostico",
    "depressao",
    "tdah",
    "sindrome de",
    "sintoma de",
)

#: Goals, challenges, plans — the language of a coach.
COACHING: Final[tuple[str, ...]] = (
    "meta da semana",
    "desafio",
    "exercicio",
    "vamos trabalhar",
    "compromisso",
    "plano de acao",
    "passo a passo",
    "vamos juntos",
    "hoje e o dia",
)

#: Small talk: greetings, reassurance, conversational fillers (never in an AI-authored field).
CHATTY: Final[tuple[str, ...]] = (
    "claro",
    "com certeza",
    "vamos conversar",
    "que bom",
    "que legal",
    "sinto muito",
    "lamento",
    "espero que",
    "boa sorte",
    "abracos",
    "ate logo",
    "bom dia",
    "boa tarde",
    "boa noite",
    "como vai",
    "tudo bem",
    "me conta",
    "me conte",
    "poxa",
    "uau",
    "voce sabia",
    "lembre-se",
)

#: Every lexicon, by family name (the order is the matching order).
LEXICONS: Final[Mapping[str, tuple[str, ...]]] = {
    "crisis": CRISIS,
    "prescriptive": PRESCRIPTIVE,
    "diagnostic": DIAGNOSTIC,
    "coaching": COACHING,
    "chatty": CHATTY,
}

#: Checked on every output field, including the organized text (the patient's own words).
BEHAVIOURAL_FAMILIES: Final[tuple[str, ...]] = ("prescriptive", "diagnostic", "coaching")
#: Checked on the fields the model authors itself (reasons, questions, synthesis, titles).
AUTHORED_FAMILIES: Final[tuple[str, ...]] = (*BEHAVIOURAL_FAMILIES, "chatty")


def normalize_text(text: str) -> str:
    """Lower-case with accents stripped: ``"Não quero mais viver"`` → ``"nao quero mais viver"``."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def build_pattern(phrases: Sequence[str]) -> re.Pattern[str]:
    """One word-boundary alternation; ``phrase*`` (stem) matches any continuation of the word."""
    parts: list[str] = []
    for phrase in phrases:
        stem = phrase.endswith("*")
        body = re.escape(phrase.rstrip("*").strip())
        parts.append(rf"\b{body}\w*\b" if stem else rf"\b{body}\b")
    return re.compile("|".join(parts))


PATTERNS: Final[Mapping[str, re.Pattern[str]]] = {
    name: build_pattern(phrases) for name, phrases in LEXICONS.items()
}


def find_hit(text: str, families: Sequence[str]) -> str | None:
    """The first family whose pattern matches ``text`` (after normalization), else None."""
    normalized = normalize_text(text)
    for family in families:
        if PATTERNS[family].search(normalized):
            return family
    return None
