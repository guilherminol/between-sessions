---
phase: 05-selective-sharing-privacy
plan: 05
wave: 2
depends_on: [05-01]
requirements: [PRV-01, PRV-02]
autonomous: true
subsystem: api
tags: [fastapi, pydantic, sqlalchemy, sqlite, sqlcipher, pytest, lgpd, export, markdown, deletion, portability, tdd]

requires:
  - phase: 05-selective-sharing-privacy/05-01
    provides: "the empty /api/data privacy router scaffold included in main.py (current_user attached), the shares table and share.service._state_of (the link state machine), migration 0007 as the Alembic head"
  - phase: 04-contained-ai/04-01
    provides: "users.ai_consent_at and POST /api/ai/consent, notes.original_body (PATCH preserve_original), to_read / parse_ai_questions / as_utc, the Origin check middleware and Cache-Control: no-store on /api"
  - phase: 03-sessions-panel/03-01
    provides: "appointments (number, held_on, resonated, mood), commitments, note_connections, to_appointment_read"
  - phase: 02-voice-capture-transcription/02-01
    provides: "AudioFile rows and AudioStore.delete (file first, then the row), the stt_client / audio_dir fixtures"
provides:
  - "GET /api/data → {notes, audio_files, tags, sessions, commitments, active_links} (active_links counts the links whose _state_of is active)"
  - "GET /api/data/export.json → 200 application/json; charset=utf-8, Content-Disposition: attachment; filename=\"entre-sessoes-YYYY-MM-DD.json\" (server UTC date), no-store; body = {generated_at, app: {name}, notes[], tags[], connections[], sessions[], consent: {ai_consent_at}, audio_files_excluded}"
  - "GET /api/data/export.md → 200 text/markdown; charset=utf-8, attachment; filename=\"entre-sessoes-YYYY-MM-DD.md\", no-store; hand-written Markdown (no package): title with the date, ## Sessões, ## Notas (one escaped one-line ### per note, newest first, originals as > quoted blocks), ## Tags, ## Conexões, ## Consentimento, the audio notice"
  - "POST /api/data/erase {confirm} → 204; 422 confirm_mismatch unless confirm == 'APAGAR' exactly; 401 anonymous; 403 cross-origin; removes every kept audio file first, then note_tags, note_connections, notes, tags, commitments, appointments, shares, and nulls users.ai_consent_at / next_appointment_on; keeps users, credentials, sessions; idempotent; logs 'data erased notes=N audio=N sessions=N shares=N'"
  - "app.privacy.service: ERASE_WORD, ERASED_TABLES, EraseCounts, DataSummary, summary, export_json, export_markdown, erase, export_filename, utc_today, APP_NAME, MONTHS_LONG"
  - "app.privacy.router: EraseRequest, GET '', GET /export.json, GET /export.md, POST /erase"
  - "backend/tests/test_privacy.py: 13 tests (4 summary / JSON, 3 Markdown, 4 erase, the session gate, export_filename)"
affects: [05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-08]
files_modified:
  - backend/app/privacy/service.py
  - backend/app/privacy/router.py
  - backend/tests/test_privacy.py
  - .planning/phases/05-selective-sharing-privacy/05-05-SUMMARY.md
actuals:
  tokens: 22253   # chars/4 over the files actually touched: service.py 19128 + router.py 3280 + test_privacy.py 23926 + this SUMMARY 42680 = 89014 chars
  tasks: 4
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1)

tech-stack:
  added: []
  patterns:
    - "One collector (_collect) behind the summary counts, both exporters and the erase: notes newest first, tags by name, connections as client_id pairs, sessions by number, shares with the share service's own state machine"
    - "Portable document = explicit fields only: the exporters are built from to_read / to_appointment_read records and never touch the password hash, the WebAuthn handle, the credential / session / challenge tables, the key or an audio byte (T-05-14); the test greps the wire text for each"
    - "Client instants keep their offset: _iso answers Z for UTC and the client's own offset otherwise — as_utc (tzinfo replace) is only for naive-UTC columns"
    - "Downloads as attachments: Response(content, media_type='…; charset=utf-8', headers={'Content-Disposition': …}) named by the server's UTC date (export_filename), no-store from the middleware"
    - "A hand-written Markdown serializer: labels collapsed to one line with inline control characters escaped (_md_title), the patient's words verbatim inside block quotes (_md_quote) — the export never rewrites her text"
    - "The typed one-way door: the exact word in the body (422 code otherwise), the Origin check on POST, files first through AudioStore.delete, then ERASED_TABLES in FK-safe order with synchronize_session='fetch', the account tables never named; the log line carries counts only"
    - "The table list is one module constant (ERASED_TABLES) and a test checks it against Base.metadata: every table that is not the account or an ephemeral challenge is covered"

key-files:
  created:
    - backend/app/privacy/service.py
    - backend/tests/test_privacy.py
  modified:
    - backend/app/privacy/router.py

