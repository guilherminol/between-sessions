---
phase: 03-sessions-panel
plan: 01
subsystem: api
tags: [fastapi, sqlalchemy, alembic, sqlite, fts5, sqlcipher, aes-gcm, streaming, http-range, pytest]

requires:
  - phase: 02-voice-capture-transcription/02-01
    provides: "notes API with current_user gate and SQLCipher engine factory, Alembic chain (0003 head), tags/note_tags tables with resolve_tags, audio_files + AudioStore (AES-256-GCM, HKDF key), notes_fts FTS5 table with triggers (0001)"
provides:
  - "Migration 0004_sessions_panel: appointments (unique user_id+number), commitments (unique appointment_id+position), note_connections (composite PK, CHECK note_a_id < note_b_id, ON DELETE CASCADE), notes.appointment_id (FK ON DELETE SET NULL, indexed), users.next_appointment_on (String(10)); native ADD/DROP COLUMN only — notes is never rebuilt, so its FTS5 triggers and child rows survive both directions"
  - "ORM: Appointment, Commitment, note_connections (explicit SQL, no relationship), Note.appointment_id/appointment, User.next_appointment_on; NoteStatus = para_levar|citado|rola|nao_rolar (creation still only para_levar); NoteRead gains appointment_id (int|null)"
  - "PATCH /api/notes/{id} {title?, body?, tags?, status?} in any combination (tags replaced as a whole, [] clears; updated_at bumped; 422 'raw_transcript is immutable' when the key is present; extra keys 422; 404 across users)"
  - "GET /api/notes?q=&tag=&status= — FTS5 MATCH with every token escaped as \"token\"* (diacritic/case-insensitive, ORDER BY rank, title hits first), LIKE fallback on OperationalError (never 500), tag filter through Tag.normalized, status filter for the four statuses; q/tag empty = no filter; without params the Phase 2 list is unchanged"
  - "Connections: GET/POST /api/notes/{id}/connections (201 created / 200 already linked, 409 self, 404 other user), DELETE /api/notes/{id}/connections/{other_id} (204 / 404), GET /api/notes/{id}/connections/candidates?q=&limit=6 (1..20) ranked by shared tags desc, FTS5 rank asc nulls last, date desc; {id, title, occurred_at, source, shared_tags, snippet|null}; snippet(notes_fts, -1, '', '', '…', 8) plain text ≤ 120 chars"
  - "Kept audio: GET /api/notes/{id}/audio (200 full body or 206 Content-Range for one valid bytes= range, Accept-Ranges, Cache-Control no-store, Content-Disposition inline, decrypted in memory via StreamingResponse — never FileResponse), DELETE /api/notes/{id}/audio (204, file + row, note text kept)"
  - "Appointments: GET /api/appointments/next → AgendaRead {number, next_appointment_on, commitments, items, rolled_from}; PATCH /api/appointments/next {next_appointment_on: YYYY-MM-DD|null}; POST /api/appointments {held_on, triage[{note_id,status}], resonated?, mood?, commitments?[str]} → 201 AppointmentRead {id, number, held_on, resonated, mood, triage{citado,rola,nao_rolar}, commitments[{id,text,done}], notes[{id,title,status}]} (rolls every para_lever note to rola with appointment_id before applying the triage; 422 foreign/unknown/duplicate triage notes, >10 commitments, out-of-range held_on); GET /api/appointments → TimelineRead {sessions newest first, notes_since, last_held_on}; PATCH /api/appointments/{id} {resonated?, mood?, commitments?[{id?,text,done?,position?}]} (full replace when present); PATCH /api/commitments/{id} {done} → 204"
  - "Tests: backend/tests/test_notes_sheet.py (8), test_connections.py (6), test_audio_playback.py (6), test_appointments.py (10); full suite 202 passed, 1 skipped"
affects: [03-sessions-panel/03-02, 03-sessions-panel/03-03, 03-sessions-panel/03-04, 03-sessions-panel/03-05]

actuals:
  tokens: 30000
  tasks: 4
  commits: 0

