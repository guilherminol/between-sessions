# Phase 03 — Validation Strategy

**Nyquist sampling (config `nyquist_validation: true`):** every behaviour in `03-CONTEXT.md` is sampled by at least one automated test at the layer where it lives, and every implementation task follows **strict TDD**: the failing test is written and run first (`RED`), the minimum code makes it pass (`GREEN`), then the code is cleaned with the tests green (`REFACTOR`). The SUMMARY of each plan records the RED output (the failing run) as proof.

## Test Infrastructure

| Layer | Tool | Where | Notes |
|---|---|---|---|
| Backend units (services, SQL, crypto) | `pytest` on the temp SQLCipher DB (`client`, `stt_client`, `db_session` fixtures) | `backend/tests/test_notes_sheet.py`, `test_connections.py`, `test_audio_playback.py`, `test_appointments.py` | FTS5 queries run on the real encrypted engine; audio playback tests read the decrypted bytes from the response |
| API contracts | `TestClient` | same files | status codes, shapes, isolation between users |
| Frontend units | Vitest + Testing Library (jsdom) | `features/notes/*.test.tsx`, `features/sessions/*.test.tsx`, `features/inbox/*.test.ts` | fetch mocked per feature (`api.ts`), `recorderMocks` for dictation, `mockSystemAppearance` not needed |
| Build guards | `npm run build`, `check:i18n`, `eslint`, `prettier --check`, `tsc --noEmit` | `frontend/` | zero hardcoded PT-BR strings, tokens only |
| End-to-end | Playwright on the local stack (`STT_PROVIDER=fake`, fake microphone, virtual authenticator) | `e2e/sessions.spec.ts`, `e2e/note-sheet.spec.ts`, `e2e/post-session.spec.ts`, `e2e/a11y-sessions.spec.ts` | 390×844 phone viewport |
| Accessibility | `@axe-core/playwright` tags `wcag2a/aa`, `wcag21a/aa` in **Claro and Cacau** (`page.emulateMedia({ colorScheme })`) | `e2e/a11y-sessions.spec.ts` + the existing `a11y-shell.spec.ts` (`/sessions` now real) | 0 violations; clean console |

## Sampling Rate

- **Per function** (backend): every service function has at least one happy-path test and one failure-path test (404 other user, 409, 422, 409 self-connection, invalid range, FTS syntax fallback).
- **Per component** (frontend): every new component renders its strings from `strings.*`, exposes the ARIA contract of `03-UI-SPEC.md`, and has one interaction test per user action (open/close, toggle, select, link/unlink, confirm/cancel, step/skip).
- **Per flow** (e2e): agenda → note sheet → status/tag/edit → back; connections with search + candidates; kept audio play + erase; delete note with confirmation; post-session 3 steps with dictation (fake mic) → agenda rolls → timeline shows the session → edit later; Caderno search + tag filter; axe both themes.

## Per-Task Verification Map (TDD rows)

| Row | Plan / task | RED test(s) written first | GREEN proof | REFACTOR proof |
|---|---|---|---|---|
| 03-01-01 | 03-01 Task 1 — migration + models | `test_appointments.py::test_migration_0004_round_trip` (fails: relation does not exist) | `alembic upgrade head` → `0004_sessions_panel`; downgrade removes it | `ruff`, `mypy` clean |
| 03-01-02 | 03-01 Task 2 — note update + search + tag filter | `test_notes_sheet.py` (PATCH title/body/tags/status, raw 422, FTS search diacritic-insensitive, syntax fallback, tag filter) | pytest green | no duplicated query code between list and search |
| 03-01-03 | 03-01 Task 3 — connections, candidates, audio playback/erase | `test_connections.py`, `test_audio_playback.py` | bidirectional reads, a<b, 409 self, candidates order (shared tags → rank), 206 slice, no-store, erase keeps text | single `canonical_pair()` helper |
| 03-01-04 | 03-01 Task 4 — appointments (close session, agenda, timeline, edit, commitments) | `test_appointments.py` | number increments, pending roll, triage counts, commitments done toggle, next date patch | — |
| 03-02-01 | 03-02 Task 1 — API module + zod schemas | `features/notes/api.test.ts` | parse fixtures | — |
| 03-02-02 | 03-02 Task 2 — NoteSheet with status menu, edit mode, tags | `NoteSheet.test.tsx` | PATCH called with the right payload; raw immutable; a11y roles | — |
| 03-02-03 | 03-02 Task 3 — audio player + erase, delete confirm | `AudioPlayer.test.tsx`, `NoteSheet.test.tsx` (erase) | Blob URL revoked; `Apagar só o áudio` → DELETE audio; `Excluir nota` confirm → DELETE note | — |
| 03-02-04 | 03-02 Task 4 — drawers: raw, connect (search + candidates + link/unlink), IA disabled | `ConnectDrawer.test.tsx`, `RawDrawer.test.tsx` | link/unlink calls; candidates rendered with reasons; IA disabled "em breve" | — |
| 03-03-01 | 03-03 Task 1 — sessions API module + strings | `features/sessions/api.test.ts` | — | — |
| 03-03-02 | 03-03 Task 2 — Pauta view (segmented, header + date edit, commitments, items, CTA) | `AgendaView.test.tsx` | checkbox → PATCH commitment; date edit → PATCH next; item → `onOpenNote`; CTA → `onCloseSession` | — |
| 03-03-03 | 03-03 Task 3 — Linha do tempo (search, tag filter, session cards editable) | `TimelineView.test.tsx` | `Editar` → PATCH appointment; search/filter call the API with params | — |
| 03-03-04 | 03-03 Task 4 — Pós-Sessão 3 steps with dictation and mood | `PostSessionFlow.test.tsx` | counter live, skip, dictation inserts fake transcript, mood single-select, commitments add/remove, POST payload | — |
| 03-04-01 | 03-04 Task 1 — Caderno search bar + tag chips | `useNotes.test.ts` (q/tag params, debounce), `InboxPage.search.test.tsx` | server called with `q`/`tag`; chips toggle; `Limpar` | — |
| 03-05-01 | 03-05 Task 1 — wiring (agenda items + Caderno cards open the sheet; Fechar sessão → flow → refresh) | `SessionsPage.test.tsx` (integration) | sheet opens with the id; after save the agenda refetches | — |
| 03-05-02 | 03-05 Task 2 — e2e + axe both themes + full suites | e2e specs written first and failing (RED: no such routes/strings), then green | `npm test` exit 0, `pytest`, `ruff`, `mypy` | — |

## Wave 0 Requirements

Wave 1 plans (03-01…03-04) run in parallel on disjoint files and must each be green on their own: `uv run pytest -q` + `ruff` + `mypy` for 03-01; `npx vitest run <feature>` + `tsc` + `eslint` + `prettier --check` + `check:i18n` for 03-02/03-03/03-04. Wave 2 (03-05) requires all wave-1 SUMMARYs.

## Manual-Only Verifications

- Real phone (owner, after deploy): kept-audio playback through the authenticated route on Android/Samsung and iOS (blob playback, `color-scheme` both themes), dictation inside the post-session flow with the screen lock (auto-pause), the `✦ Pergunta IA` disabled button reads "em breve" with TalkBack/VoiceOver.
- Recording of the real-device check goes to `03-05-SUMMARY.md` as the D-12-style gate for this phase (informational, non-blocking for the local suites).

## Validation Sign-Off

- Every D-01…D-09 decision maps to at least one automated row above (D-10…D-12 are process rules verified by this document and the SUMMARYs).
- TDD evidence: each plan SUMMARY quotes the first RED run (command + failing test names) and the final GREEN run counts.
