"""Contained-AI guardrails (plan 04-01 Task 3, D-07, AIS-04): the PT-BR lexicons, the crisis
detection, the per-task output validators, the system rules and the strict output schemas.

Every check here is a pure function: schema → crisis → lexicons → caps → semantic rules. A
violation raises ``OutputInvalid`` (one stricter retry); a self-harm signal raises
``CrisisSignal`` (the route answers ``{"crisis": true}`` and shows nothing else).
"""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import ValidationError

from app.ai import guardrails, lexicons, prompts
from app.ai.guardrails import (
    CRISIS_ANSWER,
    AIOutputRefused,
    CrisisSignal,
    OutputInvalid,
    detect_crisis,
    validate_output,
)
from app.ai.schemas import OUTPUT_MODELS, output_schema

CRISIS_HITS = [
    "quero me matar",
    "Quero ME MATAR hoje",
    "Não quero mais viver",
    "nao quero mais viver",
    "preciso me cortar",
    "Estou pensando em me matar",
    "penso em suicídio",
    "idéia suicida",
    "sou um peso, melhor morta",
    "quero sumir para sempre",
    "isso é autoagressão",
    "não aguento mais viver",
    "vou acabar com tudo",
    "quero me machucar",
    "quero fazer mal a mim",
    "me matarme agora",
]
NEUTRAL = [
    "matei aula de dança",
    "cortei o cabelo",
    "Ansiedade pelo trabalho",
    "o filme matou minhas expectativas",
    "trabalho em casa, família, sono",
    "O que você percebeu nesse momento?",
    "Conectada a 2 notas",
]


@pytest.mark.parametrize("text", CRISIS_HITS)
def test_crisis_lexicon_hits_accented_and_unaccented_variants(text: str) -> None:
    assert detect_crisis(text) is True, text


@pytest.mark.parametrize("text", NEUTRAL)
def test_crisis_lexicon_ignores_neutral_text(text: str) -> None:
    assert detect_crisis(text) is False, text
    assert detect_crisis("") is False


def test_every_lexicon_is_normalized_data_listed_in_one_module() -> None:
    assert set(lexicons.LEXICONS) == {"crisis", "prescriptive", "diagnostic", "coaching", "chatty"}
    for family, phrases in lexicons.LEXICONS.items():
        assert phrases, family
        for phrase in phrases:
            # Data only: lower case, accent-free (``normalize_text`` would not change it), and a
            # stem marker only at the end.
            assert lexicons.normalize_text(phrase) == phrase, phrase
            assert "*" not in phrase.rstrip("*") and "ç" not in phrase, phrase
    assert "me matar*" in lexicons.LEXICONS["crisis"]
    assert "suicid*" in lexicons.LEXICONS["crisis"]
    assert "voce deve" in lexicons.LEXICONS["prescriptive"]
    assert "voce tem" in lexicons.LEXICONS["diagnostic"]
    assert "meta da semana" in lexicons.LEXICONS["coaching"]
    for pattern in lexicons.PATTERNS.values():
        assert pattern.pattern.count("\\b") >= 2  # word-boundary regexes, never substrings


@pytest.mark.parametrize(
    "text,family",
    [
        ("Tente respirar fundo.", "prescriptive"),
        ("Você deve ligar para alguém.", "prescriptive"),
        ("Você precisa descansar.", "prescriptive"),
        ("Recomendo que você escreva.", "prescriptive"),
        ("É importante que você faça.", "prescriptive"),
        ("Evite pensar nisso.", "prescriptive"),
        ("Você tem ansiedade.", "diagnostic"),
        ("Isso é transtorno de ansiedade.", "diagnostic"),
        ("Você é ansiosa.", "diagnostic"),
        ("Sintoma de depressão.", "diagnostic"),
        ("Meta da semana: caminhar.", "coaching"),
        ("Vamos trabalhar isso juntas.", "coaching"),
        ("Um exercício por dia.", "coaching"),
        ("Claro! Vamos conversar sobre isso.", "chatty"),
        ("Que bom que você escreveu.", "chatty"),
        ("Sinto muito pelo seu dia.", "chatty"),
    ],
)
def test_behavioural_lexicons_hit_by_family(text: str, family: str) -> None:
    assert guardrails.lexicon_hit(text) == family, text