key-decisions:
  - "export_json(db, user) takes no `today`: nothing in the JSON is date-only (generated_at is the real instant), so the date only feeds the filename through export_filename(kind, utc_today()); export_markdown(db, user, *, today=None) keeps it for the title"
  - "JSON session records carry `id` next to the plan's number / held_on / resonated / mood / commitments / notes so notes[].appointment_id (required on every note) resolves inside the document"
  - "occurred_at and held_on are exported as the API serializes them (Z for UTC, the client's offset otherwise) — never through as_utc, which relabels the wall clock; the first GREEN did that and the RED test caught a 3-hour error"
  - "The Markdown reads the stored codes in PT-BR (STATUS_PT, MOOD_PT, KIND_PT: Rola, Mais leve, emoção…); the JSON keeps the codes. Kept audio is named on the note's meta line (· áudio não incluído) and in the closing notice, never exported"
  - "The inline escape set of a Markdown label is \\ ` * _ [ ] < > ~; `#` is not escaped (inside a heading line it is plain text, as the plan's example keeps it)"
  - "EraseRequest is exactly the plan's `confirm: str = Field(min_length=1, max_length=16)` (no extra='forbid'): the service owns the semantic check and answers the plain code confirm_mismatch"
  - "active_links reuses share.service._state_of (the 05-01 hand-off's named import) so 'active' has one definition; summary() counts in SQL and calls the same _count_active over the loaded shares"
  - "webauthn_challenges is not in ERASED_TABLES: an ephemeral ceremony challenge is not patient data and D-06 keeps the passkeys; the test asserts every other non-account table is covered"
  - "status.HTTP_422_UNPROCESSABLE_ENTITY kept like the 14 existing usages (the StarletteDeprecationWarning is the pre-existing class); a sweep belongs to a separate plan"

patterns-established:
  - "Exports read one snapshot (_collect): the JSON and the Markdown of the same account carry the same records in the same order, and the erase counts what the exporters would have exported"
  - "Files before rows: AudioStore(settings).delete(db, audio) runs for every kept file before any bulk DELETE, so no row ever points at a missing file (T-05-16)"
  - "Nothing sensitive in logs: 'data erased notes=%d audio=%d sessions=%d shares=%d' — a test greps caplog for every seeded text, the password and the key"

requirements-completed: [PRV-01, PRV-02]

coverage:
  - id: D1
    description: "GET /api/data — the six counts behind the audio notice and the erase dialog (notes, kept audio files, tags, sessions, commitments, active links; a revoked link stops counting)"
    requirement: PRV-02
    verification:
      - kind: integration
        ref: "backend/tests/test_privacy.py#test_data_summary_counts_everything_the_card_shows, #test_data_summary_of_an_empty_account_is_all_zeros"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /api/data/export.json — the complete portability export: attachment headers and filename, every note keyed by client_id with body / raw_transcript / original_body / tags / ai_questions / status / source / occurred_at / has_audio / appointment_id, tags, connections as client_id pairs, sessions with commitments and triaged client_ids, consent, audio_files_excluded; no password hash, no WebAuthn data, no key, no audio byte; 401 anonymous"
    requirement: PRV-01
    verification:
      - kind: integration
        ref: "backend/tests/test_privacy.py#test_export_json_is_a_complete_attachment_without_secrets, #test_export_json_of_an_empty_account_still_has_every_collection, #test_export_filename_is_lowercase_dated_per_kind, #test_data_routes_require_a_session"
        status: pass
    human_judgment: false
  - id: D3
    description: "GET /api/data/export.md — readable Markdown: text/markdown attachment, title with the long PT-BR date, ## Sessões with commitments, ## Notas newest first with one escaped single-line heading per note, the originals as quoted blocks, no secret"
    requirement: PRV-01
    verification:
      - kind: integration
        ref: "backend/tests/test_privacy.py#test_export_markdown_is_a_readable_attachment_with_the_originals, #test_export_markdown_title_becomes_one_escaped_line, #test_export_markdown_of_an_empty_account_keeps_the_skeleton"
        status: pass
    human_judgment: false
  - id: D4
    description: "POST /api/data/erase — the typed delete-all: 422 confirm_mismatch and nothing changes on a wrong word, 401 anonymous, 403 cross-origin; with APAGAR every patient table and every encrypted audio file goes while users / credentials / sessions stay, the same session and a fresh login still work, consent and next date nulled, counts-only log, idempotent 204"
    requirement: PRV-02
    verification:
      - kind: integration
        ref: "backend/tests/test_privacy.py#test_erase_wrong_word_changes_nothing, #test_erase_needs_a_session_and_a_same_origin_request, #test_erase_removes_everything_but_the_account, #test_erase_table_list_covers_every_patient_table"
        status: pass
    human_judgment: false
  - id: D5
    description: "Plan-level gate: cd backend && pytest -q && ruff check app tests && ruff format --check app tests && mypy app && alembic heads"
    verification:
      - kind: other
        ref: "whole backend suite on the final tree (Task 4, attempt 2): 508 passed, 1 failed, 1 skipped (510 tests) — the one failure is tests/test_shares.py::test_privacy_scaffold_answers_404_not_500, plan 05-01's assertion that the privacy router has no routes (outside this plan's files_boundary, not modified); scratch copy with that one test reduced to its two still-true assertions → the file is 24 passed"
        status: fail
      - kind: other
        ref: "cd backend && .venv/bin/ruff check app tests (All checks passed!) && .venv/bin/ruff format --check app tests (103 files already formatted) && .venv/bin/mypy app (Success: no issues found in 67 source files) && .venv/bin/alembic heads (0007_shares (head))"
        status: pass
    human_judgment: true
    rationale: "The binding full-suite gate is red only on a stale assertion of a sibling plan's test file that this plan's prescribed deliverable (the privacy routes) necessarily falsifies; the file is outside <files_boundary> (hard override 2) and was not modified — reported with the exact output and a scratch-proved one-step resolution for the orchestrator (hard override 5)."

