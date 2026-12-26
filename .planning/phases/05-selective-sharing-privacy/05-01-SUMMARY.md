---
phase: 05-selective-sharing-privacy
plan: 01
wave: 1
depends_on: []
requirements: [SHR-01, SHR-02, SHR-03, SHR-04]
autonomous: true
subsystem: api
tags: [fastapi, pydantic, sqlalchemy, alembic, sqlite, sqlcipher, secrets, sha256, pytest, sharing, snapshot, lgpd]

requires:
  - phase: 04-contained-ai
    provides: "backend at main 215eb1e with Alembic head 0006_note_original_body, auth.sessions.hash_token, notes.service.as_utc / to_read, appointments.service._latest, tags.service.display_tag_name, the Origin check and the no-store middleware, the client / db_session / raw_engine fixtures"
provides:
  - "Migration 0007_shares (down_revision 0006_note_original_body): table shares (id, user_id FK users.id ON DELETE CASCADE, token_hash TEXT UNIQUE NOT NULL, mode VARCHAR(16) NOT NULL, label VARCHAR(40) NULL, snapshot TEXT NOT NULL, note_count INTEGER NOT NULL, created_at NOT NULL, expires_at / used_at / revoked_at NULL, CHECK mode IN ('hours24','single_use') AS ck_shares_mode); plain CREATE TABLE, DROP TABLE on downgrade; round-trip and CHECK-enforcement tested; alembic heads -> 0007_shares (head)"
  - "app.models.Share (the columns above, naive-UTC timestamps through _utcnow) and User.shares"
  - "config.Settings.public_base_url (default ''), share_rate_limit_per_minute (default 30) and the share_base_url property (public_base_url.rstrip('/') or app_origin)"
  - "app/share/documents.py: SharePayload (note_ids 1.., include_commitments, label <= 40, intro <= 600, extra keys refused), ShareNote, ShareDocument (extra=forbid), build_document(db, user, payload, *, today=None), to_text(document), format_short_date(iso), MAX_SHARE_NOTES = 40"
  - "app/share/service.py: MODES, ShareState, CreateShareRequest, ShareCreated, ShareListed, create_share(db, user, request, base_url), list_shares (7-day prune), revoke_share, resolve(db, token) -> (share, state) | None, consume(db, share) -> bool, _state_of(share, now)"
  - "app/share/router.py: POST /api/shares/preview, POST /api/shares (201), GET /api/shares, DELETE /api/shares/{share_id} (204) under current_user"
  - "app/privacy/{__init__,router}.py: the empty /api/data scaffold (current_user dependency, no route) included in main.py so 05-05 adds the privacy routes without touching main.py"
  - "backend/tests/test_shares.py: 24 tests (migration, model, settings, 9 document tests, 12 service / API tests incl. the frozen-snapshot, prune, state-machine, consume-once and scaffold rows)"
affects: [05-selective-sharing-privacy/05-03, 05-selective-sharing-privacy/05-04, 05-selective-sharing-privacy/05-05, 05-selective-sharing-privacy/05-06, 05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-02]
actuals:
  tokens: 14158   # chars/4 over the files actually changed (new files + added/removed lines of the 3 modified ones)
  tasks: 4
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1) — the changes sit uncommitted in the working tree

tech-stack:
  added: []
  patterns:
    - "Opaque token, hash at rest (the sessions.hash_token pattern): secrets.token_urlsafe(32) -> 256 bits / 43 URL-safe chars, only hashlib.sha256 hex stored in a UNIQUE column, lookup by hash, state evaluated in Python on the loaded row"
    - "Frozen snapshot: the link stores ShareDocument.model_dump_json() at creation and is never re-read from notes; the public page (05-04) reads Share.snapshot only"
    - "Plain-string error codes from the service (HTTPException 422 'unknown_note' / 'too_many_notes' / 'invalid_mode') so the client maps detail to PT-BR copy — like ai_input_too_large in Phase 4"
    - "Guarded single-use write: update(Share).where(Share.id == id, Share.used_at.is_(None)).values(used_at=now), rowcount == 1 (two tabs cannot both read)"
    - "Naive UTC in storage, aware UTC on the wire (as_utc) — every share timestamp answers '…Z'"
    - "One owner per wave for main.py: the privacy scaffold is mounted by 05-01, filled by 05-05; the public /s/ router slot is marked for 05-04"

key-files:
  created:
    - backend/alembic/versions/0007_shares.py
    - backend/app/share/__init__.py
    - backend/app/share/documents.py
    - backend/app/share/service.py
    - backend/app/share/router.py
    - backend/app/privacy/__init__.py
    - backend/app/privacy/router.py
    - backend/tests/test_shares.py
  modified:
    - backend/app/config.py
    - backend/app/models.py
    - backend/app/main.py

