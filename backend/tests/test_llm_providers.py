"""LLM provider factory and adapters (plan 04-01 Task 1, D-01, D-16): selection by env,
strict ``json_schema`` requests, ZDR routing on OpenRouter, error mapping, the fake for tests.

The ``openai.OpenAI`` client is replaced by a recording fake that captures ``base_url`` and the
``chat.completions.create`` kwargs (``response_format``, ``extra_body``, ``extra_headers``).
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import httpx2
import openai
import pytest

from app.config import Settings
from app.llm import fake_provider
from app.llm.base import LLMError, LLMRejected, LLMTimeout, get_llm_provider
from app.llm.fake_provider import FakeProvider
from tests.conftest import TEST_KEY

SCHEMA: dict[str, Any] = {
    "title": "organize",
    "type": "object",
    "properties": {"crisis": {"type": "boolean"}, "body": {"type": "string"}},
    "required": ["crisis", "body"],
    "additionalProperties": False,
}
VALID_JSON = '{"crisis": false, "body": "Texto organizado."}'


def _settings(**overrides: str) -> Settings:
    base = {
        "db_key": TEST_KEY,
        "setup_secret": "s",
        "audio_dir": "/tmp/llm-tests-audio",
        "llm_provider": "fake",
    }
    base.update(overrides)
    return Settings(**base)  # type: ignore[arg-type]


# --- recording doubles for the OpenAI SDK ------------------------------------------------


class _FakeCompletions:
    def __init__(self, content: str | None = VALID_JSON, exc: Exception | None = None) -> None:
        self.calls: list[dict[str, Any]] = []
        self.content = content
        self.exc = exc

    def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        if self.exc is not None:
            raise self.exc
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=self.content))]
        )


class _Recorder:
    """Replaces ``openai.OpenAI``: remembers the constructor kwargs and every create() call."""

    def __init__(self, content: str | None = VALID_JSON, exc: Exception | None = None) -> None:
        self.ctor: list[dict[str, Any]] = []
        self.completions = _FakeCompletions(content, exc)

    def __call__(self, **kwargs: Any) -> Any:
        self.ctor.append(kwargs)
        return SimpleNamespace(chat=SimpleNamespace(completions=self.completions))


@pytest.fixture(autouse=True)
def _clean_fake() -> None:
    fake_provider.reset()
    yield
    fake_provider.reset()


def _status_error(status: int) -> openai.APIStatusError:
    return openai.APIStatusError(
        "secret body",
        response=httpx2.Response(status, request=httpx2.Request("POST", "https://x")),
        body={"error": "secret"},
    )


# --- factory: selection by env -------------------------------------------------------------


def test_default_provider_is_groq_with_the_default_model(monkeypatch: pytest.MonkeyPatch) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
    assert provider.name == "groq" and provider.model == "openai/gpt-oss-120b"
    assert provider.local is False
    provider.complete_json("s", "u", SCHEMA, max_output_tokens=10)
    assert rec.ctor[0]["base_url"] == "https://api.groq.com/openai/v1"
    assert rec.ctor[0]["api_key"] == "k"


def test_llm_model_overrides_the_provider_default() -> None:
    provider = get_llm_provider(_settings(llm_provider="groq", llm_model="openai/gpt-oss-20b"))
    assert provider.model == "openai/gpt-oss-20b"


def test_openrouter_provider_sends_zdr_routing_and_attribution_headers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(
        _settings(
            llm_provider="openrouter",
            openrouter_api_key="or-key",
            app_origin="https://sessions.example.com",
            app_name="Entre Sessões",
        )
    )
    assert provider.name == "openrouter" and provider.model == "openai/gpt-oss-120b"
    assert provider.local is False
    provider.complete_json("s", "u", SCHEMA, max_output_tokens=10)
    assert rec.ctor[0]["base_url"] == "https://openrouter.ai/api/v1"
    call = rec.completions.calls[0]
    assert call["extra_body"] == {"provider": {"zdr": True}}
    assert call["extra_headers"]["HTTP-Referer"] == "https://sessions.example.com"
    assert call["extra_headers"]["X-Title"] == "Entre Sessões"
    assert "zdr" in call["extra_body"]["provider"]  # the per-request ZDR flag (R-3)


def test_openrouter_without_the_zdr_setting_sends_no_provider_routing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(
        _settings(llm_provider="openrouter", openrouter_api_key="k", ai_provider_zdr="false")
    )
    provider.complete_json("s", "u", SCHEMA, max_output_tokens=10)
    call = rec.completions.calls[0]
    assert "provider" not in call.get("extra_body", {})
    assert call["extra_headers"]["X-Title"]  # the attribution headers stay


def test_ollama_local_provider_uses_the_configured_base_url_and_is_local(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(
        _settings(llm_provider="ollama-local", ollama_base_url="http://ollama:11434/v1")
    )
    assert provider.name == "ollama-local" and provider.model == "qwen3:4b"
    assert provider.local is True
    provider.complete_json("s", "u", SCHEMA, max_output_tokens=10)
    assert rec.ctor[0]["base_url"] == "http://ollama:11434/v1"
    assert rec.ctor[0]["api_key"]  # any non-empty key: the SDK refuses an empty one
    assert "extra_body" not in rec.completions.calls[0]
    assert "extra_headers" not in rec.completions.calls[0]


def test_default_ollama_base_url_is_localhost() -> None:
    settings = _settings()
    assert settings.ollama_base_url == "http://127.0.0.1:11434/v1"
    assert settings.llm_timeout_seconds == 20.0 and settings.ai_provider_zdr is True
    assert settings.llm_provider == "fake" and settings.llm_model == ""


def test_factory_refuses_an_unknown_provider_bypassing_settings() -> None:
    bogus = Settings.model_construct(
        db_key=TEST_KEY, setup_secret="s", llm_provider="nope", audio_dir="/tmp/x"
    )
    with pytest.raises(ValueError, match="unknown LLM_PROVIDER"):
        get_llm_provider(bogus)


def test_unknown_provider_fails_fast_at_settings_construction() -> None:
    with pytest.raises(ValueError, match="llm_provider"):
        _settings(llm_provider="azure")


# --- complete_json: the documented request shape -------------------------------------------


def test_complete_json_sends_strict_json_schema_and_low_reasoning(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
    result = provider.complete_json("SYS", "USER", SCHEMA, max_output_tokens=321)
    assert result == {"crisis": False, "body": "Texto organizado."}
    call = rec.completions.calls[0]
    assert call["model"] == "openai/gpt-oss-120b"
    assert call["messages"] == [
        {"role": "system", "content": "SYS"},
        {"role": "user", "content": "USER"},
    ]
    assert call["response_format"] == {
        "type": "json_schema",
        "json_schema": {"name": "organize", "strict": True, "schema": SCHEMA},
    }
    assert call["reasoning_effort"] == "low"  # gpt-oss: low keeps hidden reasoning small (R-6)
    assert call["max_completion_tokens"] == 321
    assert "stream" not in call  # never streamed (D-04)
    provider.complete_json("SYS", "USER", SCHEMA, max_output_tokens=5, reasoning_effort="medium")
    assert rec.completions.calls[1]["reasoning_effort"] == "medium"


def test_developer_message_is_carried_in_the_system_turn(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The stricter retry instruction rides the system turn: Ollama passes unknown roles
    through to the model template, so the adapters never send a ``developer`` role."""
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
    provider.complete_json("SYS", "USER", SCHEMA, max_output_tokens=5, developer="STRICTER")
    messages = rec.completions.calls[0]["messages"]
    assert [m["role"] for m in messages] == ["system", "user"]
    assert messages[0]["content"] == "SYS\n\nSTRICTER"