tech-stack:
  added: []
  patterns:
    - "FTS5 search: fts_query(q) escapes every whitespace token into \"token\"* (quotes doubled); rank orders results; a LIKE fallback (per-token AND) catches OperationalError so search never 500s"
    - "Candidates: one SQL statement — shared-tag CTE outer-joined to notes, FTS5 match in a CTE (rowid, rank, snippet) outer-joined so non-matching notes keep their place with null rank/snippet"
    - "Canonical pairs: note_connections rows always (min, max); reads join on either direction with OR; existence pre-check instead of IntegrityError so the session is never poisoned"
    - "Streaming playback: parse_range(header, total) → (start, end) | None; one valid bytes= range → 206 StreamingResponse with Content-Range/Content-Length; anything else → 200 full body"
    - "Close session: one request transaction — validate triage notes (owner + exists, no duplicates), number = max+1, bulk roll para_lever → rola with appointment_id, triage updates, commitments with position = index"
    - "Migration safety on SQLite: tables that are FK parents (notes, users) only ever get native ALTER TABLE ADD/DROP COLUMN (op.execute with inline REFERENCES); batch mode would rebuild and cascade"

key-files:
  created:
    - backend/alembic/versions/0004_sessions_panel.py
    - backend/app/connections/__init__.py
    - backend/app/connections/service.py
    - backend/app/connections/router.py
    - backend/app/appointments/__init__.py
    - backend/app/appointments/service.py
    - backend/app/appointments/router.py
    - backend/tests/test_notes_sheet.py
    - backend/tests/test_connections.py
    - backend/tests/test_audio_playback.py
    - backend/tests/test_appointments.py
  modified:
    - backend/app/models.py
    - backend/app/schemas.py
    - backend/app/main.py
    - backend/app/notes/service.py
    - backend/app/notes/router.py
    - backend/app/notes/repository.py
    - backend/tests/test_notes.py
    - backend/tests/test_db_encryption.py

key-decisions:
  - "Status code is para_levar everywhere (plan/research/UI-spec spelling para_lever is a typo, confirmed by the orchestrator); NoteCreate.status stays Literal[para_levar] so POST still refuses citado (Phase 1 test), while NoteStatus/NOTE_STATUSES carry the four values for PATCH and the filters"
  - "notes.appointment_id is added with a native ALTER TABLE … ADD COLUMN … REFERENCES … ON DELETE SET NULL through op.execute: Alembic's add_column with a ForeignKey raises NotImplementedError on SQLite outside batch mode, and batch mode would copy-and-move notes (dropping the FTS5 triggers and cascading into note_tags/audio_files). Verified on a populated Phase 2 database: no table rebuild, child rows and triggers intact both ways"
  - "NoteRead exposes appointment_id (int|null): the sibling plan 03-02 (already committed) parses it as z.number().nullable(); the existing frontend noteSchema is a plain z.object (unknown keys stripped), so the field is additive and the Phase 2 list is otherwise unchanged"
  - "GET /api/notes keeps the Phase 2 manual status validation (unknown → 422 'unknown status') and treats empty q/tag/status as no filter: plan 03-04 calls searchNotes({q: '', tag}) when the search box is cleared"
  - "Candidates keep non-matching notes when q is given (after the matching ones, with snippet null) — the truth's 'snippet … else null' implies it — ordered shared desc, rank asc nulls last, date desc; the snippet keeps the note's original casing (the match is case-insensitive)"
  - "link/unlink pre-check the pair (_pair) instead of catching IntegrityError: a failed flush would leave the session needing a rollback"
  - "read_audio_bytes/delete_audio_only take settings (AudioStore needs db_key and audio_dir), like attach_audio and delete_note"
  - "The commitments route lives on a second router (appointments.commitments_router, prefix /api/commitments) so the appointments router keeps prefix=/api/appointments with get('/next'), patch('/next'), post(''), patch('/{appointment_id}'); /next is registered before /{appointment_id}"
  - "AppointmentUpdate and NoteUpdate forbid extra keys (422); resonated/mood accept null to clear; the commitments list is a full replace where an entry with one of the session's ids keeps its row (and its done flag unless sent); an explicit position wins ties against the list index"
  - "'Latest appointment' = highest number (most recently closed); last_held_on/notes_since use the max held_on instant; with no sessions notes_since is the whole history"
  - "main.py binds the router modules as `connections` and `appointments` (include_router(connections.router) / include_router(appointments.router)) to match the plan's verification greps"