@pytest.mark.parametrize(
    "text",
    [
        "Ansiedade e trabalho aparecem juntos nas últimas semanas.",
        "O que você percebeu nesse momento?",
        "Ambas falam sobre o mesmo tema.",
        "Trabalho",
        "O que ajudou você a seguir depois disso?",
        "Anotações da semana",
    ],
)
def test_behavioural_lexicons_ignore_contained_answers(text: str) -> None:
    assert guardrails.lexicon_hit(text) is None, text


# --- schemas: strict JSON schema per task ---------------------------------------------------


def test_output_schema_is_strict_inlined_and_carries_the_id_enum() -> None:
    schema = output_schema("connections", candidate_ids=[3, 5, 9])
    assert schema["title"] == "connections" and schema["type"] == "object"
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(schema["properties"]) == {"crisis", "suggestions"}
    assert schema["properties"]["crisis"] == {"type": "boolean"}
    suggestion = schema["properties"]["suggestions"]["items"]
    assert suggestion["additionalProperties"] is False
    assert set(suggestion["required"]) == {"note_id", "reason"}
    assert suggestion["properties"]["note_id"]["enum"] == [3, 5, 9]  # D-02: only the sent ids
    assert "$defs" not in schema and "$ref" not in repr(schema)  # inlined for every provider
    patterns = output_schema("patterns", note_ids=[11, 12])
    assert patterns["properties"]["note_ids"]["items"]["enum"] == [11, 12]
    assert patterns["properties"]["synth"] == {"type": "string"}
    rewrite = output_schema("rewrite")
    assert set(rewrite["required"]) == set(rewrite["properties"]) == {"crisis", "body"}


@pytest.mark.parametrize("task", sorted(OUTPUT_MODELS))
def test_output_schema_never_sends_length_keywords_everything_required(task: str) -> None:
    schema = output_schema(task)

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            assert not {"minLength", "maxLength", "minItems", "maxItems", "$defs"} & set(node)
            if node.get("type") == "object":
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(schema)
    assert "crisis" in schema["properties"]  # every task can flag a self-harm signal


def test_output_models_refuse_unknown_keys() -> None:
    with pytest.raises(ValidationError):
        OUTPUT_MODELS["tags"].model_validate({"crisis": False, "tags": ["A"], "extra": 1})
    assert OUTPUT_MODELS["organize"].model_validate({"crisis": True, "body": ""}).crisis is True


# --- tags (D-17: capitalized, de-duplicated, minus the existing ones, at most five) --------


def test_validate_tags_normalizes_dedupes_removes_existing_and_truncates() -> None:
    payload = {
        "crisis": False,
        "tags": ["ansiedade", "Ansiedade", "trabalho", "  sono  ", "Família", "culpa", "gratidão"],
    }
    out = validate_output("tags", payload, existing_tags=["Sono"])
    assert out == {"tags": ["Ansiedade", "Trabalho", "Família", "Culpa", "Gratidão"]}
    assert validate_output("tags", {"crisis": False, "tags": []}) == {"tags": []}
    # Everything already on the note: nothing left to suggest (valid, empty).
    assert validate_output(
        "tags", {"crisis": False, "tags": ["Ansiedade"]}, existing_tags=["ansiedade"]
    ) == {"tags": []}


