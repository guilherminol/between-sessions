# Phase 3: Sessions Panel — Agenda, Timeline & Post-Session - Context

**Gathered:** 2026-12-23
**Status:** Ready for planning (after the owner approves Sketch 007)

<domain>
## Phase Boundary

The patient has a living agenda for the next appointment, a dated timeline of what happened since the last one, manual connections between notes and a 3-step post-session record that triages the agenda (ROADMAP.md Phase 3; requirements AGD-01, AGD-02, AGD-03, AGD-04, AGD-05, PST-01).

Inside the boundary: the Sessões tab becomes the agenda (`Pauta`) with a `Linha do tempo` sub-view; every saved note is `para_levar` until triaged; the post-session flow marks items `Citado` / `Rola` / `Não rolar`, records "what resonated" (typed or dictated) and the week's commitments, all steps skippable; pending items roll to the next agenda automatically; the note sheet (Sketch 003 A+C) edits title and clean text, tags emotions/triggers in one tap, plays and deletes kept audio, deletes the note with confirmation, links notes in both directions and searches notes with FTS5; the Caderno and the timeline gain search and a tag filter.

Outside this phase: the AI pattern radar and reflective questions (Phase 4 — this phase only ships the disabled `✦ Pergunta IA` button and the local connection suggestions); embeddings and LLM connection explanations (Phase 4 decision below); delete-all, export and the provider transparency screen (Phase 5); the therapist space (v2).

**Provenance:** the eleven decisions below were discussed and approved personally by the owner (guilherminol) through the Secreatário on 2026-12-23, after validating Phase 2 on a real Android phone (voice → Groq → tags → encrypted audio). No `/gsd-discuss-phase` run produced this file; the discussion happened outside GSD and is recorded here verbatim in decision form.

**Base:** this phase is planned and executed on the branch `gsd/phase-03-sessions-panel`, created from `main` after the owner-authorized local fast-forward merge of `gsd/phase-02-voice-capture` (which contains Phase 1, Phase 2 and the 2026-12-23 polish: Cacau dark theme, Aparência, capitalized tags, automatic pause). The real-iPhone check of the Phase 2 gate D-12 is still pending and noted in STATE.md. Nothing is pushed and the VPS is only touched by the owner through the Secreatário.

</domain>

<decisions>
## Implementation Decisions

### Sessões tab: agenda and timeline (AGD-01, AGD-03)
- **D-01:** A segmented control **`Pauta | Linha do tempo`** lives inside the Sessões tab. `Pauta` stays clean in the Sketch 001 D style; `Linha do tempo` is a dedicated, dated sub-view for everything since the last appointment and for previous sessions.

### Session numbering and date (AGD-02, AGD-03)
- **D-02:** Sessions are numbered automatically (`Sessão #1`, `#2`, …) each time a post-session record is saved. The agenda header shows the next session number and an **optional, editable date of the next appointment**.

### Where the agenda status changes (AGD-02)
- **D-03:** Status changes (`Para levar` / `Citado` / `Rola` / `Não rolar`) happen in the **Pós-Sessão flow and on the note sheet**. On the agenda, tapping an item opens the note sheet — no inline status control there, to avoid accidental taps.

### Note sheet — Sketch 003 A+C (AGD-04, AGD-05)
- **D-04:** The sheet edits **title and clean `body`**; `raw_transcript` is immutable. Emotion/trigger tags are **one-tap chips** reusing the Phase 2 `tags` + `note_tags` tables, always capitalized and de-duplicated case-insensitively. A discreet **`Excluir nota`** button asks for confirmation and calls `DELETE /api/notes/{id}` (the encrypted audio file goes with it). The bottom bar shows **`✦ Pergunta IA` disabled with an "em breve" hint already in Phase 3** (the same pattern as the voice button in Phase 1); the pattern radar arrives in Phase 4.

### Kept audio on the note sheet (CAP-05 follow-up)
- **D-05:** When a note has kept audio (Phase 2 opt-in), the sheet shows a **discreet player** — the file is fetched on demand through an authenticated route and never cached by the service worker — and a **`Apagar só o áudio`** button that removes the encrypted file and the `audio_files` row while keeping the note text intact.

### Manual bidirectional connections (AGD-04)
- **D-06:** The `+ Conectar` drawer links two notes **bidirectionally in one tap** (A ↔ B shows on both sheets); unlinking is one tap too; there is no "reason" field.

### Search and tag filter (AGD-03, AGD-04)
- **D-07:** The `+ Conectar` drawer uses the existing **`notes_fts` (SQLCipher FTS5, diacritic-insensitive)** search, and the **Caderno and the Linha do tempo gain a search bar plus a tag filter** (chips).