patterns-established:
  - "notes.repository.newest_first() is the single ordering helper (julianday desc, id desc) shared by the list, the search fallback, connections and the agenda"
  - "notes.repository.fts_query() is the single FTS5 escaping helper shared by search and candidates"
  - "Service functions raise HTTPException with short English details; every reader filters by user_id and answers 404 for foreign ids"
  - "Tests exercise cross-user isolation at the service layer with a second User created through db_session (same pattern as test_audio_store)"

requirements-completed: [AGD-01, AGD-02, AGD-03, AGD-04, AGD-05, PST-01]

coverage:
  - id: D1
    description: "Migration 0004_sessions_panel and models: appointments, commitments, note_connections, notes.appointment_id, users.next_appointment_on; upgrade/downgrade round trip on the encrypted engine keeps the FTS5 triggers and child rows"
    requirement: AGD-02
    verification:
      - kind: unit
        ref: "backend/tests/test_appointments.py#test_migration_0004_round_trip, #test_models_map_the_tables; backend/tests/test_db_encryption.py#test_alembic_migrates_an_empty_encrypted_file (head 0004_sessions_panel)"
        status: pass
  - id: D2
    description: "PATCH /api/notes/{id}: title/body/tags/status in any combination, raw_transcript immutable (422), limits, 404 across users"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "backend/tests/test_notes_sheet.py#test_patch_updates_title_body_tags_and_status, #test_patch_refuses_raw_transcript, #test_patch_validates_limits, #test_patch_is_isolated_per_user"
        status: pass
  - id: D3
    description: "GET /api/notes?q=&tag=&status=: FTS5 search diacritic/case-insensitive ranked with title hits first, escaped tokens never 500, LIKE fallback, tag/status filters, Phase 2 list unchanged without params"
    requirement: AGD-03
    verification:
      - kind: unit
        ref: "backend/tests/test_notes_sheet.py#test_search_is_diacritic_insensitive_and_ranks_title_first, #test_search_syntax_error_falls_back_to_like, #test_search_filters_by_tag_and_status, #test_list_without_params_is_unchanged; backend/tests/test_notes.py#test_count_only_and_status_filter"
        status: pass
  - id: D4
    description: "Bidirectional canonical connections (201/200/409/404, 204 unlink, cascade on note delete) and local candidates ranked by shared tags, FTS5 rank and date with plain-text snippets"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "backend/tests/test_connections.py#test_link_is_bidirectional_and_idempotent, #test_self_link_is_409_and_foreign_note_404, #test_unlink_removes_both_sides, #test_deleting_a_note_removes_its_connections, #test_candidates_rank_shared_tags_then_search"
        status: pass
  - id: D5
    description: "Kept-audio streaming playback (200 full / 206 single range / 200 otherwise, no-store, inline, decrypted in memory) and audio-only deletion that keeps the note text; plaintext never on disk"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "backend/tests/test_audio_playback.py#test_get_audio_streams_full_body_with_no_store, #test_range_request_returns_206_slice, #test_invalid_or_unsatisfiable_range_returns_200, #test_parse_range_unit, #test_audio_404_without_audio_or_for_another_user, #test_delete_audio_only_keeps_the_note"
        status: pass
  - id: D6
    description: "Close a session: numbering, automatic roll of pending notes, triage statuses and counts, commitments in order, 422 for foreign/unknown notes and limits"
    requirement: PST-01
    verification:
      - kind: unit
        ref: "backend/tests/test_appointments.py#test_close_session_triages_rolls_pending_and_numbers_sessions, #test_close_session_rejects_foreign_or_unknown_notes_and_too_many_commitments"
        status: pass
  - id: D7
    description: "Next agenda (number, optional date, last commitments, pending then rola items, rolled_from), timeline (sessions newest first, notes since the latest, last_held_on), later editing of resonated/mood/commitments, commitment done toggle"
    requirement: AGD-01
    verification:
      - kind: unit
        ref: "backend/tests/test_appointments.py#test_next_agenda_starts_at_session_1_with_para_lever_items, #test_timeline_lists_sessions_newest_first_with_notes_since, #test_edit_session_resonated_mood_and_commitments, #test_commitment_done_toggles, #test_next_date_patch, #test_appointments_routes_require_a_session"
        status: pass
  - id: D8
    description: "Real phone check of kept-audio playback through the authenticated route (Android/iOS, both themes) and of the post-session flow end to end"
    requirement: AGD-01
    verification: []
    human_judgment: true
    rationale: "Manual-only verification listed in 03-VALIDATION.md (owner, after deploy); recorded in 03-05-SUMMARY.md as the D-12-style gate."