key-decisions:
  - "The two caps and the mode are checked by the service with plain-string 422 codes (too_many_notes, invalid_mode) instead of Pydantic constraints: the plan's must_haves require detail == 'too_many_notes' / 'invalid_mode', which a Pydantic max_length / Literal cannot answer (it answers a validation list)"
  - "CreateShareRequest, ShareCreated and ShareListed live in service.py and the router imports them: the plan placed CreateShareRequest in router.py, but create_share() must type its request, and router -> service -> router would be a circular import"
  - "A repeated note id is one note (order kept, first occurrence); the 40-id cap counts the raw list"
  - "label and intro are whitespace-stripped in the builder; text renders the title and the byline as one header block, then the opening note, each note as title + body, then 'Combinados da semana:' with '- ' bullets — no per-note dates in text (they are in the JSON and on the public page)"
  - "subtitle dates with the server's UTC calendar date (today is injectable for tests): between 21:00 and 24:00 Brasília time it shows the next day — flagged for 05-06 / 05-04, which can render the eyebrow from the client clock"
  - "Pruning is exactly what the plan states: revoked or expired for more than 7 days. A consumed single_use link (expires_at NULL) stays listed until revoked — flagged for 05-07"
  - "consume() is the blind guarded UPDATE the plan specifies; the public route (05-04) decides — it must call it only for a single_use link in the active state, never for hours24"
  - "_latest (private) is imported from appointments.service as the plan's key_link names it; a public wrapper could not be added because appointments/service.py is outside this plan's boundary"

patterns-established:
  - "Share document = preview = snapshot: POST /api/shares/preview and POST /api/shares both call build_document(); a test asserts the stored snapshot JSON equals the preview answer"
  - "Nothing sensitive in logs: share_created / share_revoked carry id, mode and counts only; a test asserts the token is absent from caplog"
  - "Originals never read: documents.py copies title / body / occurred_at / tag names only — grep for raw_transcript / original_body in app/share/documents.py prints nothing"

requirements-completed: [SHR-01, SHR-02, SHR-03, SHR-04]
files_modified:
  - backend/app/config.py
  - backend/app/models.py
  - backend/alembic/versions/0007_shares.py
  - backend/app/share/__init__.py
  - backend/app/share/documents.py
  - backend/app/share/service.py
  - backend/app/share/router.py
  - backend/app/privacy/__init__.py
  - backend/app/privacy/router.py
  - backend/app/main.py
  - backend/tests/test_shares.py
  - .planning/phases/05-selective-sharing-privacy/05-01-SUMMARY.md

coverage:
  - id: D1
    description: "Migration 0007_shares, the Share model and the two settings (public_base_url / share_rate_limit_per_minute / share_base_url)"
    requirement: SHR-03
    verification:
      - kind: unit
        ref: "backend/tests/test_shares.py#test_migration_0007_round_trip (columns, UNIQUE token_hash, FK ON DELETE CASCADE, CHECK enforced by the engine, downgrade to 0006, upgrade back to 0007, single head)"
        status: pass
      - kind: unit
        ref: "backend/tests/test_shares.py#test_migration_0007_model_maps_the_table"
        status: pass
      - kind: unit
        ref: "backend/tests/test_shares.py#test_settings_defaults"
        status: pass
      - kind: other
        ref: "cd backend && .venv/bin/alembic heads -> 0007_shares (head)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The deterministic document builder behind POST /api/shares/preview (order, originals excluded, commitments toggle, PT-BR dates, text, caps)"
    requirement: SHR-02
    verification:
      - kind: integration
        ref: "backend/tests/test_shares.py#test_document_has_exactly_the_selected_notes_in_order, #test_document_never_carries_raw_original_audio_or_questions, #test_document_includes_commitments_only_when_asked, #test_document_dates_are_pt_br_short, #test_document_text_rendering, #test_document_label_and_intro_caps, #test_document_payload_refuses_empty_ids_and_unknown_keys, #test_document_subtitle_uses_today, #test_document_short_date_covers_the_twelve_months (9 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Share service and /api/shares: create (hashed 256-bit token, absolute url, two modes), list with pruning, idempotent revoke, resolve state machine, consume exactly once, frozen snapshot"
    requirement: SHR-04
    verification:
      - kind: integration
        ref: "backend/tests/test_shares.py#test_create_share_answers_the_absolute_url_and_stores_only_the_hash, #test_create_share_modes, #test_preview_never_writes_a_row_and_the_link_freezes_that_document, #test_list_shares_newest_first_without_the_token, #test_revoke_is_idempotent_and_scoped, #test_share_routes_require_a_session_and_pass_the_origin_check, #test_list_prunes_rows_dead_for_more_than_seven_days, #test_resolve_state_machine, #test_consume_exactly_once, #test_snapshot_survives_note_edit_and_delete, #test_unknown_foreign_and_too_many_notes_answer_422 (11 tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The empty /api/data privacy scaffold included in main.py (404, not 500)"
    verification:
      - kind: integration
        ref: "backend/tests/test_shares.py#test_privacy_scaffold_answers_404_not_500"
        status: pass
    human_judgment: false
  - id: D5
    description: "Plan-level verification: cd backend && .venv/bin/pytest -q green (previous suite + test_shares.py), ruff, ruff format --check, mypy, alembic heads"
    verification:
      - kind: other
        ref: "whole backend suite, 463 tests run as disjoint chunks of the same collection (single invocations were SIGTERM'd by the environment): 455 passed, 7 failed, 1 skipped — 4 stale head pins in tests outside this plan's boundary, 3 rows of sibling plan 05-02 in flux"
        status: fail
      - kind: other
        ref: "scratch copy = git HEAD + this plan's 11 files + the 4 pin bumps: 434 passed, 1 skipped, 0 failed (435 tests)"
        status: pass
    human_judgment: true
    rationale: "The binding full-suite gate is red only on four pre-existing assertions that pin the Alembic head to 0006 (files outside <files_boundary>, not modified per the hard overrides); the orchestrator must apply the four one-line bumps listed under 'Gate status' and re-run before this plan is re-summarized as complete."