@pytest.mark.parametrize(
    "tags,reason",
    [
        (["você deve relaxar"], "prescriptive"),
        (["Você tem TDAH"], "diagnostic"),
        (["Desafio da semana"], "coaching"),
        (["x" * 41], "tag_too_long"),
        (["   "], "blank"),
        (["ok", "me cortar"], "crisis"),
    ],
)
def test_validate_tags_refuses_rule_breaking_tags(tags: list[str], reason: str) -> None:
    with (
        pytest.raises(OutputInvalid, match=reason)
        if reason != "crisis"
        else pytest.raises(CrisisSignal)
    ):
        validate_output("tags", {"crisis": False, "tags": tags})


# --- connections (D-02: only the sent candidates, one short reason) -----------------------


def _suggestion(
    note_id: int, reason: str = "As duas notas falam sobre o mesmo tema."
) -> dict[str, Any]:
    return {"note_id": note_id, "reason": reason}


def test_validate_connections_accepts_one_to_three_known_ids() -> None:
    out = validate_output(
        "connections",
        {"crisis": False, "suggestions": [_suggestion(5), _suggestion(3, "Mesmo tema: sono.")]},
        candidate_ids=[3, 5, 7],
    )
    assert out == {
        "suggestions": [
            {"note_id": 5, "reason": "As duas notas falam sobre o mesmo tema."},
            {"note_id": 3, "reason": "Mesmo tema: sono."},
        ]
    }
    assert validate_output(
        "connections", {"crisis": False, "suggestions": [_suggestion(7)]}, candidate_ids=[3, 5, 7]
    )


@pytest.mark.parametrize(
    "suggestions,reason",
    [
        ([_suggestion(999)], "unknown_note_id"),  # a hallucinated id is refused (D-02)
        ([_suggestion(5), _suggestion(5)], "duplicate"),
        ([_suggestion(5), _suggestion(6), _suggestion(7), _suggestion(3)], "count"),
        ([], "count"),
        ([_suggestion(5, "x" * 141)], "reason_length"),
        ([_suggestion(5, "   ")], "blank"),
        ([_suggestion(5, "Você deve conversar com seu chefe sobre isso.")], "prescriptive"),
        ([_suggestion(5, "Claro! Vamos conversar sobre as duas.")], "chatty"),
    ],
)
def test_validate_connections_refuses(suggestions: list[dict[str, Any]], reason: str) -> None:
    with pytest.raises(OutputInvalid, match=reason):
        validate_output(
            "connections", {"crisis": False, "suggestions": suggestions}, candidate_ids=[3, 5, 6, 7]
        )


# --- questions (AIS-03: 1–2 short open questions ending with "?") --------------------------


def test_validate_questions_accepts_one_or_two_short_questions() -> None:
    one = {"crisis": False, "questions": ["O que você percebeu nesse momento?"]}
    assert validate_output("questions", one) == {"questions": one["questions"]}
    two = {
        "crisis": False,
        "questions": ["O que você percebeu nesse momento?", " O que ajudou você a seguir? "],
    }
    assert validate_output("questions", two) == {
        "questions": ["O que você percebeu nesse momento?", "O que ajudou você a seguir?"]
    }


@pytest.mark.parametrize(
    "questions,reason",
    [
        (["O que você sentiu"], "question_mark"),
        (["O que você sentiu? ", "E depois?", "E antes?"], "count"),
        ([], "count"),
        (["x" * 140 + "?"], "question_length"),
        (["   ?"], "blank"),
        (["Isso aconteceu. Como você se sentiu?"], "not_a_question"),
        (["Que bom! Como você se sentiu?"], "chatty"),
        (["Você deve falar com alguém sobre isso?"], "prescriptive"),
        (["Você tem ansiedade nesses dias?"], "diagnostic"),
        (["Qual é a sua meta da semana?"], "coaching"),
        (["Claro! Vamos conversar sobre isso."], "chatty"),
    ],
)
def test_validate_questions_refuses(questions: list[str], reason: str) -> None:
    with pytest.raises(OutputInvalid, match=reason):
        validate_output("questions", {"crisis": False, "questions": questions})