duration: 55min
completed: 2026-12-24
status: complete
---

# Phase 3: Sessions Panel — Plan 03-01 Summary

**Backend serves the sessions panel in 202 green tests: editable notes with an immutable raw transcript, FTS5 search with tag/status filters, canonical bidirectional connections with locally ranked candidates, in-memory kept-audio streaming with Range support and audio-only deletion, and the therapy-session record (numbered close with automatic rolling, next agenda, timeline, later editing, next date)**

## Performance

- **Duration:** 55 min
- **Started:** 2026-12-24T00:20Z
- **Completed:** 2026-12-24T01:15Z
- **Tasks:** 4 (all executed with strict TDD)
- **Files modified:** 19 (11 new, 8 modified)

## Accomplishments

- Migration `0004_sessions_panel` adds `appointments`, `commitments`, `note_connections`, `notes.appointment_id` and `users.next_appointment_on` with native `ALTER TABLE` only; the round trip (head → 0003 → head) is proven on the encrypted engine with the FTS5 triggers and existing `note_tags`/`audio_files` rows intact.
- Notes: `PATCH /api/notes/{id}` (title, clean text, tags, status; `raw_transcript is immutable` → 422) and `GET /api/notes?q=&tag=&status=` over FTS5 with escaped tokens, `rank` ordering and a LIKE fallback that keeps search answering.
- Connections: one canonical row per pair (`a < b`), listed from both sheets, linked/unlinked in one tap (201/200/409/404/204), removed with the note; candidates ranked by shared tags, then FTS5 `rank`, then date, with plain-text `snippet()` excerpts — nothing leaves the server.
- Kept audio: `GET /api/notes/{id}/audio` decrypts per request and streams (200 full, 206 for one valid `bytes=` range, 200 otherwise) with `Accept-Ranges`, `no-store` and `inline`; `DELETE /api/notes/{id}/audio` erases file + row and keeps the text; `FileResponse` is never used.
- Appointments: `POST /api/appointments` numbers the session, rolls every `para_levar` note to `rola` with the new `appointment_id`, applies the triage and stores the commitments in one transaction; `GET /api/appointments/next`, `GET /api/appointments`, `PATCH /api/appointments/{id}`, `PATCH /api/commitments/{id}` and `PATCH /api/appointments/next` complete the panel.
- Gates: `pytest` 202 passed / 1 skipped (30 new), `ruff check` + `ruff format --check` clean, `mypy` strict clean on 43 files, `alembic upgrade head && alembic current` → `0004_sessions_panel (head)` on both a fresh file and a file migrated to the Phase 2 head.

## D-11 package gate

**Informational: no new package.** Nothing was installed (`uv add`, `npm install`, `apt` untouched); `pyproject.toml` and `uv.lock` are unchanged. FTS5, the `cryptography` AES-GCM store, Alembic, FastAPI/Starlette `StreamingResponse` and pytest were already locked (RESEARCH § 3).

## Task Commits

None by this executor — the orchestrator commits per plan after the wave (hard rule of this run: no git writes). The change set is 8 modified files plus 8 new paths under `backend/` (`git status` at hand-off).

## Files Created/Modified