duration: 85min
completed: 2026-12-26
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-01 (backend) Summary

**Deterministic share document built from note ids (originals excluded), frozen `shares` snapshot behind a hashed 256-bit token (migration `0007_shares`), `hours24` / `single_use` links with the exact state machine and guarded single-use consume, the pruning list and the idempotent revoke behind `/api/shares` — and the empty `/api/data` privacy scaffold mounted in `main.py`.**

## ⚠ Gate status — read first (one-step resolution)

All four tasks are executed and every test of this plan is green (`test_shares.py`: **24 passed**), as are `ruff check app tests`, `ruff format --check app tests`, `mypy app` and `alembic heads` in the real tree. The **binding full-suite gate is red**, and `status: halted` says so:

- **4 failures are a direct, unavoidable consequence of this plan's deliverable** — four pre-existing assertions pin the Alembic head to `0006_note_original_body`, and they live in three files **outside `<files_boundary>`**, so they were **not modified** (hard override 2) and are **reported** instead (hard override 5). Each answers `AssertionError: assert '0007_shares' == '0006_note_original_body'`:
  1. `backend/tests/test_db_encryption.py:110` — `assert head == "0006_note_original_body"` → `"0007_shares"`.
  2. `backend/tests/test_ai_rewrite.py:245-247` — after `command.upgrade(cfg, "head")`: `== (PHASE_4B_HEAD)` → a `PHASE_5_HEAD = "0007_shares"` constant.
  3. `backend/tests/test_ai_rewrite.py:258` — `assert list(script.get_heads()) == [PHASE_4B_HEAD]` → `[PHASE_5_HEAD]` (and the test name `test_single_alembic_head_is_0006` may follow).
  4. `backend/tests/test_ai_consent.py:131-133` — after `command.upgrade(cfg, "head")`: `PHASE_4B_HEAD  # head moved on with the 0006 polish` → `PHASE_5_HEAD`.
  The same project precedent applied when 0005 and 0006 landed (those plans bumped the previous head pins). **Proof it is only that:** a scratch copy of `git HEAD` + this plan's 11 files + exactly these four bumps ran the whole suite: **434 passed, 1 skipped, 0 failed (435 tests)**.
- **3 failures belong to sibling plan 05-02's in-progress files** (`app/ai/service.py` now answers `stt.model` in `/api/ai/status`; `app/llm/fake_provider.py`): `test_ai_consent.py::test_status_without_consent`, `::test_status_reports_the_stt_provider_too`, `test_llm_providers.py::test_fake_provider_returns_canned_outputs_per_task_and_records_calls`. Not this plan's files; left untouched.

**Resolution for the orchestrator:** apply the four one-line bumps above (or dispatch it), re-run `cd backend && .venv/bin/pytest -q` once 05-02 is green, and re-summarize this plan as `status: complete`. Nothing else in this plan is pending.

## Performance

