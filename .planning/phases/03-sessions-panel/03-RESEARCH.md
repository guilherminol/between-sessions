# Phase 03 — Research: Sessions Panel (Agenda, Timeline & Post-Session)

**Gathered:** 2026-12-24 (before `03-*-PLAN.md`; stack already in place from Phases 1–2)
**Scope:** the eleven owner decisions in `03-CONTEXT.md` (D-01…D-12) and the surfaces of Sketch 007.

## 1. Decisions this research settles (for the planner)

| # | Question from the context | Answer | Why (evidence below) |
|---|---|---|---|
| R-1 | How does the note sheet edit title/body while `raw_transcript` stays immutable? | `PATCH /api/notes/{id}` accepts `title`, `body`, `tags`, `status`; a body containing `raw_transcript` is refused with 422 | Phase 2 made `raw_transcript` write-once; the column is untouched by the update path |
| R-2 | Where does the therapy-session data live (the auth table is already called `sessions`)? | New table `appointments` (never `sessions`), plus `commitments` and `note_connections`; `users.next_appointment_on` for the optional date | Name clash with `sessions` (auth) in `models.py`; `appointments` reads naturally in PT-BR as "consulta" |
| R-3 | How are connections bidirectional in one tap? | One row `note_connections(note_a_id, note_b_id)` with `a < b`; reads union both directions; unique pair | Self-referential many-to-many through an association table (SQLAlchemy docs § Join Conditions for Self-Referential Many-to-Many); the canonical ordering halves the index |
| R-4 | How does search work without a new index? | `notes_fts MATCH :query ORDER BY rank` (the FTS5 table and triggers from migration 0001, `unicode61 remove_diacritics 2`) | SQLite docs: `rank` equals `bm25()` with no args and is faster to sort by; the tokenizer already strips diacritics (verified in `0001_initial.py`) |
| R-5 | How are connection candidates ranked locally (D-08)? | SQL: shared tags first (`COUNT(note_tags ∩)`), then FTS5 `rank` when the drawer has a query, then date; limit 6 | Zero cost, nothing leaves the server; the planner may tune the limit |
| R-6 | How is kept audio played without touching the service worker cache or disk? | `GET /api/notes/{id}/audio` decrypts on demand and streams with manual single-range `206` support; `Cache-Control: no-store` already applies to `/api`; the client fetches with `credentials: 'include'` into a Blob URL for `<audio>` | FastAPI `FileResponse` supports Range but needs a path — plaintext must never touch the `read_only` rootfs; `StreamingResponse` of the decrypted slice keeps the bytes in memory (≤ ~5 MB at 10 min / 64 kbps) |
| R-7 | Does dictation in the post-session step 2 need anything new? | No: reuse `useRecorder` + `RecordingPanel` (Phase 2) and `POST /api/transcriptions`; the cleaned text lands in the textarea | Same engine, same `STTProvider`; no new package |
| R-8 | How does the agenda roll pending items automatically? | `POST /api/appointments` sets every `para_lever` note of the user to `rola` with `appointment_id = <closed session>`; triaged notes take their chosen status | AGD-02, D-09 |
| R-9 | Are any new npm/PyPI packages needed? | **None.** Everything uses React 19, react-router, zod, idb, FastAPI, SQLAlchemy, Alembic, pydantic, cryptography (already locked) | Package Legitimacy Audit below: zero new dependencies → the D-11 gate is informational in this phase |
| R-10 | Can the real-iPhone and Samsung findings of Phase 2 be reused? | Yes: auto-pause on hidden, capitalized tags, `displayTag`/`normalizeTag`, `color-scheme` per appearance | Phase 2 polish on `main` (2026-12-23) |

## 2. Verified facts (sources consulted on 2026-12-24)