duration: 50min
completed: 2026-12-26
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-05 (privacy backend) Summary

**The four `/api/data` contracts of D-05 / D-06 on the 05-01 scaffold: the six-count summary, the complete JSON and hand-written Markdown exports (text only, originals kept, attachments with dated filenames, no secret and no audio byte), and the typed `APAGAR` erase that deletes every encrypted audio file first, then every patient table, while the account, the passkeys and the session survive.**

## ⚠ Gate status — read first (one-step resolution)

All four tasks are executed and every test of this plan is green (`test_privacy.py`: **13 passed**), as are `ruff check app tests`, `ruff format --check app tests`, `mypy app` and `alembic heads` on the final tree. The **binding full-suite gate is red on exactly one test**:

- `tests/test_shares.py::test_privacy_scaffold_answers_404_not_500` — plan 05-01's scaffold assertion — pins `privacy_router.router.routes == []` and `GET /api/data → 404`. Both are necessarily false once this plan adds its four routes (the 05-01 hand-off said "replace it with 05-05's own tests", but the file is outside this plan's `<files_boundary>`, so it was **not modified** — hard override 2 — and is **reported** — hard override 5). Exact output:

  ```
  >       assert privacy_router.router.routes == []
  E       AssertionError: assert [APIRoute(pat...ods=['POST'])] == []
  E         Left contains 4 more items, first extra item: APIRoute(path='/api/data', name='get_summary', methods=['GET'])
  FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500 - Asse...
  ```

