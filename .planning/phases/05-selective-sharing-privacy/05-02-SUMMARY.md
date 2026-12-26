---
phase: 05-selective-sharing-privacy
plan: 02
wave: 1
depends_on: []
autonomous: true
requirements: [SHR-02, AIS-04, PRV-05]
subsystem: api
tags: [fastapi, pydantic, sqlalchemy, contained-ai, guardrails, json-schema, lgpd-consent, crisis-detection, pytest, tdd]

files_modified:
  - backend/app/ai/schemas.py
  - backend/app/ai/prompts.py
  - backend/app/ai/guardrails.py
  - backend/app/ai/service.py
  - backend/app/ai/router.py
  - backend/app/llm/fake_provider.py
  - backend/tests/test_ai_opening.py
  - backend/tests/test_ai_guardrails_adversarial.py
  - .planning/phases/05-selective-sharing-privacy/05-02-SUMMARY.md

requires:
  - phase: 04-contained-ai/04-01
    provides: "the run_task pipeline (crisis pre-check → strict json_schema → validate_output → one stricter retry → AIOutputRefused), require_ai_consent, crisis_answer, owned_note, tag_names, note_text, the OUTPUT_MODELS / OUTPUT_TOKENS / TASK_INSTRUCTIONS / _VALIDATORS / CANNED_OUTPUTS registries, the scripted fake provider"
  - phase: 03-sessions-panel/03-01
    provides: "appointments.service._latest (the last session's commitments), Commitment.text ordered by position"
provides:
  - "POST /api/ai/share/opening (require_ai_consent): {note_ids, include_commitments} → {opening} | {crisis: true}; 403 ai_consent_required, 404, 422 too_many_notes / ai_input_too_large / ai_output_refused / validation, 503 ai_unavailable; writes nothing"
  - "The opening task in the five registries: OUTPUT_MODELS['opening'] = OpeningOutput, OUTPUT_TOKENS['opening'] = 300, TASK_INSTRUCTIONS['opening'], _VALIDATORS['opening'] = _validate_opening (MAX_OPENING_CHARS = 400), CANNED_OUTPUTS['opening'] = canned_opening"
  - "service.synthesize_opening(settings, db, user, payload), MAX_OPENING_NOTES = 40, OPENING_EXCERPT_CHARS = 600, MAX_OPENING_INPUT_CHARS = 12000"
  - "SttState.model in GET /api/ai/status (stt: {provider, model, local}) — the status contract plans 05-03 parses and 05-07 displays"
  - "Adversarial suite: the shared REFUSED_ROWS / RECOVERED_ROWS parametrized over questions, rewrite and opening"
affects: [05-selective-sharing-privacy/05-03, 05-selective-sharing-privacy/05-06, 05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-08]

actuals:
  tokens: 13474
  tasks: 3
  commits: 0

tech-stack:
  added: []
  patterns:
    - "AI task registry: a new on-demand task is one entry in each of the five registries (OUTPUT_MODELS, OUTPUT_TOKENS, TASK_INSTRUCTIONS, _VALIDATORS, CANNED_OUTPUTS) plus one service function; run_task does the rest (D-14)"
    - "Crisis before the caps and the call: the multi-note task loops crisis_answer() over every selected note (title + full body) before building the prompt — one crisis note answers the block for the whole request, zero provider calls"
    - "Server-side reads from ids only: the client sends note_ids, the service resolves owned_note() per id (404 otherwise) and sends title, tags and a bounded excerpt — never an original"
    - "Caps answered as codes from the service (too_many_notes, ai_input_too_large), not Pydantic validation lists — the OrganizeRequest precedent"
    - "Adversarial rows as data: MISBEHAVIOURS_BY_TASK / VALID_BY_TASK feed shared parametrized tests, so every authored-output feature is asserted against the same contract and differs by lexicon set only"