### SQLite FTS5 (docs: sqlite.org/fts5.html, through Context7 `/websites/sqlite_docs`)
- `SELECT … FROM ft WHERE ft MATCH ? ORDER BY rank` is the recommended relevance ordering; `rank` holds the same value as `bm25()` with no arguments and is faster, especially with `LIMIT`. Lower is better.
- `bm25(table, w1, w2, …)` weights columns (e.g. title 10 × body) — available if the planner wants title hits to win.
- `snippet(table, '<b>', '</b>', '…', N)` returns a short excerpt with the match highlighted (used for the "trecho parecido" hint; strip the markers for the API, or return plain text).
- The project's table (`backend/alembic/versions/0001_initial.py`) is `notes_fts(title, body)` with `tokenize='unicode61 remove_diacritics 2'` and triggers for insert/update/delete — no new index or migration for search.
- **Pitfall:** a user query is an FTS5 expression (`"`, `*`, `NEAR`, `-`): `MATCH` raises `sqlite3.OperationalError: fts5: syntax error` on input like `"` or `AND`. Escape by splitting on whitespace and wrapping each token as `"token"*` (phrase + prefix), dropping empty tokens.
- **Pitfall:** `ORDER BY rank` requires the `rank` column to be selectable from the FTS table in the same statement (`SELECT n.*, notes_fts.rank FROM notes_fts JOIN notes n ON n.id = notes_fts.rowid WHERE notes_fts MATCH ? ORDER BY notes_fts.rank`); the `rowid` mapping to `notes.id` is what the triggers maintain.

### FastAPI responses (docs: fastapi.tiangolo.com/reference/responses, Context7 `/websites/fastapi_tiangolo`)
- `FileResponse(path, headers, media_type, filename, background=BackgroundTask)` streams a file with `Content-Length`, `Last-Modified`, `ETag` and **supports range requests** — but it needs a filesystem path (plaintext on disk is not acceptable for kept audio, see R-6).
- `StreamingResponse(content, status_code=206, headers={...}, media_type=...)` with a one-shot iterator over the decrypted slice; the planner sets `Content-Range`, `Accept-Ranges: bytes`, `Content-Length`, `Content-Disposition: inline`.
- Starlette does not parse `Range` for `StreamingResponse`; the route parses a single `bytes=start-end` range itself (invalid or multiple ranges → 200 with the full body, per RFC 9110 §14.2 a server MAY ignore Range).

### SQLAlchemy 2.0 self-referential many-to-many (docs: docs.sqlalchemy.org/en/20/orm/join_conditions.html, Context7 `/websites/sqlalchemy_en_20_orm`)
- Pattern: `relationship("Note", secondary=note_connections, primaryjoin=Note.id == note_connections.c.a_id, secondaryjoin=Note.id == note_connections.c.b_id, backref="…")`; `backref` reverses the joins for the other direction. The planner may keep this in explicit queries instead (`SELECT … WHERE a_id = :id UNION … WHERE b_id = :id`), which is simpler to test and avoids `lazy` surprises — recommended: explicit SQL in the service, no ORM relationship for connections.
- Composite primary key on the association table (`Column('a_id', ForeignKey('notes.id'), primary_key=True)`, same for `b_id`) plus `CheckConstraint('a_id < b_id')`.

### Existing code the phase extends (read on 2026-12-24)
- `backend/app/notes/router.py`: `POST /api/notes`, `GET /api/notes`, `GET/DELETE /api/notes/{id}`, `POST /api/notes/{id}/audio`; `service.py`: `create_note` (idempotent on `client_id`), `resolve_tags`, `to_read`, `delete_note` (audio cascade), `attach_audio`.
- `backend/app/audio/store.py`: `save`, `delete`, `read(db, user, note_id) -> (AudioFile, bytes)` (added in Phase 2 for tests/export — the playback route reuses it), `sweep_orphans`.
- `backend/app/models.py`: `Note.status` (`String(32)`, default `para_lever`), `Note.tags` (`note_tags`, ordered by `lower(name)`), `AudioFile` (1:1), the **auth** `Session` model (`__tablename__ = "sessions"`).
- `frontend/src/features/voice/ui/TagEditor.tsx` + `tagRules.ts` (`displayTag`, `normalizeTag`, `validateTag`, 10-tag limit) — reused as is by the note sheet.
- `frontend/src/features/voice/lib/useRecorder.ts` + `ui/RecordingPanel.tsx`: the recorder hook (chunks to IndexedDB, auto-pause on hidden) and the recording UI; `transcribe.ts` wraps `POST /api/transcriptions`.
- `frontend/src/features/inbox/useNotes.ts`: merges server notes and outbox cards; `NoteCard.tsx` renders tags through `displayTag`; `NoteList.tsx`.
- `frontend/src/features/sessions/SessionsPage.tsx`: placeholder ("Suas sessões chegam na próxima fase") replaced by this phase.
- `frontend/src/lib/appearance.ts` + `styles/tokens.css`: both themes; every new CSS uses tokens only; `e2e/a11y-*.spec.ts` run axe in light and dark through `page.emulateMedia`.