- `backend/alembic/versions/0004_sessions_panel.py` - revision 0004 (down_revision `0003_voice_tags_audio`): appointments, commitments, note_connections, `notes.appointment_id` + `ix_notes_appointment_id`, `users.next_appointment_on`; downgrade in reverse with native `DROP COLUMN`.
- `backend/app/models.py` - `Appointment`, `Commitment`, `note_connections` table, `Note.appointment_id`/`Note.appointment`, `User.next_appointment_on`.
- `backend/app/schemas.py` - `NoteStatus` (four statuses), `NoteCreateStatus`, `NoteUpdate`, `NoteRead.appointment_id`, `ConnectionCreate/ConnectionRead/CandidateRead`, `Mood`, `TriageItem`, `AppointmentCreate`, `CommitmentInput`, `AppointmentUpdate`, `CommitmentDone`, `NextDateUpdate/NextDateResponse`, `CommitmentRead`, `TriageCounts`, `SessionNoteRef`, `AppointmentRead`, `AgendaRead`, `TimelineRead`.
- `backend/app/notes/repository.py` - `fts_query`, `newest_first`, `apply_filters`, `list_for_user(…, tag, q)` with the FTS5 path and the LIKE fallback, the typed `notes_fts` table.
- `backend/app/notes/service.py` - `update_note`, `search_notes`, `read_audio_bytes`, `delete_audio_only`, `parse_range`; `delete_note` removes the note's connections.
- `backend/app/notes/router.py` - `PATCH /{note_id}`, `q/tag/status` on `GET ""`, `GET/DELETE /{note_id}/audio` (`StreamingResponse`).
- `backend/app/connections/{__init__,service,router}.py` - `canonical_pair`, `link`, `unlink`, `list_connections`, `candidates`; routes under `/api/notes/{id}/connections[/candidates|/{other_id}]`.
- `backend/app/appointments/{__init__,service,router}.py` - `next_agenda`, `set_next_date`, `close_session`, `timeline`, `edit_session`, `set_commitment_done`, `to_appointment_read`; `/api/appointments` router + `/api/commitments` router.
- `backend/app/main.py` - includes the connections and appointments routers (+ the commitments router).
- `backend/tests/test_notes_sheet.py`, `test_connections.py`, `test_audio_playback.py`, `test_appointments.py` - the four new modules (30 tests).
- `backend/tests/test_notes.py` - `status=citado` is a valid filter now (200); an unknown status stays 422.
- `backend/tests/test_db_encryption.py` - head pin `0004_sessions_panel` and the three new tables (as Phase 2 did for 0003).

## Decisions Made