key-files:
  created:
    - backend/tests/test_ai_opening.py
  modified:
    - backend/app/ai/schemas.py
    - backend/app/ai/prompts.py
    - backend/app/ai/guardrails.py
    - backend/app/ai/service.py
    - backend/app/ai/router.py
    - backend/app/llm/fake_provider.py
    - backend/tests/test_ai_guardrails_adversarial.py

key-decisions:
  - "The 40-note cap is enforced by the service (422 too_many_notes), not by Field(max_length=40): the plan's RED spec and edge_coverage name the code, and a Pydantic max_length would answer the generic too_long validation list instead"
  - "The size cap (12 000 chars) is measured on exactly the text run_task crisis-checks — the newline-joined excerpts and commitment texts — so the boundary test is exact (19 × 600 + 581 + 19 = 12 000 passes, one char more is refused)"
  - "Commitments travel as their texts only (no done flag, no ids): data minimisation (D-13); the last session's list is the one the Pauta shows (appointments.service._latest, as the plan's key_link names)"
  - "The crisis pre-check reads title + full body of every selected note (crisis_answer), not only the 600-char excerpt the provider receives: a crisis note is a crisis note wherever the signal sits — consistent with only_calm() for related notes"
  - "Task 2's RED run was green on first execution: Task 1's GREEN necessarily shipped the pipeline and canned_opening (its own acceptance criteria require it), so Task 2 added no production line — reported as found, with a sensitivity check that the rows are not vacuous"

patterns-established:
  - "Authored-output rows are shared data: REFUSED_ROWS (task × misbehaviour) and RECOVERED_ROWS drive one parametrized test each; a future task adds one entry to MISBEHAVIOURS_BY_TASK / VALID_BY_TASK"
  - "Fake outputs are pure functions of the prompt data (canned_opening from the tags of the first three notes), so the e2e can assert 'the textarea changed and the notes did not' deterministically"

requirements-completed: [SHR-02, AIS-04, PRV-05]

coverage:
  - id: D1
    description: "The opening task in the five registries: strict schema {crisis, opening}, PT-BR instruction, _validate_opening (blank → ≤ 400 → crisis → prescriptive / diagnostic / coaching / chatty), 300 output tokens"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "backend/tests/test_ai_opening.py#test_opening_output_schema_is_strict_with_both_fields_required"
        status: pass
      - kind: unit
        ref: "backend/tests/test_ai_opening.py#test_validate_opening_rules"
        status: pass
      - kind: unit
        ref: "backend/tests/test_ai_guardrails.py#test_output_schema_never_sends_length_keywords_everything_required (parametrized over OUTPUT_MODELS, 94 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "POST /api/ai/share/opening behind the consent door: 200 {opening} of 2–3 first-person lines, 403 ai_consent_required with zero provider calls, 404 unknown id, 422 request validation"
    requirement: SHR-02
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_opening_returns_two_or_three_first_person_lines_from_the_selected_notes"
        status: pass
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_opening_without_consent_is_403_with_zero_provider_calls"
        status: pass
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_opening_answers_404_for_an_unknown_or_foreign_id, #test_opening_request_shape_is_validated"
        status: pass
    human_judgment: false
  - id: D3
    description: "Input caps (≤ 40 notes → too_many_notes, ≤ 12 000 chars → ai_input_too_large), commitments only when asked, originals never in the prompt, ≤ 600-char excerpts, nothing written"
    requirement: SHR-02
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_opening_caps_the_selection_at_forty_notes, #test_opening_input_cap_is_twelve_thousand_chars, #test_opening_includes_commitments_only_when_asked, #test_opening_prompt_never_carries_the_raw_transcript_or_the_original_body, #test_opening_excerpt_is_capped_at_six_hundred_chars, #test_opening_writes_nothing"
        status: pass
    human_judgment: false
  - id: D4
    description: "The Phase 4 layers on the opening: crisis pre-check with zero provider calls, one stricter retry then 422 ai_output_refused without model text, provider error 503, log line with task / provider / model / elapsed_ms / outcome only"
    requirement: AIS-04
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_guardrails_adversarial.py#test_misbehaving_output_is_refused_after_exactly_one_stricter_retry[opening-*], #test_one_refusal_then_a_valid_output_passes[opening], #test_opening_crisis_note_among_calm_notes_answers_the_block_with_zero_calls, #test_opening_too_long_or_blank_is_refused, #test_opening_logs_carry_task_provider_model_and_outcome_only (48 passed)"
        status: pass
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_opening_crisis_note_among_calm_notes_answers_the_block_with_zero_calls, #test_opening_provider_error_is_503_without_content, #test_opening_log_line_carries_task_provider_model_and_outcome_only"
        status: pass
    human_judgment: false
  - id: D5
    description: "GET /api/ai/status reports the configured STT model (stt.model) from the server"
    requirement: PRV-05
    verification:
      - kind: integration
        ref: "backend/tests/test_ai_opening.py#test_status_reports_the_configured_stt_model"
        status: pass
    human_judgment: false