def test_client_uses_httpx2_timeouts_and_a_single_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rec = _Recorder()
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(
        _settings(llm_provider="groq", groq_api_key="k", llm_timeout_seconds="7.5")
    )
    provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)
    assert isinstance(rec.ctor[0]["timeout"], httpx2.Timeout)
    assert rec.ctor[0]["max_retries"] == 1
    assert rec.ctor[0]["timeout"].read == 7.5


@pytest.mark.parametrize(
    "status,expected",
    [
        (400, LLMRejected),
        (401, LLMRejected),
        (422, LLMRejected),
        (429, LLMRejected),
        (500, LLMError),
        (503, LLMError),
        (408, LLMTimeout),
        (504, LLMTimeout),
    ],
)
def test_status_errors_map_without_the_body(
    monkeypatch: pytest.MonkeyPatch, status: int, expected: type[Exception]
) -> None:
    rec = _Recorder(exc=_status_error(status))
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
    with pytest.raises(expected) as info:
        provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)
    assert "secret" not in str(info.value)
    assert getattr(info.value, "status_code", None) == status
    assert not isinstance(info.value, LLMTimeout) or expected is LLMTimeout


def test_transport_timeouts_and_errors_map(monkeypatch: pytest.MonkeyPatch) -> None:
    cases: list[tuple[Exception, type[Exception]]] = [
        (httpx2.ReadTimeout("t"), LLMTimeout),
        (openai.APITimeoutError(request=httpx2.Request("POST", "https://x")), LLMTimeout),
        (httpx2.ConnectError("c"), LLMError),
        (
            openai.APIConnectionError(request=httpx2.Request("POST", "https://x")),
            LLMError,
        ),
    ]
    for exc, expected in cases:
        rec = _Recorder(exc=exc)
        monkeypatch.setattr(openai, "OpenAI", rec)
        provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
        with pytest.raises(expected):
            provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)
        if expected is LLMError:
            with pytest.raises(LLMError) as info:
                provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)
            assert not isinstance(info.value, LLMTimeout)