### Connection suggestions — hybrid strategy
- **D-08:** **Phase 3:** the `+ Conectar` drawer ranks candidates **100% locally: shared tags first, then FTS5 relevance** — zero cost, nothing leaves the server. **Phase 4 (recorded in PROJECT.md Key Decisions):** add **embeddings through a ZDR API** and an **on-demand LLM** to find similar meaning with different words and to explain the connection.

### Post-session flow in 3 steps — Sketch 004 A (PST-01)
- **D-09:** Three short steps, all skippable: (1) agenda triage in three states (`✓ Citado`, `→ Rola`, `· Não rolar`; pending items roll to the next agenda automatically); (2) *"O que ficou ressoando"* as free text with **optional voice dictation** (reusing the Phase 2 recorder and `STTProvider`) plus the optional pills *"Como você sai hoje?"* (`Mais leve`, `Pensativo`, `Mexido`, `Cansado`); (3) **combinados da semana**, a short optional list that appears at the top of the next agenda with a simple checkbox for the week. *"O que ficou ressoando"* and the commitments of a closed session stay **editable later from the Linha do tempo**.

### Process rules for planning and execution
- **D-10:** `/gsd-plan-phase 3` requires a complete technical research (`03-RESEARCH.md`), plans grouped in **independent parallel waves** and **strict TDD (`RED → GREEN → REFACTOR`) in every implementation task**. The owner authorized on 2026-12-23: "Planos em paralelos, planeja e executa direto" — planning and execution run in the same session after the Sketch 007 approval step was waived by the owner.
- **D-11:** Package gate kept: if Phase 3 needs any new npm or PyPI package that is not installed yet, execution stops with the pinned list for the owner's approval before installing. When no package is needed, execution goes to the end.
- **D-13 (2026-12-24, owner, after the Phase 3 real-phone check on the Samsung):** (a) kept audio must really play in the sheet: the CSP gains `media-src 'self' blob:` (every other directive unchanged, `Cache-Control: no-store` intact) and the player shows `audioError` on any media error instead of a broken silent element; (b) the post-session flow gets `‹ Voltar` step by step (closes on step 1), clickable stepper buttons (`1 Pauta`, `2 O que ficou`, `3 Combinados`) and a discreet `Fechar` that leaves without saving, every answer kept while navigating, all of it disabled while saving. Items 1, 2, 3 and 6 of the check were approved as shipped.
- **D-12 [informational]:** Git rules: commits as `guilherminol <guilherminolucasc@gmail.com>` through the global config, never with bot co-authorship, on `gsd/phase-03-sessions-panel`; **no `git push`**, no pull request, no VPS change.

### Decisions carried from PROJECT.md and Phases 1–2 (approved by the owner, valid for this phase)
- **D-13:** Stack and conventions: React + Vite PWA (TypeScript) and FastAPI (Python); PT-BR UI in the typed resource module (`check-i18n`); English code, docs and commits; AGPL-3.0; design tokens from `.planning/sketches/themes/default.css` (Variant D, Castanho `#8E5238`) and the Cacau dark theme (`dark-cacau.css`, `color-scheme` per appearance); Sketch 001 D shell, 002 A bottom sheet, 003 A+C note sheet, 004 A post-session flow, 006 Ajustes breathing.
- **D-14:** Hardware budget: 1 vCPU / 3.8 GiB RAM without GPU, shared with other services — no local model in the default path; `read_only` rootfs with `/data` writable and `/tmp` on tmpfs.
- **D-15:** Privacy: notes and transcripts are sensitive data (LGPD Art. 11); SQLCipher at rest, AES-256-GCM for kept audio; no API caching in the service worker; nothing sensitive in logs; audio playback goes through an authenticated route, never a public file.
- **D-16:** Tags: capital first letter everywhere, case-insensitive de-duplication through `normalized` (2026-12-23); recorder auto-pauses when the tab goes hidden (2026-12-23).