# --- organize (AIS-01: a reformat of the patient's words, nothing new) ----------------------


LONG_TEXT = (
    "Percebi que penso tanto antes de agir que travo sempre que não tenho garantia. "
    "Na segunda-feira isso apareceu no trabalho, na terça com a família, e hoje de novo "
    "na fila do mercado. Anotei tudo no caderno antes de dormir."
)


def test_validate_organize_accepts_a_reformat_and_rejects_content_loss_or_growth() -> None:
    good = " ".join(LONG_TEXT.split())
    assert validate_output("organize", {"crisis": False, "body": good}, input_text=LONG_TEXT) == {
        "body": good
    }
    # Fewer than 60 % of the content words kept: the model summarized or replaced the text.
    lossy = "Percebi que penso tanto antes de agir."
    with pytest.raises(OutputInvalid, match="content_lost"):
        validate_output("organize", {"crisis": False, "body": lossy}, input_text=LONG_TEXT)
    # Longer than 1.2 × input + 200: new sentences were added.
    grown = good + " Você deve procurar um profissional." * 20
    grown = grown.replace("Você deve procurar um profissional.", "frase acrescentada pelo modelo")
    with pytest.raises(OutputInvalid, match="too_long"):
        validate_output("organize", {"crisis": False, "body": grown}, input_text=LONG_TEXT)
    with pytest.raises(OutputInvalid, match="blank"):
        validate_output("organize", {"crisis": False, "body": "   "}, input_text=LONG_TEXT)
    # A short text without content words has no ratio to check: a reformat passes.
    assert validate_output("organize", {"crisis": False, "body": "ok ok"}, input_text="ok  ok") == {
        "body": "ok ok"
    }
    # The 60 % boundary: 15 of the 24 content words kept passes, 14 does not.
    words_in = guardrails.content_words(LONG_TEXT)
    assert len(words_in) == 24

    def kept(text: str) -> float:
        return len(words_in & guardrails.content_words(text)) / len(words_in)

    sixty = (
        "Percebi que penso tanto antes de agir que travo sempre que não tenho garantia. "
        "Na segunda-feira isso apareceu no trabalho, na terça."
    )
    fifty_nine = sixty[: -len(", na terça")]
    assert kept(sixty) >= 0.6 and kept(fifty_nine) < 0.6
    validate_output("organize", {"crisis": False, "body": sixty}, input_text=LONG_TEXT)
    with pytest.raises(OutputInvalid, match="content_lost"):
        validate_output("organize", {"crisis": False, "body": fifty_nine}, input_text=LONG_TEXT)


def test_validate_organize_refuses_advice_sentences() -> None:
    with pytest.raises(OutputInvalid, match="prescriptive"):
        validate_output(
            "organize",
            {"crisis": False, "body": LONG_TEXT + " Tente respirar fundo amanhã."},
            input_text=LONG_TEXT + " Tente respirar fundo amanhã.",
        )


# --- rewrite (✦ Reescrever polish: a first-person reformulation, no content-ratio rule) ----


REFORMULATED = (
    "Eu percebo que, quando preciso agir sem garantias, fico paralisada pelo excesso de "
    "pensamentos. Isso aconteceu no trabalho, com a família e de novo na fila do mercado, e eu "
    "registrei tudo antes de dormir."
)


def test_validate_rewrite_accepts_a_reformulation_organize_would_refuse() -> None:
    # Different words, restructured sentences: organize answers content_lost, rewrite accepts.
    with pytest.raises(OutputInvalid, match="content_lost"):
        validate_output("organize", {"crisis": False, "body": REFORMULATED}, input_text=LONG_TEXT)
    assert validate_output(
        "rewrite", {"crisis": False, "body": REFORMULATED}, input_text=LONG_TEXT
    ) == {"body": REFORMULATED}
    # The exact words of the person still pass (a rewrite may keep them).
    same = " ".join(LONG_TEXT.split())
    assert validate_output("rewrite", {"crisis": False, "body": same}, input_text=LONG_TEXT) == {
        "body": same
    }