@pytest.mark.parametrize("content", ["", "   ", "not json at all", "[1, 2]", '"string"'])
def test_bad_or_empty_content_is_a_provider_error(
    monkeypatch: pytest.MonkeyPatch, content: str
) -> None:
    rec = _Recorder(content=content)
    monkeypatch.setattr(openai, "OpenAI", rec)
    provider = get_llm_provider(_settings(llm_provider="groq", groq_api_key="k"))
    with pytest.raises(LLMError) as info:
        provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)
    assert not isinstance(info.value, (LLMRejected, LLMTimeout))


def test_empty_key_is_a_clear_error_not_a_crash() -> None:
    from app.llm.groq_provider import GroqProvider
    from app.llm.openrouter_provider import OpenRouterProvider

    for provider in (GroqProvider("", "m"), OpenRouterProvider("", "m")):
        assert provider.name  # the status card can still read name/model
        with pytest.raises(LLMError, match="api key not configured"):
            provider.complete_json("s", "u", SCHEMA, max_output_tokens=5)


def test_error_hierarchy_and_status_mapping() -> None:
    from app.llm.base import map_llm_status

    assert issubclass(LLMRejected, LLMError)
    assert issubclass(LLMTimeout, LLMError)
    assert type(map_llm_status(400)) is LLMRejected
    assert type(map_llm_status(408)) is LLMTimeout
    assert type(map_llm_status(500)) is LLMError
    assert type(map_llm_status(None)) is LLMError


# --- the fake provider: module-level state, canned outputs, scripted misbehaviour ---------


def _user_prompt(data: object) -> str:
    import json

    return "Instrução da tarefa.\n\nDADOS:\n" + json.dumps(data, ensure_ascii=False)


def test_fake_provider_returns_canned_outputs_per_task_and_records_calls() -> None:
    provider = FakeProvider()
    assert provider.name == "fake" and provider.model == "fake-pt-BR" and provider.local is True
    tags_schema = {**SCHEMA, "title": "tags"}
    out = provider.complete_json(
        "SYS", _user_prompt({"text": "x"}), tags_schema, max_output_tokens=5
    )
    assert set(out) == {"crisis", "tags"} and out["crisis"] is False
    assert fake_provider.call_count() == 1
    record = fake_provider.last_call()
    assert record is not None
    assert record["task"] == "tags" and record["system"] == "SYS"
    assert record["developer"] is None
    assert record["max_output_tokens"] == 5 and record["reasoning_effort"] == "low"
    assert "canned" in record["source"]
    for task in ("organize", "rewrite", "connections", "patterns", "questions", "themes"):
        payload = provider.complete_json(
            "SYS",
            _user_prompt({"text": "um", "items": [], "candidates": [], "notes": []}),
            {**SCHEMA, "title": task},
            max_output_tokens=5,
        )
        assert payload["crisis"] is False, task
    assert fake_provider.call_count() == 7
    assert set(fake_provider.CANNED_OUTPUTS) == {
        "organize",
        "rewrite",
        "opening",
        "tags",
        "connections",
        "patterns",
        "questions",
        "themes",
    }


