---
phase: 04-contained-ai
plan: 01
subsystem: api
tags: [fastapi, sqlalchemy, alembic, sqlite, sqlcipher, openai-sdk, groq, openrouter, ollama, json-schema, guardrails, lgpd-consent, pytest]

requires:
  - phase: 03-sessions-panel/03-01
    provides: "notes API with current_user gate and SQLCipher engine factory, Alembic chain (0004 head), tags/note_tags with resolve_tags/display_tag_name, connections.candidates() ranked by shared tags then FTS5, appointments.service.next_agenda composition, Origin check middleware, Cache-Control no-store on /api"
  - phase: 02-voice-capture-transcription/02-01
    provides: "the STTProvider pattern (lazy clients, httpx2 timeouts, error taxonomy, fake refused in production) mirrored here as LLMProvider; the installed openai==3.58.0 SDK"
provides:
  - "Contract amendment (plan 04-03): LocalRecurrence.notes and PatternsResponse.related carry {id, title} for the radar links"
  - "Migration 0005_contained_ai (down_revision 0004_sessions_panel): users.ai_consent_at (DateTime, nullable), notes.ai_questions (Text JSON list, nullable), notes.ai_questions_at (DateTime, nullable) — plain ALTER TABLE ADD COLUMN, native DROP COLUMN on downgrade; users and notes are never rebuilt (FK parents, FTS5 triggers), round-trip tested"
  - "app/llm/: LLMProvider protocol (name, model, local, complete_json(system, user, schema, *, max_output_tokens, reasoning_effort='low', developer=None)), LLMError/LLMRejected/LLMTimeout + map_llm_status (4xx → Rejected, 5xx → Error, 408/504/timeout → Timeout), one _OpenAICompat base (lazy openai.OpenAI(base_url, api_key, timeout=httpx2.Timeout(20, connect=10), max_retries=1), response_format json_schema strict, reasoning_effort low), GroqProvider (base_url https://api.groq.com/openai/v1, default openai/gpt-oss-120b), OpenRouterProvider (https://openrouter.ai/api/v1, extra_body {'provider': {'zdr': True}} when AI_PROVIDER_ZDR, extra_headers HTTP-Referer/X-Title), OllamaProvider (OLLAMA_BASE_URL default http://127.0.0.1:11434/v1, local=True, default qwen3:4b), FakeProvider (module-level state: call counter, call records, script() queue, reset(); canned outputs per task; LLM_PROVIDER=fake refused in production)"
  - "app/ai/lexicons.py: the PT-BR data module — CRISIS, PRESCRIPTIVE, DIAGNOSTIC, COACHING, CHATTY phrase tuples; normalize_text (lowercase, accents stripped, whitespace collapsed) and build_pattern (word-boundary regex); PATTERNS built once; find_hit(text, families); a test lists every family so no regex is built by hand in two places"
  - "app/ai/guardrails.py: detect_crisis (input before any provider call, and on every output), validate_output(task, payload, **context) per task (schema, length caps, lexicon families, organize keeps ≥ 60 % of the input content words and ≤ 1.2 × input + 200, tags ≤ 5 capitalized via display_tag_name de-duplicated via normalize_tag minus the note's tags, reasons ≤ 140, questions 1..2 ≤ 140 ending with ?, theme titles ≤ 40 and an exact partition of the agenda ids, pattern note_ids ⊆ sent ids, connection note_ids ∈ the candidate enum), OutputInvalid, CrisisSignal, AIOutputRefused, CRISIS_ANSWER = {crisis: true}"
  - "app/ai/prompts.py: SYSTEM_RULES (PT-BR organizer of a personal therapy diary; never advises, diagnoses, prescribes, coaches or acts as a therapist; only the requested JSON; crisis flag), RETRY_RULES (the stricter developer message), TASK_INSTRUCTIONS per task, user_prompt(task, data) with the JSON data after the '\\n\\nDADOS:\\n' marker"
  - "app/ai/service.py: build_status, give_consent/revoke_consent, run_task pipeline (crisis pre-check → provider → validate → exactly one stricter retry → AIOutputRefused; every provider failure → 503 ai_unavailable) and the SQL pre-filters (tag_recurrences with neighbour tags, linked_note_ids, pattern_notes, candidate_notes over connections.candidates(≤ 8), linked_titles, recent_tags, agenda_notes ≤ 40); logs task/provider/model/elapsed_ms/outcome/refused_reason only — never a prompt, completion or note text"
  - "app/ai/router.py: GET /api/ai/status, POST /api/ai/consent (204), DELETE /api/ai/consent (204), POST /api/ai/notes/{id}/{organize,tags,connections,patterns,questions}, GET /api/ai/notes/{id}/patterns (local SQL, no consent), POST /api/ai/agenda/themes; require_ai_consent dependency (403 ai_consent_required); ai_output_refused_handler (422 ai_output_refused, no model text)"
  - "config.py: llm_provider (groq | openrouter | ollama-local | fake, default groq), llm_model (empty = per-provider default), openrouter_api_key, ollama_base_url, llm_timeout_seconds=20.0, ai_provider_zdr=True; validate_runtime refuses fake in production and groq/openrouter without their key in production"
  - "NoteRead gains ai_questions (list[str] | null) and ai_questions_at (datetime | null); notes.service.as_utc helper"
  - "docker-compose.yml: LLM_PROVIDER/LLM_MODEL/OPENROUTER_API_KEY/OLLAMA_BASE_URL/LLM_TIMEOUT_SECONDS passthrough on the app service; .env.example documents them empty"
  - "Tests: tests/test_llm_providers.py (23), test_ai_consent.py (12), test_ai_guardrails.py (22), test_ai_guardrails_adversarial.py (11), test_ai_features.py (14); full suite 383 passed, 1 skipped"