- **Resolution for the orchestrator (plan gap, same class as 05-01's head pins and 05-02's status pins):** reduce that test to its two still-true assertions — `privacy_router.router.prefix == "/api/data"` and `"privacy_router.router" in main.py` — or delete it (`test_privacy.py` now covers the router). **Proof it is only that:** on a scratch copy (`git archive HEAD` + this plan's 3 files) with exactly that edit, `tests/test_shares.py` → **24 passed**, and the other 508 tests of the final real-tree run already pass.

## Performance

- **Duration:** ≈ 50 min (three full-suite runs — one SIGTERM'd at 98 %, two complete — and one mypy SIGTERM retry)
- **Started:** 2026-12-26T21:31:24Z
- **Completed:** 2026-12-26T22:20Z
- **Tasks:** 4
- **Files modified:** 3 code/test files (2 created, 1 modified) + this SUMMARY

## Accomplishments

- `GET /api/data` answers `{notes, audio_files, tags, sessions, commitments, active_links}` from SQL counts; `active_links` reuses the share service's `_state_of`, so a revoked or expired link stops counting the moment it stops working.
- `GET /api/data/export.json`: a `Response` with `json.dumps(…, ensure_ascii=False, indent=2)`, `application/json; charset=utf-8`, `Content-Disposition: attachment; filename="entre-sessoes-YYYY-MM-DD.json"` (the server's UTC date) and the middleware's `no-store`. Every note is keyed by `client_id` and carries `body`, `raw_transcript`, `original_body`, `occurred_at` (offset kept), `status`, `source`, `tags`, `ai_questions`, `has_audio`, `appointment_id`; plus `tags[]`, `connections[]` as `client_id` pairs, `sessions[]` with commitments and the notes each session moved, `consent.ai_consent_at` and `audio_files_excluded`.
- `GET /api/data/export.md`: a hand-written serializer (no package, D-11) — `# Entre Sessões — exportação de 26 de dezembro de 2026`, `## Sessões` (one `### Sessão #N · date` with mood, what resonated, the commitments as bullets, the notes of the session), `## Notas` (one `### {title}` per note, newest first, with `_{date} · tags_`, the body, and `> **Texto bruto**` / `> **Texto original**` quoted blocks), `## Tags`, `## Conexões`, `## Consentimento` and the audio notice. Titles are collapsed to one line and their inline Markdown control characters escaped; the patient's words inside quotes are byte for byte.
- `POST /api/data/erase`: `EraseRequest(confirm: str = Field(min_length=1, max_length=16))` → `service.erase(db, settings, user, confirm)`: 422 `confirm_mismatch` unless the word is exactly `APAGAR`; then, in the request's single transaction, `AudioStore(settings).delete(db, audio)` for every kept file, `delete()` over `note_tags`, `note_connections`, `notes`, `tags`, `commitments`, `appointments`, `shares` in `ERASED_TABLES` order, `user.ai_consent_at = None`, `user.next_appointment_on = None`, one counts-only log line, 204. `users`, `credentials` and `sessions` are never named.
- No new package (**D-11 informational checkpoint: `05-RESEARCH.md` § 3 lists none and none was installed**).

## TDD evidence (RED → GREEN → REFACTOR)

Every run's full output is kept under `/tmp/opencode/p5-exec/05-05/` (the names below are the log files). Excerpts are verbatim. No commit was made by this executor (hard override 1: the orchestrator commits after the wave), so this section is the durable RED → GREEN record.

### Task 1 — `GET /api/data` and `GET /api/data/export.json`

**RED** (`task1-red.log`, `cd backend && .venv/bin/pytest tests/test_privacy.py -q -k "summary or json"`), exit 1 — the four target tests fail for the planned reason (the two routes do not exist), each after a complete seed; no collection, import or fixture fault:

```
FFFF                                                                     [100%]
>       assert res.status_code == 200, res.text
E       AssertionError: {"detail":"Not Found"}
E       assert 404 == 200
E        +  where 404 = <Response [404 Not Found]>.status_code
tests/test_privacy.py:139: AssertionError
E       AssertionError: assert {'detail': 'Not Found'} == {'notes': 0, ...ions': 0, ...}
E               AssertionError: assert {'detail'} == {'app', 'audi... 'notes', ...}
FAILED tests/test_privacy.py::test_data_summary_counts_everything_the_card_shows
FAILED tests/test_privacy.py::test_data_summary_of_an_empty_account_is_all_zeros
FAILED tests/test_privacy.py::test_export_json_is_a_complete_attachment_without_secrets
FAILED tests/test_privacy.py::test_export_json_of_an_empty_account_still_has_every_collection
EXIT=1
```

**GREEN** (`task1-green.log`, same command): `....   [100%]`, `EXIT=0` — 4 passed. Two runs were needed, both on bugs the RED tests caught in my own GREEN (Rule 1, see Deviations 4): the first failed on `sqlalchemy.exc.ArgumentError: Join target … expected, got … ReadOnlyColumnCollection` (I had passed `note_connections.c` instead of the table as the join target); the second on `assert '2026-12-24T10:00:00Z' == '2026-12-24T10:00:00-03:00'` — `as_utc` replaces the tzinfo instead of keeping the client's offset, a 3-hour error. Fixed with the `_iso` helper (Z for UTC, the client's offset otherwise); no assertion was weakened.

**REFACTOR:** the two routes call `_collect`/`summary`; `export_filename(kind, today)` and `utc_today()` are separate so the filename and the serializers share one date; the module docstring avoids the secret identifiers so the plan-level `grep -n "password_hash\|webauthn_user_id\|credential_id" backend/app/privacy/service.py` prints nothing (verified: grep exit 1). Still `....`.

Second gate (`cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app`): the first run stopped on 15 lines — 4 `E501` of mine (fixed, then `ruff format` applied to **my files only**) and 11 in `tests/test_share_public.py`, sibling plan 05-04's file just created and unformatted (outside this boundary, left alone). My files then: `All checks passed!`, `4 files already formatted`. `mypy app` was `Terminated` (exit 143) once — the environment's reaper — and passed on the retry after the prescribed 30 s:

```
Success: no issues found in 64 source files
```

The same exact gate, re-run after Task 2's GREEN once the sibling had formatted their file, passed end-to-end (`task2-gate2.log`):

```
All checks passed!
100 files already formatted
Success: no issues found in 65 source files
EXIT=0
```

### Task 2 — `GET /api/data/export.md`

**RED** (`task2-red.log`, `cd backend && .venv/bin/pytest tests/test_privacy.py -q -k markdown`), exit 1 — 3 failed: two on the missing route, one on the missing serializer inside the test body after its seed:

```
FFF                                                                      [100%]
>       assert res.status_code == 200, res.text
E       AssertionError: {"detail":"Not Found"}
E       assert 404 == 200
tests/test_privacy.py:299: AssertionError
>       text = service.export_markdown(db_session, user, today=TODAY)
E       AttributeError: module 'app.privacy.service' has no attribute 'export_markdown'
tests/test_privacy.py:350: AttributeError
E       AssertionError: {"detail":"Not Found"}
E       assert 404 == 200
tests/test_privacy.py:360: AssertionError
FAILED tests/test_privacy.py::test_export_markdown_is_a_readable_attachment_with_the_originals
FAILED tests/test_privacy.py::test_export_markdown_title_becomes_one_escaped_line
FAILED tests/test_privacy.py::test_export_markdown_of_an_empty_account_keeps_the_skeleton
EXIT=1
```

**GREEN** (`task2-green.log`, same command): `...   [100%]`, `EXIT=0` — 3 passed on the first run. The escaping row is the plan's own example: a note titled `Coisa #1 *importante*\nquebra` (seeded through the real `PATCH /api/notes/{id}`) renders as the single line `### Coisa #1 \*importante\* quebra`, and a title carrying `` ` ``, `_`, `[`, `]`, `<`, `>`, `~`, `\` and a newline renders as `### Título \`código\` \_itálico\_ \[link\](x) \<b\>\~t\~ \\fim quebra`.

**REFACTOR:** both serializers read the same `_collect`; `_generated_at()` stamps both at second resolution. mypy caught the helper's first version (`_iso` returns `str | None`) — fixed, then `All checks passed!` / `4 files already formatted` / `Success: no issues found in 65 source files` and still `...` (`task2-refactor.log`, `EXIT=0`). The whole file at that point: `9 passed`.

### Task 3 — `POST /api/data/erase`

**RED, first attempt — INVALID** (`task3-red-invalid.log`): the same command failed inside my own expectation — `{'note_tags': 5} != {'note_tags': 4}` (I had counted distinct tags; the three notes carry 2 + 2 + 1 links). A wrong expectation is not RED evidence; it was corrected and RED re-run before any production line.

**RED** (`task3-red.log`, `cd backend && .venv/bin/pytest tests/test_privacy.py -q -k erase`), exit 1 — 4 failed, each past its seed on the planned behaviour:

```
FFFF                                                                     [100%]
>           assert res.status_code == 422, wrong
E           AssertionError: apagar
E           assert 404 == 422
tests/test_privacy.py:459: AssertionError
>           assert anonymous.post("/api/data/erase", json={"confirm": "APAGAR"}).status_code == 401
E           AssertionError: assert 404 == 401
tests/test_privacy.py:475: AssertionError
>       assert res.status_code == 204, res.text
E       AssertionError: {"detail":"Not Found"}
E       assert 404 == 204
tests/test_privacy.py:508: AssertionError
>       assert service.ERASE_WORD == "APAGAR"
E       AttributeError: module 'app.privacy.service' has no attribute 'ERASE_WORD'
tests/test_privacy.py:556: AttributeError
FAILED tests/test_privacy.py::test_erase_wrong_word_changes_nothing
FAILED tests/test_privacy.py::test_erase_needs_a_session_and_a_same_origin_request
FAILED tests/test_privacy.py::test_erase_removes_everything_but_the_account
FAILED tests/test_privacy.py::test_erase_table_list_covers_every_patient_table
EXIT=1
```

**GREEN** (`task3-green.log`, same command): `....   [100%]`, `EXIT=0` — 4 passed on the first run. The erase row proves: the `.bin` file is gone from `audio_dir`; `note_tags`, `note_connections`, `notes`, `tags`, `commitments`, `appointments`, `shares` **and** `audio_files` count 0 through `raw_engine`; `users` 1, `credentials` 1, `sessions` unchanged (≥ 1); the same cookie still answers 200, the registered passkey is still listed, a fresh `POST /api/auth/login` with the owner password answers 200; `GET /api/ai/status` → `consent == {given: false, at: null}`; `GET /api/appointments/next` → `next_appointment_on is None`; `data erased notes=3 audio=1 sessions=1 shares=1` in caplog with no seeded text, password or key; a second erase → 204 and every count unchanged. The table-list row checks `ERASED_TABLES` against `Base.metadata`: every table that is not `users` / `credentials` / `sessions` / `webauthn_challenges` is emptied. One warning, the pre-existing `StarletteDeprecationWarning: 'HTTP_422_UNPROCESSABLE_ENTITY' is deprecated` (see Deviations 10).

**REFACTOR:** the five ORM deletes go through one `_delete_user_rows(db, stmt)` helper (`synchronize_session="fetch"`, the `close_session` precedent) and follow `ERASED_TABLES` one-to-one; `AudioStore(settings).delete(db, audio)` is written as the plan's key_link names it; ruff flagged a loop variable shadowing `sqlalchemy.text` (F402) in the test — renamed. Still `....` (`task3-refactor.log`, `EXIT=0`); my files: `All checks passed!`, `4 files already formatted`, `mypy app/privacy` → `Success: no issues found in 3 source files`; the whole file: **13 passed**.

### Task 4 — SUMMARY, the contracts for 05-07, the D-11 record

This document. Its `<automated>` command is the same chain as Task 3's second gate; the verbatim result is in "Final verify" below.

## Deviations from Plan

**1. [Boundary / gate — reported, not fixed: hard overrides 2 and 5] The binding full-suite gate is red on one stale assertion of plan 05-01's test file.**
- **Found during:** Task 3, second `<automated>` command (and again by Task 4's verify).
- **Issue:** `tests/test_shares.py::test_privacy_scaffold_answers_404_not_500` asserts `privacy_router.router.routes == []` and `GET /api/data == 404` — the state of the empty scaffold this plan was written to fill. The file is outside `<files_boundary>`.
- **Action:** none on the file. Reported here with the exact output (under "Gate status"); the scratch-copy run proves the one-test edit below makes `test_shares.py` 24 passed, and the real-tree run's 497 other tests already pass.
- **Resolution for the orchestrator (plan gap):** reduce the test to `assert privacy_router.router.prefix == "/api/data"` and `assert "privacy_router.router" in main_py.read_text(encoding="utf-8")` (dropping the two scaffold-state assertions), or delete it — `test_privacy.py` covers the four routes, their 401s and the 403.

**Resolution (orchestrator, after both executors returned — approved deviation, plan gap):** plan 05-01's scaffold test pinned the privacy router as *empty* (`routes == []`, `GET /api/data` → 404) and plan 05-05 fills it, so the two plans could not both be green. The orchestrator evolved that one test in `tests/test_shares.py` to the delivered state: `test_privacy_router_is_wired_and_answers_json` keeps 05-01's prefix and `main.py` include assertions, asserts the router carries routes (05-05), and that `GET /api/data` answers 200 JSON (never a 500, never the SPA). No production change. Full backend suite on the quiet box: **509 passed, 1 skipped, 0 failed** (510 tests); `ruff check app tests`, `ruff format --check app tests`, `mypy app` clean; `alembic heads` → `0007_shares (head)`.

**2. [Environment — hard override 4] `mypy app` was SIGTERM'd once (exit 143)** during Task 1's second gate. Waited 30 s, re-ran the same command → `Success: no issues found in 64 source files`. Nothing in this plan's code was involved.

**3. [Rule 1 — invalid RED, corrected before GREEN] Task 3's first RED failed inside my own expectation** (`note_tags: 4` against the real 5). Both RED runs are kept (`task3-red-invalid.log`, `task3-red.log`); the valid one is quoted above.

**4. [Rule 1 — bugs in my own GREEN, caught by the RED tests]**
- Task 1: the connections query joined on the column collection (`note_connections.c`) instead of the table → `ArgumentError`. Fixed to `.join(note_connections, …)` as `connections/service.py` does.
- Task 1: the first `_wire` pushed the client's aware `occurred_at` through `as_utc`, which **replaces** the tzinfo — `2026-12-24T10:00:00-03:00` came out as `…10:00:00Z`, a 3-hour error. Replaced by `_iso` (Z for UTC, the client's offset otherwise), with the rule written in its docstring.
- Task 1: a first attempt to read the stored string directly gave `+00:00` where the API's wire form is `Z`; `_iso` reconciles both.
- Task 2: `_generated_at() -> str` returned `_iso(...)` (`str | None`) — mypy; made direct.
- Task 3: ruff F402 in the test (a loop variable named `text` shadowing `sqlalchemy.text`); renamed.

**5. [Design] `export_json(db, user)` takes no `today`** although the GREEN sketch wrote `export_json(db, user, *, today=None)`: nothing in the JSON document is date-only (`generated_at` is the real instant), so the date only feeds the filename, which the router passes to `export_filename(kind, utc_today())`. The plan's artifact list names `export_json(db, user)`. `export_markdown(db, user, *, today=None)` keeps it (the title carries the date).

**6. [Design] JSON session records carry `id`.** The plan lists `number, held_on, resonated, mood, commitments, notes` for sessions and requires `appointment_id` on every note; without `id` on the session that reference would dangle. `id` is the session's own integer, the one internal id the plan itself places in the export.

**7. [Design] The Markdown reads the stored codes in PT-BR** (`rola` → _Rola_, `mais_leve` → Mais leve, `emotion` → _emoção_) through three small maps; the JSON keeps the codes. Kept audio is named on the note's meta line (`… · áudio não incluído`) and in the closing notice (`1 arquivo de áudio guardado não entra nesta exportação de texto.`), never exported.

**8. [Design] The escape set and the `#`.** A label's inline control characters `` \ ` * _ [ ] < > ~ `` are backslash-escaped; `#` is not, as the plan's example (`### Coisa #1 \*importante\* quebra`) keeps it as text. The patient's words inside `> ` quotes are never escaped or reflowed.

**9. [Sibling attribution — outside this boundary, not touched]** `ruff check app tests` stopped on 11 lines of `tests/test_share_public.py` (05-04, 21:35Z) and `mypy app` on `app/share/logging_filter.py:30` (05-04, 21:58Z) while those files were being written; the sibling cleaned the first within minutes (the exact gate passed end-to-end during Task 2). Neither is this plan's file.

**10. [Consistency] `status.HTTP_422_UNPROCESSABLE_ENTITY`** is used like the 14 existing usages (`notes/router.py:69`, `appointments/service.py:119`, …); the `StarletteDeprecationWarning` it raises is the pre-existing class of the suite. A sweep is a separate plan.

---

**Total deviations:** 1 reported gate/boundary item with a scratch-proved one-step resolution, 1 environmental retry, 1 corrected invalid RED, 3 Rule-1 fixes of my own GREEN, 4 design clarifications, 1 sibling attribution, 1 consistency note. **Impact on plan:** the deliverable is exactly the plan's four contracts with every acceptance criterion met; the only open item is the one-test edit owned by the orchestrator.

## Issues Encountered

- The plan's must_have for the Markdown wants "`### Sessão #1 · {date}`" without fixing `{date}`: the long PT-BR date of `held_on` on the client's calendar (`23 de dezembro de 2026`) was chosen, the same form as the document title. A note's date line uses the same form.
- `export_markdown` reads the client's `occurred_at` as Pydantic parsed it (aware datetime): `.day/.month/.year` are therefore the client's own calendar date, consistent with `format_short_date` of the share document.

## Known Stubs

None. (`grep -rn "TODO\|FIXME\|placeholder" backend/app/privacy backend/tests/test_privacy.py` → nothing.)

## User Setup Required

None — no new environment key; the routes use the existing `DB_KEY`-protected database and the `AUDIO_DIR` of Phase 2.

## Packages (D-11 informational checkpoint)

**Pinned package list: none new.** `05-RESEARCH.md` § 3 lists no npm or PyPI dependency and none was installed: stdlib `json`, `dataclasses`, `datetime`; the installed FastAPI 0.168.4, Pydantic 2.14.4, SQLAlchemy 2.1.10; the Phase 2 `AudioStore`. The Markdown export is a hand-written serializer (≈150 lines including the three PT-BR label tables). `pyproject.toml` and `uv.lock` are untouched.

## Hand-off contract (for plans 05-07 and 05-08)

All four routes need the session cookie (401 without); the mutation passes the Origin check (403 `origin not allowed`); `Cache-Control: no-store` on `/api` comes from the middleware. Every timestamp is an ISO-8601 instant ending in `Z` (null when not applicable); the client's own instants (`occurred_at`, `held_on`) keep her offset. The client of plan 05-03 (`features/privacy/api.ts`: `getDataSummary`, `downloadExport('json' | 'markdown')`, `eraseAll(confirm)`) already speaks these shapes.

| Route | Request body | Success | Errors |
|---|---|---|---|
| `GET /api/data` | — | 200 `{notes, audio_files, tags, sessions, commitments, active_links}` — six integers; `active_links` = links neither revoked, consumed nor expired (the count behind `Agora: {notes} notas, {audio} áudios, {links} links ativos.` and of the audio notice `audioNotice` / `audioNoticeOne`) | 401 |
| `GET /api/data/export.json` | — | 200, `application/json; charset=utf-8`, `Content-Disposition: attachment; filename="entre-sessoes-YYYY-MM-DD.json"` (server UTC date), `no-store`; the document below | 401 |
| `GET /api/data/export.md` | — | 200, `text/markdown; charset=utf-8`, `attachment; filename="entre-sessoes-YYYY-MM-DD.md"`, `no-store`; the Markdown below | 401 |
| `POST /api/data/erase` | `{confirm: string}` (1–16 chars) | **204**, empty body — everything below is gone; call it only after the dialog's `Apagar tudo` enabled on the exact word; then `clearLocalData()` and the full reload (05-07 Task 3, two-phase per `05-RESEARCH.md` pitfall 11) | 401, 403 Origin, 422 `confirm_mismatch` (`{"detail": "confirm_mismatch"}` — the word is not exactly `APAGAR`, whitespace included), 422 validation list (missing key, empty, > 16 chars, non-string) |

**The JSON document** (exact keys):

```
{ "generated_at": "2026-12-26T21:42:17Z",
  "app": { "name": "Entre Sessões" },
  "notes": [ { "client_id": "<uuid>", "title", "body", "raw_transcript": str|null, "original_body": str|null,
               "occurred_at": "2026-12-22T10:00:00-03:00", "status": "rola", "source": "voice",
               "tags": ["Ansiedade", "Trabalho"], "ai_questions": [str]|null, "has_audio": true,
               "appointment_id": 1|null } ],                       // newest first
  "tags": [ { "name": "Ansiedade", "kind": "emotion" } ],           // by name
  "connections": [ { "a": "<client_id>", "b": "<client_id>" } ],    // creation order
  "sessions": [ { "id": 1, "number": 1, "held_on": "2026-12-23T18:30:00-03:00", "resonated": str|null,
                  "mood": "mais_leve"|null, "commitments": [ { "text", "done": false } ],
                  "notes": ["<client_id>", "…"] } ],                // by number; the notes the session moved
  "consent": { "ai_consent_at": "2026-12-26T21:40:00Z" | null },
  "audio_files_excluded": 1 }
```

Never in it: the password hash, the WebAuthn handle, credentials, sessions, challenges, the key, an audio byte, a note's integer id, a share token. A note's `tags` are display names; `status` / `source` / `mood` / `kind` are the stored codes (the frontend already maps them).

**The Markdown** (UTF-8, one trailing newline): `# Entre Sessões — exportação de {26 de dezembro de 2026}` / `_Gerado em {instant} · {n} notas · {n} tags · {n} sessões · {n} conexões_` / `## Sessões` with one `### Sessão #N · {long date}` (then `_Humor:_ …`, `**O que ficou ressoando**` as a quote, `**Combinados**` bullets, `**Notas da sessão**` bullets) / `## Notas` with one `### {title}` per note, newest first, then `_{long date} · {tags}[ · áudio não incluído]_`, the body, `> **Texto bruto**` and `> **Texto original**` quoted blocks / `## Tags` / `## Conexões` (`- A ↔ B`) / `## Consentimento` / `_… arquivo(s) de áudio guardado(s) não entra(m) nesta exportação de texto._` when any.

**The erase removes**, in this order and in one transaction: every kept audio **file** (then its `audio_files` row), `note_tags`, `note_connections`, `notes` (with `raw_transcript` / `original_body`), `tags`, `commitments`, `appointments`, `shares` (snapshots included), and sets `users.ai_consent_at` and `users.next_appointment_on` to null. **It keeps** `users`, `credentials` (passkeys) and `sessions`: the same cookie keeps working and `POST /api/auth/login` with the password still answers 200 — no `SETUP_SECRET` again. It is idempotent (a second `APAGAR` → 204). The client-side half (IndexedDB drafts, outbox, recordings, chunks) is `clearLocalData()` of plan 05-07.

**LGPD Art. 18 mapping** (R-17): the summary and the two exports are the **confirmation of processing and access** (I, II) and the **portability** (V) of every text the patient wrote; the erase is the **elimination** (IV) of the data and the **elimination of the data processed with consent** (VI); its nulling of `ai_consent_at` is the **revocation of consent** (VIII). Kept audio is named as excluded (D-05) and deleted by the erase (D-06).

**For 05-08:** `GET /api/data/export.json` parses with `JSON.parse` and contains no `password_hash` / `webauthn`; the download's suggested filename is `entre-sessoes-YYYY-MM-DD.json` / `.md` from `Content-Disposition` (`page.waitForEvent('download')`); `POST /api/data/erase` with `{confirm: "apagar"}` answers 422 `confirm_mismatch` and leaves every count unchanged, with `APAGAR` answers 204 and `GET /api/data` is all zeros, `GET /api/notes` `[]`, the session still valid.

## Final verify (Task 4, verbatim)

`cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads`

**Attempt 1** (`task4-full-verify.log`, 21:59:23Z → 22:07:46Z) — `pytest -q` was **SIGTERM'd by the environment at 98 %** (504 of 510 tests done; `CHAIN_EXIT=143`, the reaper 05-01 and 05-02 documented; not a test failure). Before the kill: 502 passed, 1 failed, 1 skipped. The one `F` sits at position #434 of the collection, which is:

```
tests/test_shares.py::test_privacy_scaffold_answers_404_not_500
```

— the stale scaffold assertion of "Gate status". The same chain, run in full on the Task 3 tree (`task3-full-verify.log`, 21:48:21Z → 21:54:52Z, exit 1 at pytest, so the `&&` stopped there):

```
..............................................................F......... [ 86%]
.........s.........................................................      [100%]
>       assert privacy_router.router.routes == []
E       AssertionError: assert [APIRoute(pat...ods=['POST'])] == []
E         Left contains 4 more items, first extra item: APIRoute(path='/api/data', name='get_summary', methods=['GET'])
FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500 - Asse...
CHAIN_EXIT=1
```

— **497 passed, 1 failed, 1 skipped (499 tests)**; the skip is the pre-existing `test_stt_convert::test_real_conversion_of_a_wav_to_flac`. (The project's `addopts = "-q"` plus the plan's `-q` reads as `-qq` and hides the count line; the totals are the progress characters.) The remaining steps of that chain, run on their own on the same tree (`task3-rest-of-chain.log`, 21:58:13Z):

```
All checks passed!
RUFF_CHECK_EXIT=0
103 files already formatted
RUFF_FORMAT_EXIT=0
app/share/logging_filter.py:30: error: No overload variant of "sub" of "Pattern" matches argument types "str", "object"  [call-overload]
Found 1 error in 1 file (checked 67 source files)
MYPY_EXIT=1
0007_shares (head)
ALEMBIC_EXIT=0
```

The mypy error is sibling 05-04's `app/share/logging_filter.py` in flux (Deviation 9); this plan's package on its own: `mypy app/privacy` → `Success: no issues found in 3 source files`.

**Attempt 2** (after the prescribed 30 s, `task4-full-verify-2.log`, 22:09:09Z → 22:18:27Z) — the whole suite ran to 100 %:

```
........................................................................ [ 14%]
........................................................................ [ 28%]
........................................................................ [ 42%]
........................................................................ [ 56%]
........................................................................ [ 70%]
........................................................................ [ 84%]
.F..................s................................................... [ 98%]
......                                                                   [100%]
>       assert privacy_router.router.routes == []
E       AssertionError: assert [APIRoute(pat...ods=['POST'])] == []
E         Left contains 4 more items, first extra item: APIRoute(path='/api/data', name='get_summary', methods=['GET'])
FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500 - Asse...
CHAIN_EXIT=1
```

**508 passed, 1 failed, 1 skipped (510 tests)** — the failure is "Gate status", the skip the pre-existing one. pytest's exit 1 stopped the `&&` chain, so its remaining commands were run on their own on the same final tree (`task4-rest-of-chain.log`, 22:18:38Z):

```
All checks passed!
RUFF_CHECK_EXIT=0
103 files already formatted
RUFF_FORMAT_EXIT=0
Success: no issues found in 67 source files
MYPY_EXIT=0
Success: no issues found in 3 source files
MYPY_PRIVACY_EXIT=0
0007_shares (head)
ALEMBIC_EXIT=0
```

`mypy app` is clean again: the sibling's `logging_filter.py` error of 21:58Z (Deviation 9) was theirs and is gone. **Every command of the chain is green except the one stale assertion of plan 05-01's test file**, whose one-step resolution is under "Gate status".

The plan-level `<verification>` greps on the final tree: `grep -n "password_hash\|webauthn_user_id\|credential_id" backend/app/privacy/service.py` → nothing (exit 1); `grep -rn "TODO\|FIXME\|placeholder" backend/app/privacy backend/tests/test_privacy.py` → nothing.

## Self-Check

- Files: `backend/app/privacy/service.py`, `backend/app/privacy/router.py`, `backend/tests/test_privacy.py` and this SUMMARY exist on disk (`[ -f ]` on each; the three code files are the whole of this plan's footprint: `git status --short` lists ` M backend/app/privacy/router.py`, `?? backend/app/privacy/service.py`, `?? backend/tests/test_privacy.py` — every other modified or untracked backend file belongs to sibling plan 05-04 and was not touched; `git diff -- backend/tests/test_shares.py` is empty).
- Frontmatter: phase 05, plan 05, wave 2, `requirements-completed: [PRV-01, PRV-02]`, `status: complete`, `actuals` measured below, five coverage entries (D1–D4 `pass` / `human_judgment: false`; D5 the plan-level gate, `fail` on the full suite / `pass` on the rest, `human_judgment: true` with its rationale).
- Acceptance criteria re-run: Task 1 — `router.py` contains `/api/data`, `/export.json`, `Content-Disposition`; `service.py` names the password hash only in its docstring's statement of absence and the test asserts the absence in the exported text ✓. Task 2 — `def export_markdown`, `## Notas`, `Texto bruto` present; the single-line escaped title asserted ✓. Task 3 — `/erase` in `router.py`; `ERASE_WORD = "APAGAR"`, `AudioStore(settings).delete`, `ai_consent_at = None` in `service.py`; the `.bin` gone, the user / credential / session rows kept, a new login works, the full pytest count quoted ✓. Task 4 — this SUMMARY carries the four contracts and the D-11 line ✓.
- No git write command was run; no file outside `<files_boundary>` was modified; no new package.

## Self-Check: PASSED (with the plan-level pytest gate red on one out-of-boundary stale test — see "Gate status")

---

*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-26*