### Browser facts that matter for the note sheet
- `<audio controls>` with a Blob URL (`URL.createObjectURL(blob)`) is the most accessible player (native keyboard/AT support); revoke the URL on unmount. Fetching the bytes with `credentials: 'include'` works because the API is same-origin and the service worker never caches `/api` (`navigateFallbackDenylist: [/^\/api\//]`, no runtime caching route — verified in `vite.config.ts`).
- `contenteditable` (used in the sketch) is an a11y hazard (axe rules `aria-required-parent`, screen-reader caret bugs); the app uses **textareas styled as text** with an explicit `Salvar alterações` / `Cancelar` pair — calmer and testable.
- Editable cards on the agenda must not carry an `aria-label` that differs from their content (axe `label-content-name-mismatch`, found by the Sketch 007 harness): the card's text is the accessible name; "abre a nota" is said in the section hint.

## 3. Package Legitimacy Audit (D-11)

**New npm dependencies: none. New PyPI dependencies: none.** No `uv add`, `npm install` or `apt-get install` is needed: FTS5, the audio decrypt (`cryptography` AESGCM), Alembic migrations and the React/Vitest/Playwright/axe stack are already locked. The D-11 checkpoint in plan 03-01 is therefore **informational** (recorded in the SUMMARY); execution does not stop.

## 4. Pitfalls (from the project's own history + the facts above)

1. **FTS5 syntax errors** on free text — escape every token (`"…"*`), catch `sqlite3.OperationalError` and fall back to `LIKE` on `title`/`body` so search never 500s.
2. **Auth `sessions` vs therapy sessions** — never name the new model `Session`; use `Appointment` (`appointments`).
3. **Status vocabulary** stays in the existing `notes.status` column (`para_lever`, `citado`, `rola`, `nao_rolar`); Phase 1's `countNotes('para_lever')` must keep working (the agenda endpoint supersedes it in the UI but the function stays for the placeholder fallback).
4. **Audio playback must stay off disk and off the SW cache**: decrypt in memory, stream, `no-store` (API middleware already sets it); never use `FileResponse` with a temp file.
5. **Blob URLs leak** — revoke on unmount and when the note changes.
6. **Bidirectional connections**: always insert with `a < b`; reads must union both directions; deleting one note must remove its connections (cascade in the migration + explicit delete in `delete_note` like `note_tags`).
7. **Pending items roll automatically** — the transaction that closes a session updates every `para_lever` note of the user to `rola`; the next agenda lists `para_lever` + `rola` (the sketch chip `Rolou da #N-1` reads `appointment_id` of the previous session).
8. **Commitments after the week**: the next agenda shows the commitments of the latest appointment only; the checkbox state lives on the server (`PATCH /api/commitments/{id}`) so it survives reinstalls (D-09, agent's discretion resolved in favour of the server field).
9. **Dictation inside the post-session flow** reuses `RecordingPanel`; when the tab goes hidden the recorder auto-pauses (Phase 2) — keep the "Gravação pausada ao sair da tela." copy.
10. **Both themes**: every new CSS uses tokens (`--color-*`, `--scrim`, spacing, radii); e2e runs axe in Claro and Cacau; the dark refinements in `base.css` (secondary buttons) apply automatically.
11. **i18n guard**: no literal PT-BR string in TSX; every new surface has its strings module (`check-i18n` fails the build otherwise).
12. **Numbers in PT-BR copy**: `Sessão #7`, `3 citados · 1 rola · 1 não rolar` — pluralization handled with explicit `one/other` strings, never string surgery.

## 5. Open questions (resolved by the planner, listed for the executor)

- Exact `snippet()` usage for the "trecho parecido" hint (plain text, `…` ellipsis, ≤ 120 chars) — planner picks the simplest query.
- Whether `GET /api/notes` gains `since`/`until` or the timeline endpoint composes `notes_since` itself — planner picks one (recommended: the timeline endpoint composes, so the client makes one request).
- Candidate limit (6) and whether the shared-tag reason string differentiates 1 vs 2+ (`1 tag em comum` / `2 tags em comum`) — PT-BR plural strings.
- Whether `mood` is stored as the PT-BR label or a code (`mais_leve`): store the code, translate in the UI.