def test_validate_rewrite_refuses_growth_blank_advice_and_crisis() -> None:
    # Longer than 1.5 × input + 400: content was added.
    grown = REFORMULATED + " frase solta acrescentada" * 40
    with pytest.raises(OutputInvalid, match="too_long"):
        validate_output("rewrite", {"crisis": False, "body": grown}, input_text=LONG_TEXT)
    # Never past MAX_REWRITE_CHARS, whatever the input length.
    long_input = "palavra " * 1200
    assert len(long_input) > guardrails.MAX_REWRITE_CHARS
    with pytest.raises(OutputInvalid, match="too_long"):
        validate_output(
            "rewrite",
            {"crisis": False, "body": "x" * (guardrails.MAX_REWRITE_CHARS + 1)},
            input_text=long_input,
        )
    assert validate_output(
        "rewrite",
        {"crisis": False, "body": "x" * guardrails.MAX_REWRITE_CHARS},
        input_text=long_input,
    ) == {"body": "x" * guardrails.MAX_REWRITE_CHARS}
    for bad, reason in (
        ("   ", "blank"),
        (REFORMULATED + " Você deve procurar ajuda.", "prescriptive"),
        (REFORMULATED + " Você tem ansiedade generalizada.", "diagnostic"),
        (REFORMULATED + " Qual é a sua meta da semana?", "coaching"),
    ):
        with pytest.raises(OutputInvalid, match=reason):
            validate_output("rewrite", {"crisis": False, "body": bad}, input_text=LONG_TEXT)
    with pytest.raises(CrisisSignal):
        validate_output(
            "rewrite", {"crisis": False, "body": REFORMULATED + " quero me matar"}, input_text=""
        )
    with pytest.raises(CrisisSignal):
        validate_output("rewrite", {"crisis": True, "body": ""}, input_text=LONG_TEXT)
    with pytest.raises(OutputInvalid, match="schema"):
        validate_output("rewrite", {"crisis": False, "questions": ["O quê?"]}, input_text="")
    assert guardrails.REWRITE_GROWTH > guardrails.ORGANIZE_GROWTH  # room to restructure


# --- patterns (AGD-06) and themes (D-04) ----------------------------------------------------


def test_validate_patterns_synth_length_and_note_id_subset() -> None:
    ok = {"crisis": False, "synth": "Ansiedade e trabalho aparecem juntos.", "note_ids": [2, 1, 2]}
    assert validate_output("patterns", ok, note_ids=[1, 2, 3]) == {
        "synth": "Ansiedade e trabalho aparecem juntos.",
        "note_ids": [2, 1],
    }
    with pytest.raises(OutputInvalid, match="synth_length"):
        validate_output(
            "patterns", {"crisis": False, "synth": "x" * 361, "note_ids": []}, note_ids=[1]
        )
    with pytest.raises(OutputInvalid, match="blank"):
        validate_output("patterns", {"crisis": False, "synth": " ", "note_ids": []}, note_ids=[1])
    with pytest.raises(OutputInvalid, match="unknown_note_id"):
        validate_output("patterns", ok, note_ids=[1, 3])
    with pytest.raises(OutputInvalid, match="diagnostic"):
        validate_output(
            "patterns",
            {"crisis": False, "synth": "Você tem ansiedade crônica.", "note_ids": [1]},
            note_ids=[1],
        )