duration: 95min
completed: 2026-12-26
status: complete
---

# Phase 5: Selective Sharing & Privacy — Plan 05-02 (`✦ Sintetizar abertura` backend) Summary

**The `opening` task as one more entry in the five Phase 4 registries, `POST /api/ai/share/opening` that reads the selected notes server-side, crisis-checks every one before anything else and answers 2–3 first-person lines as preview text — plus `stt.model` in the transparency status.**

## Performance

- **Duration:** ≈ 95 min (about 45 of them waiting out environment kills and retries — see Deviations)
- **Started:** 2026-12-26T19:45Z (first recorded command)
- **Completed:** 2026-12-26T21:10Z
- **Tasks:** 3
- **Files modified:** 8 (1 created, 7 modified) + this SUMMARY

## Accomplishments

- `OpeningOutput` / `OpeningRequest` / `OpeningResponse`, `OUTPUT_MODELS["opening"]`, `OUTPUT_TOKENS["opening"] = 300`, `TASK_INSTRUCTIONS["opening"]` (PT-BR), `_validate_opening` with `MAX_OPENING_CHARS = 400`, `canned_opening` — the five registrations (`grep -n '"opening"'` hits `schemas.py:172`, `prompts.py:78`, `guardrails.py:299`, `service.py:90`, `fake_provider.py:124`).
- `service.synthesize_opening(settings, db, user, payload)`: `too_many_notes` above `MAX_OPENING_NOTES = 40` → `owned_note` per id (404) → `crisis_answer` on every selected note → `data = {"notes": [{title, tags, excerpt: body[:600]}], "commitments": [...]}` → `ai_input_too_large` above `MAX_OPENING_INPUT_CHARS = 12000` → `run_task(task="opening")`. Nothing is written.
- `POST /api/ai/share/opening` under `require_ai_consent`, `response_model=CrisisResponse | OpeningResponse`.
- `SttState.model: str` filled in `build_status` from `get_provider(settings).model`.
- The adversarial suite's misbehaviour and recovery rows are now **shared and parametrized over questions, ✦ Reescrever and the opening** (`REFUSED_ROWS`: 11 cases; `RECOVERED_ROWS`: 3), so the contract is asserted once.
- No new package (**D-11 informational checkpoint: `05-RESEARCH.md` § 3 lists none and none was installed**).

## TDD evidence (RED → GREEN → REFACTOR)

No commits were made in this plan: the hard overrides replace the commit protocol (the orchestrator commits after the wave), so the RED → GREEN record lives here.

### Task 1 — the `opening` task in the five registries + the service function

**RED** — `cd backend && .venv/bin/pytest tests/test_ai_opening.py -q` → exit **1**, **16 failed** (every test, each on the planned behaviour):