See `key-decisions` in the frontmatter. The three that matter most for the other plans: the status code is `para_levar`; `NoteRead` carries `appointment_id` (null until a session moves the note; a note keeps the id of the session that last moved it, so a note rolled in session 1 and still `rola` after session 2 shows `appointment_id: 1` while the agenda's `rolled_from` is 2); and candidates include non-matching notes after the matching ones when a query is given.

## TDD evidence

Commands run from `backend/` with the `.venv` binaries (`pyproject` already sets `addopts = "-q"`, so `pytest -p no:warnings` prints the single-`-q` summary line the plan's checks read).

**Task 1 — migration + models**
- RED: `.venv/bin/python -m pytest tests/test_appointments.py -p no:warnings` →
  `FAILED tests/test_appointments.py::test_migration_0004_round_trip - AssertionError: {'appointments', 'note_connections', 'commitments'} not in tables` ·
  `FAILED tests/test_appointments.py::test_models_map_the_tables - AssertionError` · `2 failed in 1.29s`
- GREEN: `pytest tests/test_appointments.py tests/test_db_encryption.py -p no:warnings` → `8 passed in 26.39s`; `.venv/bin/alembic upgrade head && .venv/bin/alembic current` → `0004_sessions_panel (head)`; `ruff check` / `ruff format --check` / `mypy app` clean.

**Task 2 — note update + FTS5 search + filters**
- RED: `pytest tests/test_notes_sheet.py tests/test_notes.py -p no:warnings` → `ImportError: cannot import name 'NoteUpdate' from 'app.schemas'` · `1 error in 0.19s`; behavioural RED on the contract change: `pytest tests/test_notes.py -p no:warnings` → `FAILED tests/test_notes.py::test_count_only_and_status_filter - AssertionError` (`status=citado` answered 422 before Phase 3) · `1 failed, 9 passed in 7.50s`
- GREEN: `pytest tests/test_notes_sheet.py tests/test_notes.py tests/test_tags.py -p no:warnings` → `32 passed in 77.09s` (after REFACTOR `32 passed in 81.54s`); `ruff`/`format`/`mypy` clean; greps: `raw_transcript is immutable` in `schemas.py`, `MATCH` ×2 and `ilike` ×2 in `repository.py`.

**Task 3 — connections, candidates, audio playback/erase**
- RED: `pytest tests/test_connections.py tests/test_audio_playback.py -p no:warnings` → `ModuleNotFoundError: No module named 'app.connections'` · `ImportError: cannot import name 'delete_audio_only' from 'app.notes.service'` · `2 errors in 0.50s`
- GREEN: `pytest tests/test_connections.py tests/test_audio_playback.py tests/test_notes_voice.py -p no:warnings` → `18 passed in 33.65s` (after REFACTOR `18 passed in 31.40s`); greps: `FileResponse` 0 in `notes/router.py`, `StreamingResponse` 3, `canonical_pair` 4, `include_router(connections.router)` 1.

**Task 4 — appointments**
- RED: `pytest tests/test_appointments.py -p no:warnings` → `ModuleNotFoundError: No module named 'app.appointments'` · `1 error in 1.06s`
- GREEN: `pytest tests/test_appointments.py -p no:warnings` → `10 passed in 9.17s`; greps: `status == "para_levar"` 1 in `appointments/service.py`, `include_router(appointments.router)` 1, `/next` 2.

**Final gates**
- `pytest -p no:warnings` → `202 passed, 1 skipped in 108.25s` (baseline before this plan: 172 passed, 1 skipped; the skip is the pre-existing ffmpeg conversion test)
- `ruff check app tests` → `All checks passed!` · `ruff format --check app tests` → `68 files already formatted` · `mypy app` → `Success: no issues found in 43 source files`
- `alembic upgrade head && alembic current` → `0004_sessions_panel (head)` on a fresh file and on a file first migrated to `0003_voice_tags_audio`; `alembic downgrade 0003_voice_tags_audio && alembic current` → `0003_voice_tags_audio`
- `grep -rn "FileResponse" app --include=*.py` → only the pre-existing `app/spa.py` (static index), nothing under `notes/`

## Deviations from Plan

**1. [Correction] Status code `para_levar`, not `para_lever`**
- **Found during:** all tasks (orchestrator correction mid-run).
- **Issue:** the plan/research/UI-spec spell the pending status `para_lever`; the shipped code and database use `para_levar`.
- **Fix:** `para_levar` everywhere in the backend (`NoteStatus`, the roll filter, tests). Display names unchanged.

**2. [Rule 3 - Blocking] `notes.appointment_id` cannot be a generic `op.add_column` with a `ForeignKey` on SQLite**
- **Found during:** Task 1.
- **Issue:** Alembic raises `NotImplementedError: No support for ALTER of constraints in SQLite dialect` outside batch mode; batch mode demands a named constraint and would copy-and-move `notes` — dropping the FTS5 triggers of migration 0001 and cascading into `note_tags`/`audio_files` (`PRAGMA foreign_keys = ON`).
- **Fix:** `op.execute("ALTER TABLE notes ADD COLUMN appointment_id INTEGER REFERENCES appointments (id) ON DELETE SET NULL")`; downgrade uses native `DROP COLUMN` (SQLite 3.55 in sqlcipher3). Proven on a populated Phase 2 database: no `_tbl_tmp`, no `DROP TABLE`, child rows and triggers intact both ways.
- **Verification:** `test_appointments.py#test_migration_0004_round_trip`; `test_db_encryption.py` (FTS5 still matches after the round trip).

**3. [Rule 3 - Blocking] `NoteRead` gains `appointment_id` although the truth says "byte-identical to Phase 2"**
- **Found during:** final review (plan 03-02 landed meanwhile).
- **Issue:** 03-02's `noteSchema` parses `appointment_id: z.number().nullable()` on every note; without the field the 03-05 integration would fail.
- **Fix:** additive `appointment_id: int | None` on `NoteRead` (null until a session moves the note). The existing frontend `noteSchema` is a plain `z.object` (unknown keys stripped), so Phase 2 consumers are unaffected; every other field, order and header of `GET /api/notes` is unchanged (`test_list_without_params_is_unchanged`).

**4. [Rule 3 - Blocking] Two Phase 2 assertions conflict with the Phase 3 contract**
- `tests/test_db_encryption.py` pins the Alembic head → updated to `0004_sessions_panel` plus the three new tables (orchestrator-approved; Phase 2 did the same for 0003).
- `tests/test_notes.py#test_count_only_and_status_filter` asserted `status=citado` → 422; the contract makes `citado` a valid filter → now 200, with an unknown status still 422.

**5. [Rule 1 - Design] `NoteCreate.status` stays `Literal["para_levar"]`**
- The plan says `NoteStatus = Literal[… four …]` and `NoteCreate.status: NoteStatus`; the Phase 1 test `test_invalid_payload_is_rejected` requires 422 for `status: citado` on `POST /api/notes` (notes are created pending; AGD-02). A separate `NoteCreateStatus` keeps both true.

**6. [Rule 1 - Design] `GET /api/notes` status filter keeps the Phase 2 manual validation instead of the `NoteStatus` annotation**
- Empty `q`/`tag`/`status` are treated as "no filter" (plan 03-04 calls `searchNotes({q: '', tag})` when the box is cleared); a `Literal` annotation would turn `?status=` into a 422.

**7. [Rule 1 - Bug] `snippet(notes_fts, '', '', '…', 8)` (5 arguments) raises `wrong number of arguments to function snippet()`**
- **Fix:** the 6-argument form `snippet(notes_fts, -1, '', '', '…', 8)` (`-1` auto-selects the column with the match); the excerpt is truncated to 120 code points server-side.

**8. [Rule 1 - Design] Smaller contract details the plan left open**
- `link`/`unlink` pre-check the pair instead of catching `IntegrityError` (a failed flush poisons the session).
- `read_audio_bytes`/`delete_audio_only` take `settings` (the `AudioStore` needs the key and directory).
- `AppointmentUpdate` forbids extra keys (422 for `number`, `held_on`, …) like `NoteUpdate`; `CommitmentInput` also accepts `position`, which wins ties against the list index; an entry with one of the session's `id`s keeps its row.
- The commitments route is a second router (`appointments.commitments_router`, prefix `/api/commitments`) so the appointments router keeps `prefix="/api/appointments"` with `get("/next")`, `patch("/next")`, `post("")`, `patch("/{appointment_id}")`; `/next` is registered before `/{appointment_id}`.
- `main.py` binds the router modules as `connections` and `appointments` (`include_router(connections.router)`) instead of the older `x_router` alias, so the plan's literal verification greps hold.
- With no closed session, `GET /api/appointments` returns every note in `notes_since` (the whole history is "since the beginning").
- Candidate ordering: notes that do not match `q` stay in the list after the matching ones (null rank/snippet), per the truth's "snippet … else null".

---

**Total deviations:** 8 (1 correction, 3 blocking, 4 design)
**Impact on plan:** No scope creep; every truth holds with the two documented wording adjustments (`para_levar`, additive `appointment_id`).

## Issues Encountered

- Alembic on SQLite refuses FK-carrying `add_column` outside batch mode and batch mode would rebuild the parent table — solved with the native DDL (deviation 2) and a probe that captured every DDL statement on a populated Phase 2 database before writing the migration.
- FTS5 never raises a syntax error on escaped tokens (even `""*`, `"*"*`, `"]["*` parse), so the LIKE fallback cannot be reached through the API; `test_search_syntax_error_falls_back_to_like` monkeypatches `repository.fts_query` to return a genuinely invalid expression (`'"'`) and proves the 200 + LIKE path, next to the API-level "never 500" checks on raw `AND OR -`, `"`, `NEAR(a b)`, `(`, `-`, `*`.
- `mypy` strict rejects `Session.execute(delete(...)).rowcount` and a dynamic `select(*columns)` list; both were restructured (existence pre-check; explicit typed columns per branch) rather than ignored.
- `pyproject` already sets `addopts = "-q"`, so the plan's `pytest -q` runs as `-qq` and hides the summary line; runs used `pytest -p no:warnings` (single `-q` from `addopts`) to expose the counts.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plans 03-02/03-03/03-04 and the 03-05 wiring can rely on the shapes in `provides`; what the frontend must know about the final API:
  - `NoteRead` is the Phase 2 note plus `appointment_id: number | null` — the id of the session that **last moved** the note (rolled or triaged), `null` until then. `GET /api/notes/{id}`, every list, the agenda `items` and `notes_since` all carry it. `AppointmentRead.notes` is the smaller `{id, title, status}`.
  - Status codes: `para_levar`, `citado`, `rola`, `nao_rolar` (display names `Para levar` / `Citado` / `Rola` / `Não rolar`). `POST /api/notes` still accepts only `para_levar` (or no status).
  - `PATCH /api/notes/{id}`: `tags` replaces the whole list (`[]` clears); `title`/`body` must be non-blank (1–80 / 1–20000); `tags` ≤ 10 names of 1–40 chars; unknown keys (including `raw_transcript`) are 422 — the detail for the raw transcript is `raw_transcript is immutable` inside FastAPI's validation error body.
  - `GET /api/notes`: `q` (≤ 200 chars, FTS5: phrase + prefix per token, AND between tokens, ranked title-first), `tag` (≤ 40 chars, matched through `normalized`), `status` (one of the four). Empty values mean "no filter". `count_only=1` keeps answering `{count}`.
  - Connections: `POST …/connections` answers **201 on first link and 200 when already linked**, both with the connection list of `{note_id}` (newest first). `DELETE …/connections/{other_id}` is 204 or 404. Candidates: `?q=&limit=6` (`limit` 1–20, default 6) → `[{id, title, occurred_at, source, shared_tags, snippet}]`, ordered by `shared_tags` desc → FTS5 rank (matching first) → date desc; `snippet` is `null` without `q` or when the note did not match, otherwise the original-cased excerpt (≤ 120 chars) — lower-case it before comparing with the query.
  - Audio: `GET /api/notes/{id}/audio` → 200 with the full body, `Content-Type` = the stored mime (`audio/webm` …), `Content-Length`, `Accept-Ranges: bytes`, `Cache-Control: no-store`, `Content-Disposition: inline`; 206 + `Content-Range` only for one valid `bytes=` range; 404 without audio. `DELETE …/audio` → 204 / 404, then `has_audio` is false.
  - Appointments: `GET /api/appointments/next` → `{number, next_appointment_on (YYYY-MM-DD | null), commitments: [{id, text, done}] (of the latest session), items: NoteRead[] (para_levar by date desc, then rola), rolled_from (latest session number | null)}`. `POST /api/appointments` → 201 `AppointmentRead`; `held_on` is an ISO 8601 instant (offset preserved; naive is read as UTC; outside 2000…+1 year → 422), `triage` ≤ 200 items with status `citado|rola|nao_rolar`, `commitments` ≤ 10 strings of 1–120 chars after trim, `resonated` ≤ 2000 (trimmed, blank → null), `mood` `mais_leve|pensativo|mexido|cansado`. `GET /api/appointments` → `{sessions (highest number first), notes_since (notes dated after the latest held_on, newest first — all notes when no session exists), last_held_on (ISO | null)}`. `PATCH /api/appointments/{id}` accepts only `resonated`/`mood`/`commitments` (null clears; `commitments` present = full replace; `[{id?, text, done?, position?}]`). `PATCH /api/commitments/{id}` `{done}` → 204 / 404. `PATCH /api/appointments/next` requires the key `next_appointment_on` (`YYYY-MM-DD` or null) and answers `{next_appointment_on}`.
  - Error bodies are FastAPI's: path/service errors `{"detail": "<english>"}` (`note not found`, `unknown status`, `cannot connect a note to itself`, `connection not found`, `appointment not found`, `commitment not found`, `unknown note in triage`, `duplicate note in triage`); validation errors are the `{"detail": [{loc, msg, …}]}` list.
- Blockers: none for the backend. Real-device playback and the end-to-end post-session flow remain the manual gate recorded in 03-05.

---
*Phase: 03-sessions-panel*
*Completed: 2026-12-24*