- **Duration:** 85 min (≈ 40 min of it lost to the environment's SIGTERM reaper described under Issues Encountered)
- **Started:** 2026-12-26T19:41:06Z
- **Completed:** 2026-12-26T21:06Z
- **Tasks:** 4
- **Files modified:** 12 (8 created incl. this SUMMARY, 3 modified + `test_shares.py`)

## Accomplishments

- Migration `0007_shares` (plain `CREATE TABLE`, `CHECK mode IN ('hours24','single_use')`, `UNIQUE token_hash`, `ON DELETE CASCADE` from `users`) with a working downgrade; `alembic heads` → `0007_shares (head)`.
- `ShareDocument` — exactly what the therapist reads — is built on the server from the note ids only, in the client's order, with the commitments of the last session when asked, PT-BR short dates on the client's calendar day, and one plain-text rendering; no raw transcript, original body, audio flag, AI question or internal id appears in it (asserted with exclusive markers).
- Links: `secrets.token_urlsafe(32)`, only `hash_token()` stored, `{share_base_url}/s/{token}` answered once; `hours24` = `created_at + 24 h`, `single_use` = consumed exactly once through the guarded `UPDATE … WHERE used_at IS NULL`; revoke is idempotent and 404 for a foreign id; the list prunes rows dead for more than 7 days and answers `url: null`.
- Frozen means frozen: a note edited and another deleted after creation leave the stored snapshot byte-identical and the link `active`.
- The `/api/data` privacy scaffold is mounted, so plans 05-04 (public router) and 05-05 (privacy routes) each own `main.py`/the scaffold in their own wave.
- No new package (D-11 informational checkpoint — see Packages).

## TDD evidence (RED → GREEN → REFACTOR)

Every run's full output is kept under `/tmp/opencode/p5-exec/05-01/` (the names below are the log files). Excerpts are verbatim.

### Task 1 — Config keys, `Share` model, migration `0007`

**RED** (`task1-red.log`, `cd backend && .venv/bin/pytest tests/test_shares.py -q -k "migration or settings"`), exit 1 — the three target tests fail for the planned reason, none on collection:

```
FFF                                                                      [100%]
>       assert list(ScriptDirectory.from_config(cfg).get_heads()) == [PHASE_5_HEAD]
E       AssertionError: assert ['0006_note_original_body'] == ['0007_shares']
>       shares = models.Base.metadata.tables["shares"]
E       KeyError: 'shares'
>       assert settings.public_base_url == ""
E                   AttributeError: 'Settings' object has no attribute 'public_base_url'
FAILED tests/test_shares.py::test_migration_0007_round_trip
FAILED tests/test_shares.py::test_migration_0007_model_maps_the_table
FAILED tests/test_shares.py::test_settings_defaults
EXIT=1
```

**GREEN** (`task1-green.log`, same command): `...   [100%]`, `EXIT=0` (supplementary run without the doubled `-q`: `3 passed in 2.99s`). Second gate (`task1-green-heads.log`, `cd backend && .venv/bin/alembic heads`):

```
0007_shares (head)
EXIT=0
```

**REFACTOR:** the timestamps already go through `_utcnow` like every model; nothing changed. ruff / format / mypy clean (`Success: no issues found in 57 source files`).

### Task 2 — The deterministic document builder

**RED, first attempt — INVALID** (the same command as below failed inside my own seed: `assert res.json()["original_body"] == ORIGINAL_BODY` — `original_body` is the note's *whole* previous body, my constant held only its second line). A fixture fault does not authorise GREEN; the seed was corrected and RED re-run.

**RED** (`task2-red.log`, `cd backend && .venv/bin/pytest tests/test_shares.py -q -k document`), exit 1 — 9 failed:

```
FFFFFFFFF                                                                [100%]
E       AssertionError: {"detail":"Not Found"}          (× 7 route tests, at the preview helper's assert res.status_code == 200)
E           AssertionError: {'note_ids': []}             (the payload test: 404 instead of 422)
E       ModuleNotFoundError: No module named 'app.share.documents'   (× 2, inside the test bodies)
FAILED tests/test_shares.py::test_document_has_exactly_the_selected_notes_in_order
FAILED tests/test_shares.py::test_document_never_carries_raw_original_audio_or_questions
FAILED tests/test_shares.py::test_document_includes_commitments_only_when_asked
FAILED tests/test_shares.py::test_document_dates_are_pt_br_short
FAILED tests/test_shares.py::test_document_short_date_covers_the_twelve_months
FAILED tests/test_shares.py::test_document_text_rendering
FAILED tests/test_shares.py::test_document_label_and_intro_caps
FAILED tests/test_shares.py::test_document_payload_refuses_empty_ids_and_unknown_keys
FAILED tests/test_shares.py::test_document_subtitle_uses_today
EXIT=1
```

**GREEN** (`task2-green.log`, same command): `.........   [100%]`, `EXIT=0` (9 dots = 9 passed; the whole file at that point, `cd backend && .venv/bin/pytest tests/test_shares.py`: `12 passed in 12.21s`). One code fix was needed on the way: the first run had 8/9 and failed `test_document_text_rendering` because `to_text` put a blank line between the title and the byline; the test carries the plan's wording ("starts with `Resumo para a sessão`, then `De Anônimo`, blank line…"), so the code was changed, not the test. Second gate (`cd backend && .venv/bin/ruff check app tests && …`): my files clean (`All checks passed!`, `8 files already formatted`, mypy `Success: no issues found in 59 source files`), but the whole-tree `ruff check app tests` stopped on 5 `E501` lines of `tests/test_ai_opening.py` — plan 05-02's file, just created and unformatted; left alone per the boundary rule (it is clean at the end of the plan, see Task 4).

**REFACTOR:** the month table is one tuple constant (`MONTHS`), as planned.

### Task 3 — Share service + `/api/shares`

**RED** (`task3-red.log`, `cd backend && .venv/bin/pytest tests/test_shares.py -q`), exit 1 — the 12 earlier tests pass, the 12 new ones fail:

```
............FFFFFFFFFFFF                                                [100%]
E       AssertionError: {"detail":"Not Found"}              (create / list / prune / snapshot / caps tests)
E       AssertionError: text                                  (test_create_share_modes: 404 instead of 422 for mode "text")
E           AssertionError: assert 404 == 401                 (anonymous GET /api/shares)
E               AssertionError: ('/api/shares', [999999])     (unknown_note test: 404 instead of 422)
E       ModuleNotFoundError: No module named 'app.share.service'   (× 4: revoke, resolve, consume, snapshot)
E       ModuleNotFoundError: No module named 'app.privacy'         (the scaffold test)
FAILED tests/test_shares.py::test_create_share_answers_the_absolute_url_and_stores_only_the_hash
FAILED tests/test_shares.py::test_create_share_modes
FAILED tests/test_shares.py::test_preview_never_writes_a_row_and_the_link_freezes_that_document
FAILED tests/test_shares.py::test_list_shares_newest_first_without_the_token
FAILED tests/test_shares.py::test_revoke_is_idempotent_and_scoped
FAILED tests/test_shares.py::test_share_routes_require_a_session_and_pass_the_origin_check
FAILED tests/test_shares.py::test_list_prunes_rows_dead_for_more_than_seven_days
FAILED tests/test_shares.py::test_resolve_state_machine
FAILED tests/test_shares.py::test_consume_exactly_once
FAILED tests/test_shares.py::test_snapshot_survives_note_edit_and_delete
FAILED tests/test_shares.py::test_unknown_foreign_and_too_many_notes_answer_422
FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500
EXIT=1
```

**GREEN** (`task3-green.log`, same command): `........................   [100%]`, `EXIT=0` (24 dots = 24 passed; on the final tree, `cd backend && .venv/bin/pytest tests/test_shares.py`: `24 passed, 4 warnings in 55.91s`, exit 0 — the warnings are the pre-existing `HTTP_422_UNPROCESSABLE_ENTITY` deprecation). mypy needed one adjustment: with the pinned SQLAlchemy 2.1 stubs `Session.execute(update(...))` is typed as a generic `Result`, so the `rowcount` read is wrapped in `cast(CursorResult[Any], …)` (the precedent is `cast` in `app/ai/guardrails.py`); the UPDATE itself is exactly the plan's statement.

**REFACTOR:** the state machine is the pure `_state_of(share, now)` (`revoked → consumed → expired → active`, a revoke wins), as planned.

The second gate (full suite + ruff + format + mypy + heads) is the plan-level verification below.

### Task 4 — SUMMARY, contracts, D-11 record

Docs; the Task 4 `<automated>` command is the same chain as Task 3's second gate. Its four short gates, run verbatim on the final tree (`task4-gates.log`, 2026-12-26T21:01:18Z):

```
All checks passed!
EXIT_RUFF_CHECK=0
95 files already formatted
EXIT_RUFF_FORMAT=0
Success: no issues found in 62 source files
EXIT_MYPY=0
0007_shares (head)
EXIT_ALEMBIC=0
RAN_AT=2026-12-26T21:01:18Z
```

The `pytest -q` part of that chain: see "Verification log".

## Verification log (plan-level, verbatim)

**`cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && …` — run exactly as written, four times; every single invocation was SIGTERM'd by the environment mid-suite** (`task3-full-verify.log` and its predecessors):

| Start (UTC) | Mode | Last line before the kill | Exit |
|---|---|---|---|
| ~20:01 | foreground, 15-min timeout requested | `F..FF...............Terminated` (~20 tests) | 143 |
| ~20:05 | background | `F..FF…` 134 tests, `Terminated` | 143 |
| 20:07:35 | background, 25-min timeout requested | `…............Terminated` (372 of 463 tests: `F..FF…FF…F……F…`) | 143 |
| 20:13:19 | detached (`setsid nohup`), own session | `.....Terminated` at 20:17:40Z | 143 |

This is not pytest, not memory (no OOM kill: `memory.events oom_kill 0`) and not this plan's code: the sibling 05-02 executor's own baseline died the same way (`05-02-baseline-time.txt`: 19:46:39Z → 19:46:46Z, `exit=143`), a plain `sleep 80` in one of my tool calls was terminated too, and neither sibling issues a kill command. The box terminates processes of this wave's sessions at random intervals.

**So the identical test set was executed as disjoint chunks** — consecutive node ids of `pytest --collect-only -q` (463 tests), each chunk a short-lived `.venv/bin/pytest -q <ids>` invocation, a chunk killed with 143 retried after a 30 s pause (max 3 retries). The union of the chunks is exactly `pytest -q`. Logs: `chunks/` (pass 1, 12 × 40), `chunks-rerun/` (the 5 killed chunks of pass 1 re-run as 10 × 20), `chunks-refresh/` (chunk 4 re-run), aggregated by script from the chunk logs:

```
REAL TREE  : {'pass': 455, 'fail': 7, 'skip': 1} sum= 463
  FAILED tests/test_ai_consent.py::test_migration_0005_round_trip            <- stale head pin
  FAILED tests/test_ai_consent.py::test_status_reports_the_stt_provider_too  <- plan 05-02 in flux
  FAILED tests/test_ai_consent.py::test_status_without_consent               <- plan 05-02 in flux
  FAILED tests/test_ai_rewrite.py::test_migration_0006_round_trip            <- stale head pin
  FAILED tests/test_ai_rewrite.py::test_single_alembic_head_is_0006          <- stale head pin
  FAILED tests/test_db_encryption.py::test_alembic_migrates_an_empty_encrypted_file  <- stale head pin
  FAILED tests/test_llm_providers.py::test_fake_provider_returns_canned_outputs_per_task_and_records_calls <- plan 05-02 in flux
SCRATCH    : {'pass': 434, 'skip': 1} sum= 435 failed= []
```

The pin excerpts (`AssertionError: assert '0007_shares' == '0006_note_original_body'`, `- 0006_note_original_body / + 0007_shares`, and `assert ['0007_shares'] == ['0006_note_original_body']`); the 05-02 ones (`Left contains 1 more item: {'model': 'whisper-large-v3-turbo'}` / `{'model': 'fake-pt-BR'}` in `/api/ai/status`, and the fake provider's per-task outputs). The 1 skip is the pre-existing one. The scratch line is `git archive HEAD` + this plan's 11 files + the four pin bumps (and HEAD's `README.md` for `test_readme_documents_providers`), no sibling file.

The plan's other `<verification>` greps: `grep -rn "token_urlsafe\|hash_token" backend/app/share` → both present (`service.py:96`, `:100`, `:188`); `grep -rn "raw_transcript\|original_body" backend/app/share/documents.py` → nothing.

## Files Created/Modified

- `backend/alembic/versions/0007_shares.py` — the additive migration (plain `CREATE TABLE`, `DROP TABLE` on downgrade).
- `backend/app/share/__init__.py` — package docstring.
- `backend/app/share/documents.py` — `SharePayload`, `ShareNote`, `ShareDocument`, `format_short_date`, `to_text`, `build_document`, the caps and the PT-BR document copy.
- `backend/app/share/service.py` — `MODES`, `ShareState`, the request/answer models, `create_share`, `list_shares` (+ `_prune`), `revoke_share`, `_state_of`, `resolve`, `consume`.
- `backend/app/share/router.py` — the four `/api/shares` routes.
- `backend/app/privacy/{__init__,router}.py` — the empty `/api/data` scaffold.
- `backend/app/config.py` — `public_base_url`, `share_rate_limit_per_minute`, `share_base_url`.
- `backend/app/models.py` — `Share`, `User.shares`, the module docstring line.
- `backend/app/main.py` — `share_router.router` then `privacy_router.router`, and the comment marking the public-router slot for 05-04.
- `backend/tests/test_shares.py` — the 24 tests.

## Decisions Made

Listed in the frontmatter (`key-decisions`). Two worth repeating for the consumers:

- The plain-string `detail` codes are the contract (`unknown_note`, `too_many_notes`, `invalid_mode`); Pydantic's own 422 (a list) answers only the structural cases (empty `note_ids`, a cap on `label` / `intro`, an unknown key, a missing `mode`).
- `today` is the server's UTC date. For a patient at −03:00 the subtitle reads one day ahead between 21:00 and 24:00; if that matters, 05-06 can render the eyebrow from the client clock and 05-04 can read the date from the snapshot's notes.

## Deviations from Plan

**1. [Boundary / gate — reported, not fixed] Four stale head pins make the binding full-suite gate red.**
- **Found during:** Task 3, second `<automated>` command.
- **Issue:** `test_db_encryption.py`, `test_ai_rewrite.py` and `test_ai_consent.py` assert the Alembic head is `0006_note_original_body`; this plan's migration moves it to `0007_shares`. The three files are outside `<files_boundary>`.
- **Action:** none on the files (hard override 2); reported here with the exact output (hard override 5). The four one-line bumps are listed under "Gate status"; the scratch-copy run proves they are the only thing between this plan and a green suite (434 passed, 1 skipped, 0 failed without any sibling file).
- **Impact:** `status: halted` until the bumps are applied and the plan is re-summarized.
- **Resolution (orchestrator, after the executor returned — approved deviation, plan gap):** the plan adds migration `0007_shares` but did not list the four Phase 4 assertions that pin the Alembic head. The orchestrator added `PHASE_5A_HEAD = "0007_shares"` to `tests/test_ai_rewrite.py` and `tests/test_ai_consent.py` and used it in the three "back to head" assertions (the `PHASE_4A_HEAD` / `PHASE_4B_HEAD` downgrade targets are untouched), renamed `test_single_alembic_head_is_0006` → `test_single_alembic_head_is_0007`, and bumped the literal in `tests/test_db_encryption.py` to `0007_shares`. Re-run on the quiet box (no sibling executors): `cd backend && .venv/bin/python -m pytest -o addopts="" -q -p no:cacheprovider` → **462 passed, 1 skipped, 0 failed in 256 s** (463 collected; the plan's `-q` on top of the project's `addopts = "-q"` reads as `-qq` and hides the count line, same tests); `ruff check app tests` → All checks passed; `ruff format --check app tests` → 95 files already formatted; `mypy app` → no issues in 62 source files; `alembic heads` → `0007_shares (head)`. Status set to `complete`.

**2. [Environment] The binding full-suite command could not complete as a single invocation.** Every attempt (four, including a detached one) was SIGTERM'd mid-suite by the box; the sibling 05-02 lost a run the same way in 7 s. The identical 463-test set was run as disjoint chunks with retries and aggregated from the logs (verbatim above). No test was skipped, deselected or weakened.

**3. [Rule 1 - invalid RED] Task 2's first RED failed inside the test seed** (`original_body` is the whole previous body). The seed was corrected and RED re-run before any production line; both RED runs are quoted above.

**4. [Design] `too_many_notes` and `invalid_mode` are service-level 422 codes**, not Pydantic `max_length=40` / `Literal` as the GREEN hint sketched — the must_haves require those plain-string `detail` values (a Pydantic constraint answers a validation list). Same for `note_ids` (no `max_length`; the service checks the raw count).

**5. [Design] `CreateShareRequest` lives in `service.py`** (with `ShareCreated` / `ShareListed`); the plan listed it under `router.py`, but `create_share()` must type its request and a router ↔ service import would be circular.

**6. [Design] Task 2's GREEN mounted the preview route** (a `router.py` with the one-liner and the `main.py` include) because Task 2's tests go through `POST /api/shares/preview`; the plan's Task 2 file list names only `documents.py`. Task 3 added the other three routes and the privacy scaffold.

**Total deviations:** 6 (1 reported gate/boundary, 1 environmental, 1 corrected test fault, 3 design clarifications). **Impact on plan:** the deliverable is exactly the plan's; the only open item is the four-line test bump owned by the orchestrator.

## Issues Encountered

- The SIGTERM reaper (above). It cost roughly half of the wall clock and forced the chunked run; nothing in the repository is affected by it.
- `StarletteDeprecationWarning: 'HTTP_422_UNPROCESSABLE_ENTITY' is deprecated. Use 'HTTP_422_UNPROCESSABLE_CONTENT' instead.` surfaces on my 422 paths exactly as on the pre-existing ones (`appointments/router.py:60`, `appointments/service.py:116`, and from FastAPI's own internals): 14 existing usages keep the old constant, so the new code does too for consistency. A sweep belongs to a separate plan (out of boundary).

## Packages (D-11 informational checkpoint)

**None new.** `05-RESEARCH.md` § 3 lists no npm or PyPI dependency and none was installed: stdlib `secrets`, `hashlib`, `json`; the installed FastAPI 0.168.4, Pydantic 2.14.4, SQLAlchemy 2.1.10, Alembic 1.20.1; `pytest` for the tests. `pyproject.toml` and `uv.lock` are untouched.

## Hand-off contract (for plans 05-03, 05-04, 05-05, 05-06, 05-07)

All routes need the session cookie (401 without); mutations pass the Origin check (403 `origin not allowed`); `Cache-Control: no-store` on `/api` comes from the middleware. Every timestamp is an ISO-8601 UTC instant ending in `Z` (null when not applicable).

| Route | Request body | Success | Errors |
|---|---|---|---|
| `POST /api/shares/preview` | `{note_ids: int[1..], include_commitments?: boolean = false, label?: string ≤ 40 = "", intro?: string ≤ 600 = ""}` — unknown keys are refused | 200 `ShareDocument` (below); **nothing is written** (`Só texto` copies `text` from here) | 401, 403 Origin, 422 `unknown_note` (a foreign or missing id), 422 `too_many_notes` (> 40 ids), 422 Pydantic (empty ids, cap exceeded, unknown key) |
| `POST /api/shares` | the same plus `mode: "hours24" \| "single_use"` | **201** `{id, url, mode, created_at, expires_at, label, note_count}` — `url` is `{share_base_url}/s/{token}` with a 43-char URL-safe token; **the only answer that ever carries the token** (`expires_at` is null for `single_use`) | 401, 403 Origin, 422 `invalid_mode` (anything else — `text` never reaches the server), 422 `unknown_note` / `too_many_notes`, 422 Pydantic (`mode` required) |
| `GET /api/shares` | — | `[{id, label, mode, created_at, expires_at, used_at, revoked_at, note_count, url: null}]`, newest first; revoked and expired links stay listed for 7 days, then the row is deleted; a consumed `single_use` link stays until revoked | 401 |
| `DELETE /api/shares/{share_id}` | — | 204 — idempotent (a revoked link answers 204 again and keeps its first `revoked_at`) | 401, 403 Origin, 404 foreign or missing id, 422 non-integer id |

`url: null` in the list is deliberate: only the SHA-256 of the token is stored, so the link cannot be rebuilt. The share sheet keeps the create-time `url` in memory for that sheet session (copy, `✓ Link copiado!`, revoke); Ajustes › Privacidade e dados needs only the validity fields and the revoke.

`ShareDocument` (the preview answer, the stored snapshot and what the public page renders):

```
{ "title": "Resumo para a sessão",
  "subtitle": "Resumo pré-sessão · 26 de dez.",
  "label": "Maria",                      // "" = anonymous ("De Anônimo")
  "intro": "",                           // the optional opening note (≤ 600)
  "notes": [{ "title", "body", "date": "26 de dez.", "tags": ["Ansiedade", "Trabalho"] }],
  "commitments": ["Caminhar três vezes", "…"],   // [] unless include_commitments
  "text": "Resumo para a sessão\nDe Maria\n\nNota um\nCorpo…\n\n…\n\nCombinados da semana:\n- …" }
```

- **05-04 (public page):** `from app.share.service import resolve, consume`; `from app.share.documents import ShareDocument`; `resolved = resolve(db, token)` → `None` (invalid link page) or `(share, state)` with `state ∈ "active" | "consumed" | "expired" | "revoked"` (a revoke wins; `resolve` never consumes). The gate page reads only the row's metadata (`share.label or ""`, `share.mode`, `share.created_at`, `share.expires_at` — naive UTC, use `as_utc`). Inside `POST /s/{token}/open`: if `state != "active"` → the state page; if `share.mode == "single_use"` and not `consume(db, share)` → the consumed page; else `ShareDocument.model_validate_json(share.snapshot)`. **Never call `consume` for an `hours24` link** (it is the plan's blind guarded write; the route decides). Register the router in `main.py` at the marked slot, before `mount_spa`; `settings.share_rate_limit_per_minute` (default 30) and `settings.share_base_url` exist for the limiter and the links.
- **05-05 (privacy):** add the four routes to `app/privacy/router.py` (prefix `/api/data`, `current_user` already attached) — `main.py` needs no edit. `test_shares.py::test_privacy_scaffold_answers_404_not_500` asserts `router.routes == []`; replace it with 05-05's own tests. `erase` must delete the shares explicitly (`delete(Share).where(Share.user_id == user.id)`) — nothing else removes snapshots except the 7-day prune and the user cascade. `GET /api/data` → `active_links` can count `Share` rows whose `_state_of` is `active`.
- **05-02:** `shares` exists and `alembic heads` is `0007_shares` (your `_table_counts` already lists it). Note that `test_ai_consent.py` / `test_ai_rewrite.py` / `test_db_encryption.py` pin the head and that `test_ai_consent.py::test_status_*` assert the old `/api/ai/status` shape — all outside both our boundaries.
- **05-03 / 05-06 / 05-07 (frontend):** the contracts above; `detail` codes to map: `unknown_note`, `too_many_notes`, `invalid_mode`; 401 → `auth:unauthorized`; the zod schema of the document is the `ShareDocument` shape (all keys present, `url: null` in the list rows).

## Env keys for the VPS `.env`

- `PUBLIC_BASE_URL` — optional; empty (default) builds links on `APP_ORIGIN`; a trailing slash is ignored. Set it only if the public origin differs from the app origin.
- `SHARE_RATE_LIMIT_PER_MINUTE` — default `30`; read by the public limiter of plan 05-04 (the setting exists now, unused until then).
- The `docker-compose.yml` passthrough lines and the `.env.example` rows are added by plan 05-04 with the public routes (not this plan's files).

## Self-Check

- Files: all 12 under `files_modified` exist on disk (`[ -f ]` verified for the 11 code/test files; this SUMMARY is the 12th).
- Commits: none, by design (hard override 1 — the orchestrator commits after the wave). `git status --short` shows them as ` M` / `??`.
- Gates on the final tree: `test_shares.py` 24 passed; `ruff check app tests` clean; `ruff format --check app tests` clean; `mypy app` clean; `alembic heads` → `0007_shares (head)`; full suite 455 / 7 / 1 with the seven failures attributed above.

## Self-Check: PASSED (with the plan-level pytest gate reported as halted — see "Gate status")

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-26*