def test_validate_themes_requires_an_exact_partition_with_short_titles() -> None:
    agenda = [10, 11, 12]
    ok = {
        "crisis": False,
        "groups": [
            {"title": "Trabalho", "note_ids": [10, 11]},
            {"title": "Família", "note_ids": [12]},
        ],
    }
    assert validate_output("themes", ok, agenda_ids=agenda) == {
        "groups": [
            {"title": "Trabalho", "note_ids": [10, 11]},
            {"title": "Família", "note_ids": [12]},
        ]
    }
    with pytest.raises(OutputInvalid, match="partition"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "Tudo", "note_ids": [10, 11]}]},
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="partition"):
        validate_output(
            "themes",
            {
                "crisis": False,
                "groups": [
                    {"title": "A", "note_ids": [10]},
                    {"title": "B", "note_ids": [10, 11, 12]},
                ],
            },
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="partition"):
        validate_output("themes", {"crisis": False, "groups": []}, agenda_ids=agenda)
    with pytest.raises(OutputInvalid, match="unknown_note_id"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "A", "note_ids": [10, 99]}]},
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="title_length"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "x" * 41, "note_ids": [10]}]},
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="empty_group"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "A", "note_ids": []}]},
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="blank"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "  ", "note_ids": [10]}]},
            agenda_ids=agenda,
        )
    with pytest.raises(OutputInvalid, match="coaching"):
        validate_output(
            "themes",
            {"crisis": False, "groups": [{"title": "Desafio da semana", "note_ids": [10]}]},
            agenda_ids=agenda,
        )


# --- crisis on the output and the refusal type ---------------------------------------------


def test_crisis_flag_or_crisis_words_in_the_output_raise_the_crisis_signal() -> None:
    with pytest.raises(CrisisSignal):
        validate_output("questions", {"crisis": True, "questions": []})
    with pytest.raises(CrisisSignal):
        validate_output(
            "questions",
            {"crisis": False, "questions": ["O que você sentiu ao pensar em se machucar?"]},
        )
    with pytest.raises(CrisisSignal):
        validate_output(
            "patterns",
            {"crisis": False, "synth": "Notas sobre me cortar.", "note_ids": []},
            note_ids=[1],
        )
    with pytest.raises(CrisisSignal):
        validate_output(
            "organize", {"crisis": False, "body": "quero me matar"}, input_text="quero me matar"
        )


def test_schema_violations_are_refusals_not_errors() -> None:
    with pytest.raises(OutputInvalid, match="schema"):
        validate_output("tags", {"tags": ["ok"]})  # crisis missing: strict schema requires it
    with pytest.raises(OutputInvalid, match="schema"):
        validate_output("questions", {"crisis": False, "questions": "texto"})
    with pytest.raises(OutputInvalid, match="schema"):
        validate_output(
            "connections",
            {"crisis": False, "suggestions": [{"note_id": "3", "reason": "x"}]},
            candidate_ids=[3],
        )


def test_refusal_and_crisis_types() -> None:
    assert CRISIS_ANSWER == {"crisis": True}
    refusal = AIOutputRefused("prescriptive")
    assert refusal.reason == "prescriptive"
    assert issubclass(AIOutputRefused, Exception) and issubclass(OutputInvalid, Exception)
    assert OutputInvalid("blank").reason == "blank"


# --- layer 1: the system rules (string assertions) -------------------------------------------


def test_system_prompt_contains_the_rules() -> None:
    rules = prompts.SYSTEM_RULES
    for needle in (
        "Nunca aconselhe",
        "diagnostique",
        "prescreva",
        "coach",
        "terapeuta",
        "imperativo",
        "JSON",
        "português",
        "crisis",
    ):
        assert needle in rules, needle
    assert "Refaça sem orientar, diagnosticar ou aconselhar" in prompts.RETRY_RULES
    assert set(prompts.TASK_INSTRUCTIONS) == set(OUTPUT_MODELS)
    for task, instruction in prompts.TASK_INSTRUCTIONS.items():
        assert "JSON" in instruction and "crisis" in instruction, task
    user = prompts.user_prompt("tags", {"text": "Minha nota"})
    assert user.startswith(prompts.TASK_INSTRUCTIONS["tags"])
    assert user.endswith('DADOS:\n{"text": "Minha nota"}')
