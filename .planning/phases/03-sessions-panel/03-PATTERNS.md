# Phase 3: Sessions Panel - Pattern Map

## File Classification

| File | Action | Plan | Notes |
|---|---|---|---|
| `backend/app/models.py` | modify | 03-01 | `Appointment`, `Commitment`, `note_connections` table, `User.next_appointment_on`, `Note.appointment_id` |
| `backend/alembic/versions/0004_sessions_panel.py` | create | 03-01 | chained to `0003_voice_tags_audio` |
| `backend/app/schemas.py` | modify | 03-01 | `NoteUpdate`, `ConnectionCreate`, `AppointmentCreate`, `AppointmentUpdate`, `CommitmentDone`, `AppointmentRead`, `CandidateRead`, `AgendaRead`, `TimelineRead`, `NextDateUpdate` |
| `backend/app/notes/service.py`, `router.py`, `repository.py` | modify | 03-01 | `update_note`, `search_notes`, status transitions, `since` composition |
| `backend/app/connections/{__init__,service,router}.py` | create | 03-01 | bidirectional links + local candidates |
| `backend/app/appointments/{__init__,service,router}.py` | create | 03-01 | close session, agenda, timeline, edit, commitments, next date |
| `backend/app/notes/router.py` (audio playback/erase) | modify | 03-01 | `GET/DELETE /api/notes/{id}/audio` |
| `backend/app/main.py` | modify | 03-01 | include the two routers |
| `backend/tests/test_notes_sheet.py`, `test_connections.py`, `test_audio_playback.py`, `test_appointments.py` | create | 03-01 | TDD first |
| `frontend/src/features/notes/*` | create | 03-02 | `NoteSheet`, `StatusMenu`, `AudioPlayer`, `ConnectionsBlock`, `ConnectDrawer`, `RawDrawer`, `useNote`, `api`, `notes.css`, tests |
| `frontend/src/i18n/pt-BR/notes.ts` | create | 03-02 | strings of `03-UI-SPEC.md` |
| `frontend/src/i18n/pt-BR.ts` | modify | 03-02 | register `notes` (the only wave-1 plan touching it) |
| `frontend/src/features/sessions/*` | modify/create | 03-03 | `SessionsPage` rewrite, `AgendaView`, `TimelineView`, `SessionCard`, `PostSessionFlow`, `DictationSheet`, `api`, `sessions.css`, tests |
| `frontend/src/i18n/pt-BR/sessions.ts` | modify | 03-03 | agenda, timeline, `postSession` block |
| `frontend/src/lib/datetime.ts` | modify | 03-03 | `formatAppointmentDate` |
| `frontend/src/features/inbox/{InboxPage,NoteList,useNotes,api}.ts(x)`, `inbox.css` | modify | 03-04 | search bar + tag filter (server-side) |
| `frontend/src/i18n/pt-BR/inbox.ts` | modify | 03-04 | search strings |
| `frontend/src/features/inbox/InboxPage.tsx`, `NoteList.tsx` (open the sheet), `features/sessions/SessionsPage.tsx` (open the sheet, close-session flow) | modify | 03-05 | wiring only |
| `frontend/e2e/sessions.spec.ts`, `note-sheet.spec.ts`, `post-session.spec.ts`, `a11y-sessions.spec.ts` | create | 03-05 | e2e + axe both themes |
| `README.md`, `.planning/STATE.md`, `.planning/ROADMAP.md` | modify | 03-05 | docs |

## Shared Patterns

- **Backend router + service** (`notes/router.py` → `notes/service.py`): Pydantic schemas with explicit limits, `current_user` dependency, `Cache-Control: no-store` via the middleware, Origin check on mutations, `HTTPException` with short English detail (the UI maps to PT-BR copy).
- **Encrypted-at-rest reads**: `AudioStore.read()` decrypts in memory — playback streams it, never writes plaintext.
- **FTS5 with the triggers**: `notes_fts` is kept in sync by migration 0001; `ORDER BY rank`; token escaping + `LIKE` fallback.
- **Frontend feature module**: `api.ts` (zod schemas + `apiFetch`), hooks (`useNote`, `useAgenda`…), components, `*.css` imported by the container, `*.test.tsx` beside them, strings in `src/i18n/pt-BR/<feature>.ts`.
- **Bottom sheet mechanics**: `vs-root`/`vs-backdrop`/`vs-sheet`/`vs-handle` classes from `voice.css` (imported by `VoiceSheet.tsx`; `notes.css` re-declares nothing, it reuses the classes by importing `../voice/ui/voice.css`).
- **Focus trap**: `useFocusTrap(ref, open, onEscape)` from `features/voice/ui/useFocusTrap.ts`.
- **Segmented controls**: `AppearanceCard` pattern (radiogroup, roving tabindex, arrows apply).
- **Recorder reuse**: `useRecorder()` + `RecordingPanel` for dictation; `transcribe(recording)` from `features/voice/lib/transcribe.ts`.
- **Tags**: `TagEditor` + `tagRules` (capitalized, case-insensitive, 10-tag limit) — unchanged.

## No Analog Found

| Need | Why no analog | Fallback |
|---|---|---|
| Manual single-range `206` streaming | Phase 2 only wrote/attached audio; nothing streamed it back | `StreamingResponse` with parsed `Range` header (R-6); tests cover full, slice and invalid ranges |
| Therapy-session numbering | No sequence per user in the project | `number = max(number) + 1` inside the closing transaction (serialized by the user's single request) |
| Local candidate ranking | No ranking code yet | one SQL with shared-tag count + FTS5 `rank` (R-5) |