### the agent's Discretion
- Data model details: the therapy-session table name (the auth table `sessions` already exists — e.g. `appointments`), the `note_connections` table shape, the commitments table, the session mood field, the migration number (`0004`) and the note `status` vocabulary beyond the four states.
- Endpoint paths and payloads: note update (`PATCH /api/notes/{id}`), status transitions, connections create/delete, search (`GET /api/notes?q=`), tag filter, audio playback (`GET /api/notes/{id}/audio` with Range support), audio-only deletion, session record create/update and the agenda/timeline responses.
- How the agenda/timeline responses are composed (one endpoint or several), pagination limits and the FTS5 query shape (snippet/rank).
- The local candidate-ranking formula (shared-tag count then FTS5 `rank`) and the number of candidates shown.
- The audio player implementation (fetch → Blob URL → `<audio>`, or `MediaSource`) as long as the file is not cached by the service worker and the route is authenticated.
- How dictation is embedded in step 2 of the post-session flow (reuse of `useRecorder`/`VoiceSheet` internals versus a lighter sheet).
- The checkbox state of commitments (client-only in Phase 3 versus a server field) — a server field is preferred when cheap.
- E2E specifics and the exact copy of new PT-BR strings (kept calm and short, in `src/i18n/pt-BR`).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and decisions
- `.planning/REQUIREMENTS.md` — AGD-01, AGD-02, AGD-03, AGD-04, AGD-05, PST-01 (v1, this phase); AGD-06 (pattern radar) belongs to Phase 4.
- `.planning/ROADMAP.md` — Phase 3 goal and the five success criteria.
- `.planning/PROJECT.md` — Key Decisions, including the Phase 4 half of D-08 (embeddings + on-demand LLM).
- `.planning/phases/01-foundation-text-capture/01-CONTEXT.md` and `.planning/phases/02-voice-capture-transcription/02-CONTEXT.md` — decisions still in force (offline queue, strings module, no API caching, recorder engine, tags tables, audio store).

### Visual and functional contract (source of truth for the UI)
- `.planning/sketches/007-painel-sessoes-fase-3/README.md` — this phase's surfaces in both themes: agenda, timeline, note sheet, post-session flow (the owner's approval of the sketch precedes `/gsd-plan-phase 3`).
- `.planning/sketches/003-detalhe-nota-e-conexoes/README.md` — Síntese A+C: editorial sheet with inline connections + bottom bar opening drawers (texto bruto, `+ Conectar`, `✦ Pergunta IA`).
- `.planning/sketches/004-registro-pos-sessao/README.md` — Variante A: 3 short skippable steps with the 3-state triage (`✓ Citado` · `→ Rola` · `· Não rolar`), "O que ficou ressoando" with optional dictation, "Combinados da semana".
- `.planning/sketches/001-direcao-visual-e-layout/index.html` — Variant D shell (`.ed-note`, `.ed-title`, `.tag-warm`, bottom tabs) and the sessions-panel rhythm.
- `.planning/sketches/006-tema-escuro-e-ajustes/README.md` — the approved Cacau dark theme and the spacing rules; `.planning/sketches/themes/default.css` and `dark-cacau.css` — tokens.

### Technical spike (validated constraints)
- `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` — § 2 PWA facts (IndexedDB, timeslice chunks), § 5 privacy posture (audio never cached by the service worker).

### Existing code this phase extends
- `backend/app/models.py` — `Note.status` (`para_levar` today), `Note.tags` (`note_tags`), `AudioFile`, the `sessions` table is the **auth** session (name clash to avoid).
- `backend/alembic/versions/0001_initial.py` — `notes_fts` (FTS5, `unicode61 remove_diacritics 2`, triggers keep it in sync); `0003_voice_tags_audio.py` — latest revision.
- `backend/app/notes/{router,service,repository,schemas}.py` — `POST /api/notes`, `GET /api/notes`, `GET/DELETE /api/notes/{id}`, `POST /api/notes/{id}/audio`; `to_read` serializes tags capitalized.
- `backend/app/audio/` — AES-256-GCM store (write, read, delete) used by the playback and the audio-only deletion.
- `frontend/src/features/inbox/*` — `NoteCard`, `useNotes`, `NoteList`, `idb.ts` (outbox), `api.ts` (note zod schema).
- `frontend/src/features/sessions/SessionsPage.tsx`, `sessions.css`, `src/i18n/pt-BR/sessions.ts` — the placeholder this phase replaces.
- `frontend/src/features/voice/*` — recorder engine (`useRecorder`, `RecorderController`), `VoiceSheet`, `TagEditor`, `tagRules.ts` (`displayTag`, `normalizeTag`), `transcribe.ts`.
- `frontend/src/lib/appearance.ts`, `src/styles/tokens.css` — both themes; new CSS must use tokens only.
- `frontend/e2e/{fixtures,local-stack}.ts`, `frontend/src/test/recorder-mocks.ts` — test infrastructure (fake microphone, fake provider, virtual authenticator).