```
FAILED tests/test_ai_opening.py::test_opening_returns_two_or_three_first_person_lines_from_the_selected_notes
FAILED tests/test_ai_opening.py::test_opening_without_consent_is_403_with_zero_provider_calls
FAILED tests/test_ai_opening.py::test_opening_answers_404_for_an_unknown_or_foreign_id
FAILED tests/test_ai_opening.py::test_opening_request_shape_is_validated - As...
FAILED tests/test_ai_opening.py::test_opening_caps_the_selection_at_forty_notes
FAILED tests/test_ai_opening.py::test_opening_input_cap_is_twelve_thousand_chars
FAILED tests/test_ai_opening.py::test_opening_includes_commitments_only_when_asked
FAILED tests/test_ai_opening.py::test_opening_prompt_never_carries_the_raw_transcript_or_the_original_body
FAILED tests/test_ai_opening.py::test_opening_excerpt_is_capped_at_six_hundred_chars
FAILED tests/test_ai_opening.py::test_opening_output_schema_is_strict_with_both_fields_required
FAILED tests/test_ai_opening.py::test_validate_opening_rules - KeyError: 'ope...
FAILED tests/test_ai_opening.py::test_opening_crisis_note_among_calm_notes_answers_the_block_with_zero_calls
FAILED tests/test_ai_opening.py::test_opening_writes_nothing - assert 404 == 200
FAILED tests/test_ai_opening.py::test_opening_provider_error_is_503_without_content
FAILED tests/test_ai_opening.py::test_opening_log_line_carries_task_provider_model_and_outcome_only
FAILED tests/test_ai_opening.py::test_status_reports_the_configured_stt_model
```

The reasons, verbatim: `E AssertionError: {"detail":"Not Found"}` / `E assert 404 == 200` / `E assert (404 == 403)` / `E assert 404 == 422` / `E assert (404 == 503)` (no route); `E KeyError: 'opening'` at `app/ai/schemas.py:206` and `app/ai/guardrails.py:295` (no registry entry); `E AttributeError: module 'app.ai.service' has no attribute 'MAX_OPENING_NOTES'` / `'MAX_OPENING_INPUT_CHARS'`; and for the status `E Right contains 1 more item: E {'model': 'whisper-large-v3-turbo'}` (the field did not exist). Semantic check: the target tests executed and failed on their assertions for the intended reasons — no import, collection or fixture faults.