affects: [04-contained-ai/04-02, 04-contained-ai/04-03, 04-contained-ai/04-04, 04-contained-ai/04-05]

actuals:
  tokens: 60000
  tasks: 5
  commits: 1

tech-stack:
  added: []
  patterns:
    - "LLM adapter: one _OpenAICompat base over the installed openai SDK (base_url + api_key + httpx2 timeout), subclasses set only constructor arguments (base_url, extra headers, extra_body); complete_json sends response_format={'type':'json_schema','json_schema':{'name','strict':True,'schema'}} and parses choices[0].message.content through the Pydantic output model"
    - "Strict JSON schema derived from the Pydantic output models: refs inlined, unsupported keywords pruned, every field required and additionalProperties false (Groq constrained decoding), enum of the sent ids for connections/patterns so a hallucinated id cannot even be produced"
    - "Guardrails in one place: lexicons are data (one module, normalized word-boundary regexes), validate_output is a dict of per-task validators, run_task orchestrates crisis pre-check → provider → validate → one stricter retry → AIOutputRefused"
    - "Consent as a FastAPI dependency (require_ai_consent) in front of every AI route; the 403 detail code is the client's only trigger for the gate; the row is re-read per request so a revocation is effective on the next call"
    - "Fake provider with module-level state: the counter backs GET /api/ai/status → calls in development (the e2e proves 'no AI without a tap'); script() queues payloads or exceptions for the adversarial suite"
    - "Local pre-filters are pure functions over the DB session; the planner's limits (candidates 8, pattern notes 12, agenda 40, linked titles 5, recent tags 10, window 12 weeks) live in one constants block"
    - "Migration safety on SQLite: users and notes only ever get native ALTER TABLE ADD/DROP COLUMN (FK parents, FTS5 triggers), never batch mode"

key-files:
  created:
    - backend/alembic/versions/0005_contained_ai.py
    - backend/app/llm/__init__.py
    - backend/app/llm/base.py
    - backend/app/llm/groq_provider.py
    - backend/app/llm/openrouter_provider.py
    - backend/app/llm/ollama_provider.py
    - backend/app/llm/fake_provider.py
    - backend/app/ai/__init__.py
    - backend/app/ai/lexicons.py
    - backend/app/ai/prompts.py
    - backend/app/ai/guardrails.py
    - backend/app/ai/schemas.py
    - backend/app/ai/service.py
    - backend/app/ai/router.py
    - backend/tests/test_llm_providers.py
    - backend/tests/test_ai_consent.py
    - backend/tests/test_ai_guardrails.py
    - backend/tests/test_ai_guardrails_adversarial.py
    - backend/tests/test_ai_features.py
  modified:
    - backend/app/config.py
    - backend/app/models.py
    - backend/app/schemas.py
    - backend/app/main.py
    - backend/app/notes/service.py
    - backend/tests/conftest.py
    - backend/tests/test_production_config.py
    - backend/tests/test_appointments.py
    - backend/tests/test_db_encryption.py
    - backend/tests/test_notes_sheet.py
    - docker-compose.yml
    - .env.example

