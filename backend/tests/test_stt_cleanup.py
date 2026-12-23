"""light_clean (D-01): whitespace and line breaks only."""

from __future__ import annotations

from app.stt.cleanup import light_clean
from app.stt.fake_provider import FAKE_TRANSCRIPT

EXPECTED = "Percebi que penso tanto antes de agir\n\nque travo sempre que não tenho garantia."


def test_fake_transcript_cleans_to_the_expected_preview() -> None:
    assert light_clean(FAKE_TRANSCRIPT) == EXPECTED


def test_line_endings_and_line_ends_are_normalized() -> None:
    assert light_clean("a  \r\n  b\t \rc") == "a\nb\nc"


def test_three_or_more_newlines_collapse_to_one_blank_line() -> None:
    assert light_clean("a\n\n\n\n\nb") == "a\n\nb"
    assert light_clean("a\n\nb") == "a\n\nb"


def test_inner_space_runs_collapse_to_one_space() -> None:
    assert light_clean("penso   tanto\t\tantes") == "penso tanto antes"


def test_words_punctuation_and_casing_are_untouched() -> None:
    text = "Hoje, 10°C? Sim... eu ACHO que sim!"
    assert light_clean(text) == text


def test_idempotent() -> None:
    once = light_clean(FAKE_TRANSCRIPT)
    assert light_clean(once) == once


def test_empty_input_gives_empty_output() -> None:
    assert light_clean("   \n\n  \t ") == ""