**GREEN** — minimum code in the five modules + the fake. First run after the implementation: **13 passed, 3 failed** — the three were seed mistakes in the tests, not the code: `POST /api/notes` has no `title` field (it is derived from the body's first line; only `PATCH` sets it), so three seeds had silently ignored `title=`. Corrected the seeds (titles set with `PATCH`, the derived title read from the create response; no assertion weakened) → `................  [100%]`, exit **0**.

**REFACTOR** — the excerpt cap is the named constant `OPENING_EXCERPT_CHARS` in the limits block (as landed); the crisis pre-check reuses the existing `crisis_answer()` helper instead of a second copy of the `group_themes` pattern. Still green: `16 passed, 2 warnings in 30.00s`; the exact command exit **0**.

Second gate — `cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app`:

```
All checks passed!
95 files already formatted
Success: no issues found in 62 source files
gate exit: 0
```

(A first attempt of this gate reported `1 file would be reformatted` — `app/share/service.py`, the sibling plan 05-01's in-progress file, outside this boundary and not touched; the sibling formatted it and the gate passed as quoted. Eight `E501` lines of mine found by the first `ruff check` were fixed before that.)

### Task 2 — fake provider + adversarial rows for `opening`

**RED** — `cd backend && .venv/bin/pytest tests/test_ai_guardrails_adversarial.py tests/test_ai_opening.py tests/test_ai_guardrails.py -q`: a first attempt was SIGTERM'd by the environment after 53 tests (exit 143, 0 failures — Deviation 2); the retry completed: exit **0**, **158 passed**, 0 failed.

**This RED was green on first execution.** Per the TDD contract that is a stop-and-inspect signal; the finding: the plan's own structure. Task 1's acceptance criteria already require `canned_opening`, and its GREEN shipped the route, the validator and the crisis pre-check, so the rows were satisfied before Task 2 wrote a line. The rows are not vacuous — checked without touching any file:

```
chatty vs AUTHORED families -> chatty
chatty vs BEHAVIOURAL only  -> None (a rewrite-style validator would let it through: the row pins the authored set)
canned_opening, 4 notes     -> 'Essa semana pensei em A e B e C.'
401 > MAX_OPENING_CHARS     -> True (cap 400)
```

**GREEN** — no production line: `canned_opening` was already in `CANNED_OUTPUTS` (Task 1) and no validator fix was revealed by the rows. The adversarial file carries the words the acceptance names: `opening` (49), `tente` (1), `você tem` (2), `meta da semana` (4).

**REFACTOR** — the adversarial rows now share a parametrized helper with the rewrite rows: `MISBEHAVIOURS_BY_TASK` / `VALID_BY_TASK` feed `REFUSED_ROWS` (11 cases) and `RECOVERED_ROWS` (3), asserted by `_assert_refused_after_one_stricter_retry` / `_assert_recovered_after_one_retry`; the questions-only and rewrite-only twins were folded into them (coverage kept or stronger: every refused row now also checks the note was not written). The first refactored run caught a regression of mine — `.............FFF`: the recovered helper compared the response with the scripted payload including `crisis`, which the route never echoes. Fixed (`{k: v for k, v in valid.items() if k != "crisis"}`), proven in isolation (`3 passed, 45 deselected in 6.67s`), then `tests/test_ai_guardrails_adversarial.py` → **48 passed**; `tests/test_ai_guardrails.py` → **94 passed**; `tests/test_ai_opening.py` → **16 passed**.

First gate (exact command): exit **0**, **158 passed**, `[100%]` (20:31:19Z → 20:33:35Z).

Second gate — `cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads`: the monolithic `pytest -q` was **SIGTERM'd twice** (attempt 1 at ~65 % after 8 min, attempt 2 at ~3 %). The same full suite, run as short chunks with JUnit per test (a transparent runner at `/tmp/opencode/p5-exec/05-02/chunk_runner.py`; no test changed), completed with zero kills:

```
=== FULL SUITE (chunked) ===
collected 463 | passed 455 | failed 7 | skipped 1 | sigterm retries 0 | 14.2 min
FAILED tests.test_ai_consent::test_migration_0005_round_trip :: AssertionError: assert '0007_shares' == '0006_note_original_body'
FAILED tests.test_ai_consent::test_status_reports_the_stt_provider_too :: AssertionError: assert {'provider': ...'local': True} == {'provider': ...'local': True}
FAILED tests.test_ai_consent::test_status_without_consent :: AssertionError: assert {'provider': ...local': False} == {'provider': ...local': False}
FAILED tests.test_ai_rewrite::test_migration_0006_round_trip :: AssertionError: assert '0007_shares' == '0006_note_original_body'
FAILED tests.test_ai_rewrite::test_single_alembic_head_is_0006 :: AssertionError: assert ['0007_shares'] == ['0006_note_original_body']
FAILED tests.test_db_encryption::test_alembic_migrates_an_empty_encrypted_file :: AssertionError: assert '0007_shares' == '0006_note_original_body'
FAILED tests.test_llm_providers::test_fake_provider_returns_canned_outputs_per_task_and_records_calls :: AssertionError: assert {'connections...rewrite', ...} == {'connections..., 'tags', ...}
SKIPPED tests.test_stt_convert::test_real_conversion_of_a_wav_to_flac
```

All 7 are in test files outside this plan's boundary — 3 caused by this plan's prescribed additive deliverable (Deviation 1), 4 by the sibling's new head (Deviation 3). The rest of the chain, run individually, is green:

```
All checks passed!
95 files already formatted
Success: no issues found in 62 source files
0007_shares (head)
```

### Task 3 — SUMMARY and the contract for plan 05-06

This document. Final verify, verbatim.

## Deviations from Plan

**1. [Rule 3 — blocking; NOT auto-fixed because hard override 2 (FILE BOUNDARY) forbids it] The full-suite gate cannot pass on the prescribed deliverable.** Found during: Task 2 (second gate) and confirmed by the Task 3 verify. Issue: three pre-existing tests outside `<files_boundary>` pin the pre-Phase-5 *exact* shapes that the plan's own must_haves extend — `SttState.model` ("additive, every Phase 4 caller ignores the extra field" was true of the callers, not of these assertions) and `CANNED_OUTPUTS["opening"]`. Exact output:

```
FAILED tests/test_ai_consent.py::test_status_without_consent - AssertionError...
E         Left contains 1 more item:
E         {'model': 'whisper-large-v3-turbo'}
tests/test_ai_consent.py:179: AssertionError
FAILED tests/test_ai_consent.py::test_status_reports_the_stt_provider_too - A...
E                 Left contains 1 more item:
E                 {'model': 'fake-pt-BR'}
tests/test_ai_consent.py:196: AssertionError
FAILED tests/test_llm_providers.py::test_fake_provider_returns_canned_outputs_per_task_and_records_calls
E         Extra items in the left set:
E         'opening'
tests/test_llm_providers.py:353: AssertionError
```

Fix proposed for the orchestrator (three one-line test edits, no production change): `tests/test_ai_consent.py:179` → `{"provider": "groq", "model": "whisper-large-v3-turbo", "local": False}`; `:196` → `{"provider": "fake", "model": "fake-pt-BR", "local": True}`; `tests/test_llm_providers.py:353-361` → add `"opening"` to the set literal. The new behaviour itself is covered by this plan's own tests (`test_ai_opening.py::test_status_reports_the_configured_stt_model`).

**Resolution (orchestrator, after the executor returned — approved deviation, plan gap):** the plan's `SttState.model` contract (added at plan-check) did not list the three Phase 4 assertions that pin the exact status shapes. The orchestrator applied exactly the three one-line edits proposed above: `tests/test_ai_consent.py:180` → `{"provider": "groq", "model": "whisper-large-v3-turbo", "local": False}`, `:197` → `{"provider": "fake", "model": "fake-pt-BR", "local": True}`, and `"opening"` added to the expected `CANNED_OUTPUTS` set in `tests/test_llm_providers.py`. No production change. Full backend suite on the quiet box: **462 passed, 1 skipped, 0 failed**; `ruff check`, `ruff format --check`, `mypy app` green; `alembic heads` → `0007_shares (head)`.

**2. [Environment — overrides 4 / 5] Long tool processes are SIGTERM'd (exit 143) under contention.** The container runs three executor agents under a 2 GiB cgroup sitting at its ceiling (`memory.max` hit 214 k times, swap 1.9 / 2.0 GiB); `pytest` / `mypy` processes were killed after 6 s – 8 min, irregularly, while short runs survived. Observed: the monolithic `pytest -q` 4 times, `mypy app` 4 times, a 53-test run, a 7-, a 43- and a 4-test run. Handled per override 4 (30 s waits, bounded retries): every gate eventually completed or was completed by the chunked equivalent; the final Task 3 `pytest -q` ran to `[100%]` with no kill. Nothing in this plan's code is involved. The sibling 05-01's executor hit the same wall (it runs its suite in chunks of 40).

**3. [Outside this plan — sibling 05-01, reported for attribution]** Four full-suite failures come from the new Alembic head `0007_shares` (sibling 05-01's migration, already in the shared tree): `test_ai_rewrite.py::test_single_alembic_head_is_0006`, `::test_migration_0006_round_trip`, `test_ai_consent.py::test_migration_0005_round_trip`, `test_db_encryption.py::test_alembic_migrates_an_empty_encrypted_file` — `assert ['0007_shares'] == ['0006_note_original_body']`. Those files are outside both plans' boundaries; none was touched. This plan adds no migration (`alembic heads` → `0007_shares (head)`).

**4. [Plan inconsistency, resolved toward the RED spec and the edge coverage]** 41 ids answer `{"detail": "too_many_notes"}` from the service (the `OrganizeRequest` precedent: a cap answers a code, not a validation list), so `OpeningRequest.note_ids = Field(min_length=1)` and `MAX_OPENING_NOTES` lives in the service. The GREEN text's `Field(…, max_length=40)` would have answered Pydantic's generic `too_long` list instead, which the RED spec and the edge coverage ("41 ids answer 422 `too_many_notes`") rule out.

**5. [Test data — the acceptance word `tente`]** The must_haves name the prescriptive row `tente respirar`; the RED literal was "Você deve tentar respirar fundo antes de agir." The scripted opening now reads "Você deve tentar respirar fundo antes de agir, então tente descansar …" — both the plan's phrase and `tente`, refused as `prescriptive`.

**6. [Decision — data shape]** Commitments are sent to the provider as their texts only (no `done` flag, no ids), read through `appointments.service._latest` exactly as the plan's key_link names ("_latest commitments when include_commitments").

---

**Total deviations:** 1 blocking and reported (not auto-fixable under the boundary), 1 environmental, 1 sibling attribution, 1 plan inconsistency resolved, 1 test-datum alignment, 1 decision. **Impact on plan:** the deliverable is complete and every one of this plan's own tests is green (16 + 48 + 94); the full-suite gate stays red only until the three stale assertions in out-of-boundary files are updated (and the sibling's head assertions by whoever owns them).

## Issues Encountered

- Three RED tests initially seeded notes with a `title=` key that `POST /api/notes` ignores (the title is the body's first line). Found in the first GREEN run (13 passed, 3 failed), fixed in the seeds only.
- A REFACTOR regression in the shared "recovered" helper (the response compared with the payload including `crisis`) — caught by the suite on a run that was later SIGTERM'd (`…FFF`), fixed and re-proven.
- `ruff check` found eight over-long lines of mine (E501) on the first lint run; fixed.

## Known Stubs

None.

## User Setup Required

None — no external service configuration required (the route uses the provider already configured for Phase 4; no new env key).

## Hand-off contract (for plans 05-03, 05-06, 05-07, 05-08)

All routes need the session cookie; mutations go through the Origin check; `Cache-Control: no-store` comes from the middleware.

| Route | Request | 200 | Errors |
|---|---|---|---|
| `POST /api/ai/share/opening` | `{note_ids: int[1..], include_commitments?: boolean = false}` (`extra="forbid"`) | `{opening: string}` — 2–3 lines separated by `\n`, first person, each line ending with `.`, ≤ 400 chars, stripped | 401, 403 `ai_consent_required`, 404 `note not found` (any unknown or foreign id, nothing sent), 422 `too_many_notes` (> 40 ids), 422 `ai_input_too_large` (> 12 000 chars of excerpts + commitments), 422 validation (`note_ids: []`, extra key, non-int id), 422 `ai_output_refused` (no model text in the body), 503 `ai_unavailable` |
| `GET /api/ai/status` | — | `{provider, model, local, zdr, consent: {given, at}, stt: {provider, model, local}, calls?}` — **`stt.model` is new** (the configured STT model, e.g. `whisper-large-v3-turbo` for groq, `fake-pt-BR` for the fake) | 401 |

- **Crisis variant:** HTTP 200 `{"crisis": true}` and no other key, **zero provider calls**, when any selected note's title or body carries a self-harm signal (or a commitment text does) — the CVV block, exactly as on every Phase 4 route. The deterministic share is never blocked by it (D-02: the user decides what to share).
- **Nothing is stored.** The opening is preview text; the share snapshot keeps whatever the user keeps in the `intro` field when it creates a link. The note rows and every table are untouched (`test_opening_writes_nothing`).
- **What the provider receives** (after the `\n\nDADOS:\n` marker): `{"notes": [{"title", "tags", "excerpt": body[:600]}], "commitments": ["text", …]}` — in the order the ids were sent; never `raw_transcript`, `original_body`, audio, `ai_questions` or any id. With `include_commitments: false` the list is `[]`.
- **Caps:** `MAX_OPENING_NOTES = 40`, `OPENING_EXCERPT_CHARS = 600`, `MAX_OPENING_INPUT_CHARS = 12000` (measured on the newline-joined excerpts + commitment texts), `MAX_OPENING_CHARS = 400` (the output), `OUTPUT_TOKENS["opening"] = 300`.
- **The fake provider** (`LLM_PROVIDER=fake`): `canned_opening(data)` → `{"crisis": false, "opening": "Essa semana pensei em {tags}.\nQuero levar isso para a sessão."}` where `{tags}` joins the distinct tags of the **first three** notes with `" e "` (`"o que aconteceu"` when none) — always two lines, so the e2e can assert "the textarea changed and the notes did not" and `aiCalls` grows by exactly one. Crisis seed for the e2e: any selected note containing *"Estou pensando em me matar"* (title or body).
- **Validator:** blank → `too_long` (> 400) → crisis → `prescriptive` / `diagnostic` / `coaching` / `chatty` (the authored set — the opening is written for the patient, so it may not converse either); no content-ratio rule. One stricter retry, then 422.
- **Log line:** `ai task=opening provider=… model=… elapsed_ms=… outcome=ok|crisis|refused|error [refused_reason=…]` — never a prompt, an opening or a note text (asserted with caplog).
- **For 05-06** (the ✦ button): wire `synthesizeOpening(ids, includeCommitments)` through `useAiAction` + `ConsentGate` + `CrisisBlock` + `AiActionStatus`; the five outcomes are `ok` → fill the textarea with the 2–3 lines (editable), `crisis`, `refused`, `error`, `consent` (403). **For 05-07:** read the transcription model from `status.stt.model`, never from a client literal. **For 05-03:** `aiStatusSchema.stt` requires `model` — the server now sends it.

## Pinned package list (D-11)

**None new.** No npm or PyPI package was added or installed (`05-RESEARCH.md` § 3): the task is one entry in the existing registries, stdlib `zip`/`str` only.

## Final verify (Task 3, verbatim)

`cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app`

```
F..FF................................................................... [ 15%]
........................................................................ [ 31%]
...............................................FF....................... [ 46%]
............................................F........................... [ 62%]
...F.................................................................... [ 77%]
.............................................s.......................... [ 93%]
...............................                                          [100%]
FAILED tests/test_ai_consent.py::test_migration_0005_round_trip - AssertionEr...
FAILED tests/test_ai_consent.py::test_status_without_consent - AssertionError...
FAILED tests/test_ai_consent.py::test_status_reports_the_stt_provider_too - A...
FAILED tests/test_ai_rewrite.py::test_migration_0006_round_trip - AssertionEr...
FAILED tests/test_ai_rewrite.py::test_single_alembic_head_is_0006 - Assertion...
FAILED tests/test_db_encryption.py::test_alembic_migrates_an_empty_encrypted_file
FAILED tests/test_llm_providers.py::test_fake_provider_returns_canned_outputs_per_task_and_records_calls
attempt 1: chain exit 1 (21:09:46Z)
```

463 collected: **455 passed, 7 failed, 1 skipped** (the 7 of Deviations 1 and 3; none in this plan's files). The chain stopped at pytest's exit, so the remaining parts were run on their own, same tree:

```
All checks passed!
95 files already formatted
Success: no issues found in 62 source files
```

## Self-Check: PASSED

- `backend/tests/test_ai_opening.py` — FOUND (16 passed)
- `backend/app/ai/{schemas,prompts,guardrails,service,router}.py`, `backend/app/llm/fake_provider.py` — modified, registered (`grep -n '"opening"'` shows the five)
- `backend/tests/test_ai_guardrails_adversarial.py` — modified (48 passed; `"opening"` is in `CANNED_OUTPUTS`)
- No git write command was run; no file outside `<files_boundary>` was modified; no new package.

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-26*