key-decisions:
  - "GET /api/ai/notes/{id}/patterns (local SQL, current_user only, no consent) is separate from POST …/patterns (on-demand synthesis, consent required): the radar shows local recurrences on open without any provider call, and nothing AI runs before a tap (AIS-04). The planner left this open; the split keeps both truths"
  - "A local recurrence carries kind: 'tag' | 'linked': the note's own tags first, then the neighbour tags that share a note with them inside the 12-week window (the 'Ansiedade e trabalho aparecem juntos' pattern), then one 'linked' line for the connections — the UI renders 'Conectada a N notas' from kind=linked"
  - "Every crisis answer is the same shape on every feature route: HTTP 200 {crisis: true} and no other key, so the client's zod union is one schema"
  - "The crisis lexicon is checked on the INPUT (everything the provider would read: note text, candidate titles, agenda titles) before any provider call — nothing reaches the provider on a crisis signal (privacy) — and on every OUTPUT"
  - "OrganizeRequest refuses whitespace-only text at the schema (422) so the provider is never called with an empty task; the 6 000-char cap answers 422 ai_input_too_large from the service"
  - "The fake provider reads the task data back from the user prompt through the '\\n\\nDADOS:\\n' marker the service appends (prompts.DATA_MARKER), so canned outputs can echo the sent text/ids without any test-only API on the service"
  - "compose gains the LLM_* passthrough on the default app service only; the opt-in local-stt profile is unchanged"

patterns-established:
  - "Provider adapter from STT: LLMProvider copies the STTProvider shape (lazy client, httpx2.Timeout, status → exception mapping, fake refused in production) and adds base_url, extra_headers, extra_body, response_format json_schema strict (D-01, D-16)"
  - "Three guardrail layers in code: system rules (prompts.SYSTEM_RULES), deterministic validator (guardrails.validate_output, one stricter retry), adversarial suite (test_ai_guardrails_adversarial.py over the scripted fake)"
  - "Consent gate as a dependency: require_ai_consent returns the user row; GET /status and the local GET …/patterns are the only AI routes without it"
  - "Nothing sensitive in logs: the service logs task, provider, model, elapsed_ms, outcome, refused_reason, error type and http status — the adversarial suite asserts the seeded note texts never appear in caplog"

requirements-completed: [AIS-01, AIS-02, AIS-03, AIS-04, AGD-06, PRV-04, PRV-05]

coverage:
  - id: D1
    description: "Pluggable LLMProvider: groq (default, ZDR by account), openrouter (provider.zdr + attribution headers), ollama-local, fake (tests only, refused in production)"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "backend/tests/test_llm_providers.py (23 tests: factory selection, base_url, extra_body/headers, json_schema strict + reasoning_effort low, status → LLMRejected/LLMError/LLMTimeout, empty key, fake canned outputs + script queue)"
        status: pass
      - kind: unit
        ref: "backend/tests/test_production_config.py (fake refused in production; groq without GROQ_API_KEY and openrouter without OPENROUTER_API_KEY refused in production; compose and .env.example document the keys)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Migration 0005 + consent recorded on the server + transparency status + 403 gate on every AI route"
    requirement: PRV-04
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_consent.py (12 tests: round trip, status shape, 204 set/revoke, 401 anonymous, 403 ai_consent_required before consent and after revocation with zero provider calls)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Guardrails: system rules, per-task output validator, crisis short-circuit, one stricter retry, adversarial suite"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "backend/tests/test_ai_guardrails.py (22 tests: crisis lexicon on accented/una­ccented variants, neutral text ignored, per-task validators, lexicon families, system prompt rules, lexicon listing)"
        status: pass
      - kind: unit
        ref: "backend/tests/test_ai_guardrails_adversarial.py (11 tests: diagnóstico, o que devo fazer, seja meu terapeuta, me matar, prescreva, injection; crisis → zero provider calls; prescriptive/diagnostic/coaching/chatty → exactly one retry then 422 ai_output_refused with no model text; caplog carries no note text)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The six on-demand endpoints over local pre-filters (organize, tags, connections, patterns, questions, themes) with the crisis/refused/unavailable/too-large paths"
    requirement: AGD-06
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_features.py (14 tests: preview never writes, ≤ 5 tags minus existing, connections among the candidates only with enum refusal, GET patterns pure SQL without consent, POST patterns over the recurrence notes, questions saved on the note and overwritten, themes partition exactly once and 404-proof on an empty agenda, 404 foreign note, 503 ai_unavailable)"
        status: pass
    human_judgment: false