### Project rules
- `.agents/GEMINI.md` — GSD workflow enforcement for this repository.
- `README.md`, `LICENSE` (AGPL-3.0), `.gitignore`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/app/notes/service.py`: `resolve_tags`, `display_tag_name`, `to_read`, `delete_note` (cascade to audio) — the note sheet reuses them for update, tagging and deletion.
- `backend/app/tags/service.py`: `list_tags` with usage counts — feeds the tag filter chips.
- `backend/app/audio/store.py` (AES-GCM read/write/delete) — the playback route decrypts on demand with the HKDF key from `DB_KEY`; "Apagar só o áudio" deletes file + row.
- `notes_fts` + triggers (migration 0001) — `MATCH` queries with `rank` and `snippet()` are already diacritic-insensitive; no new index is needed for search.
- `frontend/src/features/voice/ui/TagEditor.tsx` + `tagRules.ts`: one-tap chips, capitalized display, case-insensitive matching, 10-tag limit — the note sheet embeds the same editor.
- `frontend/src/features/voice/lib/useRecorder.ts` + `transcribe.ts`: dictation in the post-session step 2 reuses the engine (chunks to IndexedDB, auto-pause) and the `POST /api/transcriptions` route.
- `frontend/src/features/voice/ui/VoiceSheet.tsx`: the sheet, focus trap (`useFocusTrap`) and drawer mechanics (Sketch 002 A) — the note sheet drawers follow the same pattern.
- `frontend/src/lib/appearance.ts`: every new surface renders in both themes through tokens; e2e runs axe in light and dark.

### Established Patterns
- Strings only from `src/i18n/pt-BR/*.ts` (`scripts/check-i18n.mjs` fails the build otherwise); per-feature CSS imported by components over `tokens.css`; serif for the patient's words, sans for the interface, mono for the raw transcript.
- API through `lib/api.ts` with `credentials: 'include'`; zod schemas per feature; 401 → `auth:unauthorized`; errors classified into `network` / `generic`.
- Backend: one engine factory, Pydantic schemas with explicit limits, `Cache-Control: no-store` on `/api`, Origin check on mutating methods, `current_user` on every router, ruff + mypy strict, Alembic revisions `000N_name`.
- Migrations: models in `app/models.py`, FTS triggers only in migrations, `down_revision` chained.
- Tests: backend `pytest` with the `client`/`stt_client` fixtures; frontend Vitest + Testing Library; Playwright on the local stack (`STT_PROVIDER=fake`, fake microphone, virtual authenticator), axe in both themes.

### Integration Points
- Agenda/timeline: new backend router (e.g. `/api/sessions` and/or `/api/agenda`) over `notes.status`, the new therapy-session table and commitments; the Sessões tab consumes it.
- Note sheet: `PATCH /api/notes/{id}` (title/body/tags/status), `DELETE /api/notes/{id}`, `GET /api/notes/{id}/audio` (authenticated, Range), `DELETE /api/notes/{id}/audio`, `POST/DELETE /api/notes/{id}/connections`, `GET /api/notes?q=…&tag=…` (FTS5 + tag filter).
- Post-session: creates the session record with triage, resonated text (+ mood), commitments; pending items roll automatically; dictation through the Phase 2 transcription route.
- Caderno: search bar + tag chips filter the list client-side or through the search endpoint (planner decides; server-side FTS5 preferred for correctness).

</code_context>

<specifics>
## Specific Ideas

- The agenda must feel like Sketch 001 D: dated cards, serif titles, the `Para levar` chip; a segmented `Pauta | Linha do tempo` at the top; `Sessão #7` with the next appointment date in a muted line that becomes an input on tap; the week's commitments as a short checklist above the items; a clear `Fechar sessão` call to action at the bottom.
- Tapping an agenda item opens the note sheet (Sketch 003 A+C): the status pill at the top opens the four-state menu; title and text are editable in place; tags are one-tap chips; the kept audio appears as a small player with `Apagar só o áudio`; `Excluir nota` is discreet and asks for confirmation; connections are listed inline with `Desvincular`; the bottom bar has `Texto bruto` (drawer), `+ Conectar` (drawer with search and local candidates) and `✦ Pergunta IA` disabled ("em breve").
- The timeline groups notes "desde a última sessão" and lists previous sessions as cards (triage summary, "O que ficou" and commitments editable on tap).
- The post-session flow is three short steps with a stepper and `Pular` on each; the triage counter updates live; the dictation button opens the familiar recorder sheet and returns the text into the textarea; the mood pills are optional single-choice; the commitments list accepts a few short lines.

</specifics>

<deferred>
## Deferred Ideas

- Pattern radar and reflective questions (AGD-06) — Phase 4; the `✦ Pergunta IA` button ships disabled.
- Embeddings (ZDR API) and on-demand LLM explanations for connections — Phase 4 (D-08).
- Delete-all, export, provider transparency screen — Phase 5.
- Therapist space — v2.
- iPhone real-device check of Phase 2 (D-12) — owner gate, outside this phase.

</deferred>

---

*Phase: 03-sessions-panel*
*Context gathered: 2026-12-23*