def test_fake_provider_organize_echoes_the_input_words() -> None:
    provider = FakeProvider()
    text = "  Percebi que penso tanto   antes de agir\n\nque travo sempre que não tenho garantia.  "
    out = provider.complete_json("S", _user_prompt({"text": text}), SCHEMA, max_output_tokens=5)
    body: str = out["body"]
    assert body == "Percebi que penso tanto antes de agir que travo sempre que não tenho garantia."
    with pytest.raises(LLMError, match="text"):
        provider.complete_json("S", _user_prompt({}), SCHEMA, max_output_tokens=5)


def test_fake_provider_rewrite_reformulates_with_different_words() -> None:
    """The canned rewrite is clearly not the input (the e2e proves the sheet changed) yet keeps
    the person's words, and it needs the text in the prompt data like organize."""
    provider = FakeProvider()
    text = "  tipo fiquei   travada na reunião  "
    out = provider.complete_json(
        "S", _user_prompt({"text": text}), {**SCHEMA, "title": "rewrite"}, max_output_tokens=5
    )
    body: str = out["body"]
    assert body != text and body != text.strip() and body.startswith("Em outras palavras:")
    assert "fiquei travada na reunião" in body
    with pytest.raises(LLMError, match="text"):
        provider.complete_json(
            "S", _user_prompt({}), {**SCHEMA, "title": "rewrite"}, max_output_tokens=5
        )


def test_fake_provider_script_queue_returns_then_raises_then_falls_back_to_canned() -> None:
    from app.llm.base import LLMError as Err

    provider = FakeProvider()
    fake_provider.script({"crisis": False, "tags": ["você deve relaxar"]}, Err("boom"))
    first = provider.complete_json(
        "S", _user_prompt({}), {**SCHEMA, "title": "tags"}, max_output_tokens=5
    )
    assert first == {"crisis": False, "tags": ["você deve relaxar"]}
    with pytest.raises(Err, match="boom"):
        provider.complete_json(
            "S", _user_prompt({}), {**SCHEMA, "title": "tags"}, max_output_tokens=5
        )
    # Queue exhausted: the canned output of the task comes back.
    third = provider.complete_json(
        "S", _user_prompt({}), {**SCHEMA, "title": "tags"}, max_output_tokens=5
    )
    assert third["crisis"] is False
    assert fake_provider.call_count() == 3
    assert [r["source"] for r in fake_provider.calls()] == ["scripted", "scripted", "canned"]


def test_fake_provider_records_the_developer_message_and_reset_clears_everything() -> None:
    provider = FakeProvider()
    provider.complete_json(
        "S", _user_prompt({"text": "um"}), SCHEMA, max_output_tokens=5, developer="STRICTER"
    )
    record = fake_provider.calls()[0]
    assert record["developer"] == "STRICTER"
    fake_provider.script({"x": 1})
    fake_provider.reset()
    assert fake_provider.call_count() == 0
    assert fake_provider.calls() == []
    assert fake_provider.last_call() is None
    out = provider.complete_json("S", _user_prompt({"text": "um"}), SCHEMA, max_output_tokens=5)
    assert out["crisis"] is False  # the scripted item is gone: canned again


def test_fake_provider_refuses_a_schema_without_a_title() -> None:
    provider = FakeProvider()
    with pytest.raises(LLMError, match="schema title"):
        provider.complete_json("S", "U", {"type": "object"}, max_output_tokens=5)


def test_protocol_is_satisfied_by_every_adapter() -> None:
    from app.llm.base import LLMProvider

    for name in ("groq", "openrouter", "ollama-local", "fake"):
        assert isinstance(get_llm_provider(_settings(llm_provider=name)), LLMProvider), name


def test_fake_provider_prompt_data_is_parsed_safely() -> None:
    assert fake_provider.prompt_data('x\n\nDADOS:\n{"a": 1}') == {"a": 1}
    assert fake_provider.prompt_data("no marker") == {}
    assert fake_provider.prompt_data("x\n\nDADOS:\nnot json") == {}
    assert fake_provider.prompt_data("x\n\nDADOS:\n[1]") == {}  # only objects count as data