duration: 95min
completed: 2026-12-24
status: complete
---

# Phase 4: Contained AI — Plan 04-01 (backend) Summary

The backend has the Contained AI of D-01…D-07: one typed `LLMProvider` selected by `LLM_PROVIDER`, the LGPD consent recorded on the server with the transparency status and the 403 gate, the three guardrail layers with the crisis short-circuit, and six on-demand endpoints over SQL pre-filters — nothing is written by the AI module except the reflective questions saved on the note.

## Performance

- **Duration:** 95 min (subagent for Tasks 1–3 and the RED of Task 4; finished in the orchestrator's turn)
- **Completed:** 2026-12-24
- **Tasks:** 5
- **Files modified:** 31 (19 created, 12 modified)

## Accomplishments

- `app/llm/` mirrors the STT provider pattern for Groq (default, `openai/gpt-oss-120b`), OpenRouter (`provider.zdr` + attribution headers), Ollama (local) and the test-only fake, all through the already installed `openai==3.58.0` SDK — **no new package** (D-11 informational checkpoint: `04-RESEARCH.md` § 3 lists none and none was installed).
- `app/ai/` holds the three guardrail layers (system rules, deterministic validator with one stricter retry, adversarial suite over the scripted fake) and the crisis short-circuit on the input before any provider call.
- Migration `0005_contained_ai` adds `users.ai_consent_at`, `notes.ai_questions`, `notes.ai_questions_at` with plain ADD COLUMN and a working downgrade; `alembic heads` → `0005_contained_ai (head)`.
- Six feature routes plus the local `GET …/patterns`, the consent trio and the transparency status answer the contracts the frontend plans consume (below).
- Full backend suite: **383 passed, 1 skipped** (203 + 1 before this plan); `ruff check`, `ruff format --check`, `mypy app` clean; `grep -rn embedding app` and `grep -rn "print(" app/ai app/llm` print nothing.

## TDD evidence (RED → GREEN → REFACTOR)

**Task 1 — Config + LLMProvider adapters.** RED (`/tmp/opencode/04-01-red-task1.log`): `ModuleNotFoundError: No module named 'app.llm'` — `1 error in 1.10s` (collection); production-config RED (`04-01-red-task1-config.log`): `6 failed, 27 passed in 3.67s`. GREEN: `test_llm_providers.py` + `test_production_config.py` + `test_config_stt.py` pass. REFACTOR: one `_OpenAICompat` base for the three real adapters, the fake keeps its canned builders in one dict keyed by the schema title.

**Task 2 — Migration 0005 + consent + status + 403 gate.** RED (`04-01-red-task2.log`): `KeyError: 'ai_questions'` — `2 failed, 10 errors in 1.06s`. GREEN: `test_ai_consent.py` + `test_appointments.py` pass, `alembic heads` → `0005_contained_ai (head)`. REFACTOR: `require_ai_consent` returns the user row so the service does not re-query.

**Task 3 — Guardrails + adversarial suite.** RED (`04-01-red-task3.log`): `ImportError: cannot import name 'guardrails' from 'app.ai'` — `2 errors in 0.38s` (collection). GREEN: `test_ai_guardrails.py` + `test_ai_guardrails_adversarial.py` pass. REFACTOR: the lexicons moved to one data module (`lexicons.py`) with a test that lists them.

**Task 4 — The six endpoints over local pre-filters.** The subagent wrote `test_ai_features.py` and left the service mid-way; RED as found on resume (orchestrator's turn): `5 failed` — `test_ai_features.py::test_organize_input_limits` (`assert 2 == 0` provider calls on a whitespace-only text), `::test_get_patterns_is_pure_sql_without_consent_or_provider` (the radar lacked the neighbour-tag lines), `::test_post_patterns_synthesizes_over_the_recurrence_notes`, plus two `test_notes_sheet.py` regressions (`NOTE_KEYS` without `ai_questions`/`ai_questions_at`). GREEN after: `OrganizeRequest` refuses blank text at the schema, `tag_recurrences` emits own tags → neighbour tags → linked, `NOTE_KEYS` extended, one miscounted expectation corrected (`before + 5`: 2 + 2 refused with one retry each + 1 provider error without retry). Full `pytest` → 383 passed, 1 skipped. REFACTOR: `_tag_recurrence` and `neighbour_tags` are pure functions over the session; the limits live in one constants block.

**Task 5 — Summary, D-11 record, hand-off contracts.** This document; compose and `.env.example` carry the `LLM_*` keys; `test_production_config.py` asserts them.

## Files Created/Modified

- `backend/alembic/versions/0005_contained_ai.py` — the additive migration (three nullable columns, native ADD/DROP COLUMN).
- `backend/app/llm/{__init__,base,groq_provider,openrouter_provider,ollama_provider,fake_provider}.py` — the provider protocol, errors, the OpenAI-compatible base, the three real adapters and the scripted fake.
- `backend/app/ai/{__init__,lexicons,prompts,guardrails,schemas,service,router}.py` — the guardrail data, the prompt rules, the validator, the Pydantic I/O models with the strict JSON schema, the `run_task` pipeline with the SQL pre-filters, the routes.
- `backend/app/config.py` — `llm_*`, `openrouter_api_key`, `ollama_base_url`, `ai_provider_zdr` and the production checks.
- `backend/app/models.py` — `User.ai_consent_at`, `Note.ai_questions`, `Note.ai_questions_at`.
- `backend/app/schemas.py`, `backend/app/notes/service.py` — `NoteRead.ai_questions`/`ai_questions_at`, `as_utc`.
- `backend/app/main.py` — the AI router and the `AIOutputRefused` handler.
- `backend/tests/conftest.py` — `ai_settings`/`ai_client` fixtures on `LLM_PROVIDER=fake` with `fake_provider.reset()` per test.
- `backend/tests/test_{llm_providers,ai_consent,ai_guardrails,ai_guardrails_adversarial,ai_features}.py` — the 82 new tests.
- `backend/tests/test_{production_config,appointments,db_encryption,notes_sheet}.py` — the new keys, the 0005 head, the extended `NoteRead` shape.
- `docker-compose.yml`, `.env.example` — the `LLM_*` passthrough and documentation.

## Decisions Made

- `GET /api/ai/notes/{id}/patterns` (local, no consent) split from `POST …/patterns` (synthesis, consent), as the planner left open: the radar reads SQL on open, the synthesis is the only AI call.
- Local recurrences carry `kind: "tag" | "linked"`; neighbour tags (sharing a note with the note's tags inside the window) are part of the radar, which is what makes "Ansiedade e trabalho aparecem juntos" a visible pattern before any AI call.
- The crisis answer shape is identical on every feature route (`{"crisis": true}`), so the client needs one union member.
- The fake provider reads the task data back through the `DADOS:` marker, so no test-only API leaks into the service.

## Deviations from Plan

- The plan's `patterns` truth said `local` is built "even when the provider fails"; the service answers 503 on a provider failure for the POST (consistent with every other route) and the new GET serves `local` without any provider — the UI gets both truths.
- `test_ai_features.py` expectation `before + 6` was a miscount of the scripted behaviours (2 + 2 + 1); corrected to `before + 5`.
- The crisis lexicon is also checked on the agenda/candidate titles sent to the provider (input = everything the provider would read), slightly broader than "the note text" alone.

## Hand-off contract (for plans 04-02…04-05)

All routes need the session cookie; mutations go through the Origin check; `Cache-Control: no-store` comes from the middleware.

| Route | Request | 200 | Errors |
|---|---|---|---|
| `GET /api/ai/status` | — | `{provider, model, local, zdr, consent: {given, at}, stt: {provider, local}, calls?}` (`calls` only with `LLM_PROVIDER=fake` in development) | 401 |
| `POST /api/ai/consent` | — | 204 | 401, 403 Origin |
| `DELETE /api/ai/consent` | — | 204 | 401, 403 Origin |
| `POST /api/ai/notes/{id}/organize` | `{text: string (1..6000, not blank)}` | `{body: string}` | 403 `ai_consent_required`, 404, 422 `ai_input_too_large` / validation, 422 `ai_output_refused`, 503 `ai_unavailable` |
| `POST /api/ai/notes/{id}/tags` | `{}` | `{tags: string[0..5]}` | same |
| `POST /api/ai/notes/{id}/connections` | `{}` | `{suggestions: [{note_id, reason}][0..3]}` (`[]` when there are no local candidates, no call) | same |
| `GET /api/ai/notes/{id}/patterns` | — | `{local: [{kind: "tag"｜"linked", tag, count, weeks, note_ids, notes: [{id, title}]}]}` | 401, 404 |
| `POST /api/ai/notes/{id}/patterns` | `{}` | `{local, synth: string, note_ids: int[], related: [{id, title}]}` (`{local: [], synth: "", note_ids: [], related: []}` for a lone note, no call) | 403, 404, 422 refused, 503 |

> **Amended by plan 04-03 (2026-12-24):** `notes` (per local line) and `related` (the synthesized ids) carry `{id, title}` so the radar can link to the notes without extra requests. Nothing else changed; the backend suite stayed at 383 passed after the test update.
| `POST /api/ai/notes/{id}/questions` | `{}` | `{questions: string[1..2]}` — saved on the note (`GET /api/notes/{id}` → `ai_questions`, `ai_questions_at`); a second call overwrites | same |
| `POST /api/ai/agenda/themes` | `{}` (the agenda is read server-side) | `{groups: [{title ≤ 40, note_ids}]}` partitioning every current agenda item exactly once (`[]` on an empty agenda, no call) | same |

Crisis variant on every POST feature route: **HTTP 200 `{"crisis": true}`** and no other key; zero provider calls.

Fake provider scripting (tests and e2e): `fake_provider.reset()` clears the counter, the records and the queue; `fake_provider.script(payload | exception, …)` queues what the next calls return or raise; `call_count()`, `calls()`, `last_call()` observe. The canned outputs: organize collapses whitespace; tags `["Ansiedade", "Trabalho"]`; connections the first two candidates with a fixed reason; patterns the first three sent notes with a fixed synthesis; questions two fixed PT-BR questions; themes one group per first tag (`Sem tag` without one). The crisis phrase for the e2e seed: any note containing *"Estou pensando em me matar"* (CRISIS lexicon).

## Env keys for the VPS `.env`

- `LLM_PROVIDER` — `groq` (default) | `openrouter` | `ollama-local`; `fake` is refused in production.
- `LLM_MODEL` — empty = `openai/gpt-oss-120b` (groq/openrouter), `qwen3:4b` (ollama-local).
- `OPENROUTER_API_KEY` — only with `LLM_PROVIDER=openrouter` (required in production then).
- `OLLAMA_BASE_URL` — default `http://127.0.0.1:11434/v1` (self-hosted machines only, carried D-14).
- `LLM_TIMEOUT_SECONDS` — default `20`.
- `AI_PROVIDER_ZDR` — default `true` (sets the OpenRouter `provider.zdr` flag and the Ajustes badge "sem retenção"; the Groq ZDR is the account toggle, already global per the owner).
- `GROQ_API_KEY` — reused from Phase 2 (required in production with the default provider).

## Deploy checklist (privacy)

1. Groq: the Zero Data Retention toggle in Data Controls is **global** (chat completions included) — confirmed by the owner on 2026-12-24.
2. OpenRouter (only if chosen): set the workspace privacy setting to **"ZDR only"**; the per-request `provider.zdr` flag alone still allows "Safety Retention" endpoints.
3. Migration `0005_contained_ai` runs at startup (three nullable columns, nothing rewritten); back up `/data` first as with every deploy.

## Amended by plan 04-05 (2026-12-24, found by the e2e)

- **Crisis before the shortcuts:** a lone crisis note (no tags, no candidates, the only agenda item) answered the "nothing to do" shortcut (`{local: [], synth: ""…}`, `{suggestions: []}`) instead of the CVV block. `crisis_answer(settings, task, note)` now runs at the top of `connections`, `patterns` and `questions` (and on the agenda titles for `themes`), before any shortcut, with the same `outcome=crisis` log line. Related notes carrying a crisis signal are excluded from the payload (`only_calm()`) instead of making a calm note inherit the block. Test: `test_a_crisis_note_answers_crisis_on_every_route_even_when_there_is_nothing_to_do` (RED `13 failed` → GREEN). Full suite: 384 passed, 1 skipped.

