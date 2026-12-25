---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: Personal MVP
current_phase: 4
current_phase_name: Contained AI — Organizer & Reflective Questions
status: executing
stopped_at: "Phase 4 executed on gsd/phase-04-contained-ai after the owner approved Sketch 008 and the plans and confirmed the global Groq ZDR (chat completions included): wave 1 (04-01 backend ∥ 04-02 foundation), wave 2 (04-03 note sheet ∥ 04-04 Pauta), wave 3 (04-05 e2e + axe + docs), strict TDD in every task, no new package, nothing pushed, VPS untouched. Owner gate: deploy of Phase 3 follow-ups + Phase 4 (migration 0005_contained_ai), real-phone check with the owner's own GROQ_API_KEY (first real provider call: PT-BR quality, latency), second Phase 3 phone check, iPhone check D-12."
last_updated: "2026-12-25T01:34:00.000Z"
last_activity: 2026-12-25
last_activity_desc: Phase 4 polish after the owner's phone check (✦ Reescrever with its own validator, the kept original of a typed note behind migration 0006, Texto original drawer with Restaurar original; e2e + axe both themes at 360 px)
state_head: 11faef275cb9541fb26f700e4ab87c8d6fc76ec5
progress:
  total_phases: 5
  completed_phases: 0
  total_plans: 15
  completed_plans: 15
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-23)

**Core value:** The patient can discharge a thought in seconds — by voice or text — and trust it becomes a dated, organized note that feeds the next session, with everything private by default and the raw transcript always preserved.
**Current focus:** Phase 4 — Contained AI executed locally on `gsd/phase-04-contained-ai` (owner gate: deploy + real phone + first real provider run); owner gates of Phases 1–3 (iPhone check, second Phase 3 phone check)

## Current Position

Phase: 4 (Contained AI) — EXECUTED on `gsd/phase-04-contained-ai` (commits `cfa4342` 04-01, `b8d5db9` 04-02, `b6cddfd` 04-03, `1f93c47` 04-04, `8451359` 04-05, `fbd6896` docs) and polished on 2026-12-25 after the owner's phone check (`0ae00e8` backend ✦ Reescrever + `0006_note_original_body`, `3a823fd` sheet + Texto original, then the e2e/docs commit); not pushed, not deployed
Plan: 5 of 5 executed (three waves, strict TDD, no new package)
Status: Halted at the owner gate (deploy + real phone + the owner's own `GROQ_API_KEY` run)
Last activity: 2026-12-24 — the owner approved Sketch 008 and the plans and confirmed the global Groq ZDR; Phase 4 executed end to end with the fake provider (backend 384 passed; every `npm test` step green, run blocking: Vitest 616, Playwright 64 incl. `ai.spec` 9 and `a11y-ai` 8 in Claro and Cacau)

Progress: [#########░] 92%
Phase 1: Foundation & Text Capture — deployed on the VPS and validated on the owner's phone (2026-12-23)
Phase 2: Voice Capture & Transcription — deployed and validated on Android (2026-12-23); iPhone check D-12 open
Phase 3: Sessions Panel — executed, merged into `main` (2026-12-24) and checked on the owner's Android (kept audio, navigation, editorial player); second check after the redeploy open
Phase 4: Contained AI — executed 2026-12-24 on `gsd/phase-04-contained-ai` (LLMProvider, consent + Ajustes › IA, guardrails + CVV 188, organize/tags/connections/radar/questions on the sheet, Pauta by theme); owner gate: deploy + real phone + first real provider run

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: -
- Total execution time: -

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

## Accumulated Context

### Decisions

Full log in `.planning/PROJECT.md` Key Decisions (24 locked, 2 pending). Recent highlights:
- [Phase 4 polish (2026-12-25, branch `gsd/phase-04-contained-ai`, after the owner's phone check)]: `✦ Reescrever` is a separate ✦ button (the organizer stays a literal cleanup); the typed note's body is snapshotted once in `notes.original_body` by `PATCH /api/notes/{id}` with `preserve_original: true` (never on voice notes, 422 without a body, no snapshot when the accepted text equals the body) and shown in a `Texto original` drawer with `Restaurar original`; the rewrite validator has no content-ratio rule (growth cap `1.5 × input + 400`, max 8 000 chars) but keeps the crisis and behavioural checks. No new package (D-11).
- [Phase 4 execution (2026-12-24, branch `gsd/phase-04-contained-ai`)]: the owner approved Sketch 008 and the five plans and confirmed that the Groq ZDR toggle is global (chat completions included). Wave 1 — 04-01 backend: `app/llm/` mirrors `STTProvider` (Groq `openai/gpt-oss-120b` default, OpenRouter with `provider.zdr` + attribution headers, Ollama local, fake with module-level state refused in production) over the installed `openai` 3.58.0; migration `0005_contained_ai` (`users.ai_consent_at`, `notes.ai_questions`, `notes.ai_questions_at`, plain ADD COLUMN); `app/ai/` with the PT-BR lexicon data module, the per-task output validator (one stricter retry → 422 `ai_output_refused`), the crisis short-circuit on the input before any provider call, the adversarial suite, and the routes `GET /api/ai/status`, `POST`/`DELETE /api/ai/consent` (403 `ai_consent_required` gate), `POST /api/ai/notes/{id}/{organize,tags,connections,patterns,questions}`, `GET /api/ai/notes/{id}/patterns` (local SQL, no consent), `POST /api/ai/agenda/themes`; 383 → 384 backend tests. 04-02 foundation: typed client + `runAi` outcome wrapper (403 → gate once → one retry), `useAiConsent` store, `ConsentGate` (alertdialog, 2 px primary border, focus trap), `CrisisBlock` (CVV 188), `ai.ts`, Ajustes › IA card with revoke. Wave 2 — 04-03 note sheet: `✦ Organizar texto` preview (Aceitar PATCHes `body` only), `✦ Sugerir tags` ghost chips, hybrid `PatternRadar` (local SQL lines on open with `ver`/title links, `✦ Sintetizar padrão` on tap), `✦ Sugerir conexões` in `+ Conectar`, `✦ Pergunta IA` drawer (questions saved on the note, no chat) through one `useAiAction`/`AiActionStatus` pair; the radar contract gained `notes`/`related` titles. 04-04 Pauta: `✦ Agrupar por tema` behind the consent door, `Ordem cronológica | Por tema` radiogroup, `ThemeGroups` with the `isPartition` guard. Wave 3 — 04-05: `LLM_PROVIDER=fake` in the local stack, `ai.spec.ts` (consent → Agora não → Ajustes authorizes; organize preview with reload; tags; connections; radar; questions saved → reload → regenerate; crisis → CVV block with zero provider calls; Pauta themes → back, no note changed; Ajustes revoke disables every ✦ in the same page session), `a11y-ai.spec.ts` (axe 0 in Claro and Cacau on every AI surface, 44 px targets); integration fixes found by the e2e: crisis pre-check before the "nothing to synthesize" shortcuts (a lone crisis note now answers the CVV block on every route, and neighbours with a crisis signal are excluded from the payload instead of poisoning a calm note), duplicate React keys between the edit form and the radar remounted the form three times, the Caderno sheet did not pass `onOpenNote` (radar links did nothing there), one consent hint per sheet, remaining tag suggestions survive an add, `ver` keeps its visible text inside the accessible name (axe `label-content-name-mismatch`), 44 px on `ver` and the `tel:188` link, the Ajustes rhythm test gained the fourth card. No new package, nothing pushed, VPS untouched.
- [Phase 4 planning (2026-12-24, branch `gsd/phase-04-contained-ai` from `main`)]: eight owner decisions recorded in `04-CONTEXT.md` — pluggable `LLM_PROVIDER` (Groq default with ZDR, OpenRouter with `provider.zdr`, `ollama-local` optional, `fake` tests-only), no embeddings (on-demand LLM over the local FTS5/tags/recency pre-filter), hybrid pattern radar, on-demand organizer (organize preview, tags, connections, agenda themes), the `✦ Pergunta IA` drawer with saved questions, LGPD consent on the first AI tap recorded on the server and revocable in Ajustes, three guardrail layers with the CVV 188 crisis block. `04-RESEARCH.md` verified on 2026-12-24: Groq `openai/gpt-oss-120b` ($0.33/$0.71 per 1M, strict json_schema, ZDR in Data Controls), OpenRouter ZDR endpoints (12 for gpt-oss-120b), installed `openai` 3.58.0 covers all providers, Ollama `/v1` compatible, no new package. Sketch 008 (`.planning/sketches/008-ia-contida-fase-4/index.html`): harness 71/71, axe 0 in Claro and Cacau. Plans: wave 1 (04-01 backend ∥ 04-02 foundation), wave 2 (04-03 note sheet ∥ 04-04 Pauta), wave 3 (04-05 e2e + axe + docs); `check decision-coverage-plan` 14/14, `check ui-plan-gate 4` green.
- [Phase 3 real-phone follow-up (2026-12-24, branch `gsd/phase-03-sessions-panel`, D-13)]: owner approved items 1, 2, 3 and 6 on the Samsung and asked for two adjustments, both in strict TDD: (1) kept audio was refused by the CSP (`GET /api/notes/{id}/audio` 200 but no `media-src`, so `<audio src="blob:…">` fell under `default-src 'self'`) — `media-src 'self' blob:' added with every other directive and `no-store` intact, `AudioPlayer` shows `audioError` on any media error and remounts per note (`key`), the e2e polls `error === null && readyState >= 1` and fails on any console/CSP error (reproduced the refusal in Chromium before the fix); (2) post-session navigation keeps every answer — `‹ Voltar` goes back one step (closes on step 1), the stepper is three 44 px buttons (`1 Pauta`, `2 O que ficou`, `3 Combinados`, `aria-current="step"`) that jump to any step, discreet `Fechar` top right leaves without saving, everything disabled while saving, scroll to top on step change; axe clean in Claro and Cacau, 44 × 44 targets asserted at 360 px. No new package.
- [Phase 3 execution (2026-12-24, branch `gsd/phase-03-sessions-panel`)]: Sketch 007 (Claro + Cacau, harness 59/59, axe 0) approved by the owner's standing authorization; planning (research, validation, UI spec, patterns, 5 plans, 21/21 covered); wave 1 in parallel with strict TDD — 03-01 backend (migration 0004: `appointments`, `commitments`, `note_connections`, `notes.appointment_id`, `users.next_appointment_on`; `PATCH /api/notes/{id}` with the raw transcript immutable; FTS5 search `?q=&tag=&status=` with LIKE fallback; bidirectional connections `a < b` + local candidates by shared tags then FTS5 rank; kept-audio `206` streaming in memory + audio-only delete; close session with automatic roll, agenda, timeline, later edit, next date), 03-02 note sheet (Sketch 003 A+C), 03-03 Sessões (Pauta | Linha do tempo, agenda, timeline, 3-step flow with dictation), 03-04 Caderno search + tag filter; wave 2 — 03-05 wiring (cards open the sheet; the Phase 1 inline expand is gone), e2e and axe in both themes. Status code stays `para_levar` (the plans' `para_lever` was a typo, fixed in `bd65b8a`). No new package (D-11 informational).

- [Init]: Name `between-sessions` ("Between Sessions" / "Entre Sessões"), AGPL-3.0, React + Vite PWA + FastAPI, pluggable `STTProvider` (Groq `whisper-large-v3-turbo` default), English docs + PT-BR UI, approved design direction from sketches 001–005.
- [Phase 1 planning]: SQLCipher-encrypted SQLite with FTS5 via `sqlcipher3` 0.7.0 + SQLAlchemy `pysqlcipher` dialect + Alembic; passkey (py_webauthn 3.1 + @simplewebauthn/browser 14.2) + Argon2id password with server-side secure sessions; key only in Compose `.env`; offline draft/outbox with idempotent sync; Sketch 001 Variant D shell; TypeScript pinned to 6.0.3 (typescript-eslint peer `<6.1.0`).
- [Phase 2 execution (2026-12-23, branch `gsd/phase-02-voice-capture`)]: owner-approved D-11 package list installed (groq 1.7.0, openai 3.58.0 on httpx2, python-multipart, cryptography direct, httpx runtime; faster-whisper locked as the optional extra `local-stt`, absent from the default venv). Backend: `STTProvider` adapters with lazy clients, `POST /api/transcriptions` (MIME parameters normalized: browsers send `audio/webm;codecs=opus`), ffmpeg FLAC fallback through pipes, AES-256-GCM audio store (409 on an attach race), `DELETE /api/notes/{id}` cascade. Frontend: IndexedDB v2 recorder engine (cloned-stream analyser), VoiceSheet/ReviewPanel/TagEditor/RecoveryBanner per Sketch 002 A, keep-audio attach effect, recovery queue that keeps its transcript for the sheet, live recording never listed as interrupted, free tags shown as chips. Tests: backend 168 passed (1 skipped without ffmpeg); `npm test` green (Vitest 175, Playwright 22 e2e with Chromium's fake microphone — the three fake-device flags are passed explicitly — axe 8, wrong-key 503).
- [Visual polish (2026-12-23, owner-approved after the real-phone validation of Phase 1, branch `gsd/phase-02-voice-capture`)]: Sketch 006 `tema-escuro-e-ajustes` — owner picked **Variante C · Cacau** as the dark theme and the default Ajustes proposal. Implemented: `tokens.css` dark block + `color-scheme` (`only light` opt-out of Chrome's Auto Dark Theme when Claro is forced), two `theme-color` metas, `src/lib/appearance.ts` (Automático / Claro / Escuro stored in `localStorage`, resolved to `data-appearance`, `useSyncExternalStore` hook), `public/theme-init.js` pre-paint resolver (classic external script, CSP-safe), new tokens `on-primary`/`border-strong`/`danger-soft`/`card-border`/`scrim`/`space-5`, 3:1 borders on inputs/chips/switch, ✓ on selected chips; Ajustes card **Aparência** (segmented radiogroup), 24 px rhythm, Privacidade as a card, passkey rows with date; `safePill` singular. E2E: `appearance.spec.ts` + axe in both themes (light and Cacau) on Ajustes, Caderno, Sessões, Login and the voice sheets.
- [Samsung Internet forced dark (2026-12-23, owner's real phone)]: Claro forced through CSS alone was still repainted; `<meta name="color-scheme">` is now pinned before the first paint (`theme-init.js`) and kept in step (`applyAppearance`): `only light` / `dark` / `light dark`. Research note: Samsung Internet's own "force dark mode for web content" may ignore both meta and CSS (MDN BCD #29347/#17408); if so, the toggle must be off on the device.
- [Phase 2 real-phone validation (2026-12-23, owner, Android/Samsung)]: voice → Groq (`whisper-large-v3-turbo`) → tags → encrypted audio approved. Two owner adjustments implemented on the same branch: (1) tags shown and stored with a capital first letter (`displayTag` / `display_tag_name`, UTF-8 safe; case-insensitive de-duplication unchanged through `normalized`; rows stored lowercase before read capitalized at the API boundary and in the UI); (2) automatic pause on `visibilitychange → hidden` while recording (Android silences a background tab's microphone): `RecorderController.pause({ flush: true })` calls `requestData()` before pausing so the chunk reaches IndexedDB, the sheet shows "Gravação pausada ao sair da tela." with Retomar / Concluir e transcrever kept, a dead track on resume finalizes like an OS kill, and the recovery-banner flow is untouched. The delete-note button is deferred to Phase 3 by the owner. iPhone real-device check still pending (D-12).
- [Phase 3 context (2026-12-23, branch `gsd/phase-03-sessions-panel` from `main` after the owner-authorized fast-forward merge of Phases 1–2)]: eleven owner decisions recorded in `03-CONTEXT.md` — segmented `Pauta | Linha do tempo`, automatic `Sessão #N` + editable next-date, status changes only in Pós-Sessão/note sheet, Sketch 003 A+C sheet (editable title/body, one-tap capitalized tags, `Excluir nota` with confirmation, `✦ Pergunta IA` disabled "em breve"), kept-audio player + `Apagar só o áudio`, bidirectional one-tap connections, `notes_fts` search + tag filter in `+ Conectar`, Caderno and timeline, local candidate ranking (tags + FTS5) with embeddings/LLM deferred to Phase 4, Sketch 004 A post-session in 3 skippable steps with later editing, strict TDD and parallel waves with the D-11 package gate. Owner authorized "planeja e executa direto"; Sketch 007 (Claro + Cacau) precedes the planning.
- [Phase 2 planning (2026-12-23, branch `gsd/phase-02-voice-capture`)]: raw transcript stored verbatim with a light whitespace-only cleanup as the editable clean version (no LLM); audio discarded by default, opt-in "Guardar áudio" as AES-256-GCM files under `/data/audio/` with an HKDF-derived key from `DB_KEY`; 10 min / 20 MB limits; runtime MIME detection + 3 s `IndexedDB` chunks + recovery queue; `ffmpeg` (Debian) as a piped FLAC fallback in the default image; `STTProvider` adapters `groq` 1.7.0 (`whisper-large-v3-turbo`, default) and `openai` 3.58.0 (`whisper-1`) in the default image, `faster-whisper` 1.2.1 behind the optional extra `local-stt` and Compose profile; `fake` provider for tests refused in production; `tags` + `note_tags` tables reusable by Phase 3; AnalyserNode on `stream.clone()` only. Research verified: Groq ZDR is a self-serve Data Controls toggle (audio transcriptions ZDR-eligible; otherwise 30-day reliability/abuse logs), OpenAI `/v1/audio/transcriptions` retains no abuse logs/application state; prices $0.04/h (Groq turbo), $0.006/min (OpenAI whisper-1).
- [Still pending]: AI-assisted share summary and the full provider transparency screen (Phase 5). The LLM provider abstraction landed in Phase 4 (D-01); embeddings were decided against (D-02: FTS5 + tags + recency pre-filter, on-demand LLM).

### Pending Todos

- Owner: deploy Phase 3 follow-ups + Phase 4 (+ the ✦ Reescrever polish) on the VPS (migrations `0005_contained_ai` and `0006_note_original_body` run at startup, both additive; back up `/data` first; rebuild the frontend in the same image; no new package); `.env` gains `LLM_PROVIDER=groq` (default), optionally `LLM_MODEL`, `OPENROUTER_API_KEY`, `OLLAMA_BASE_URL`, `LLM_TIMEOUT_SECONDS`, `AI_PROVIDER_ZDR`.
- Owner: real-phone gate of Phase 4 with the real provider — first real `GROQ_API_KEY` call (PT-BR quality of `openai/gpt-oss-120b`, latency ≤ 8 s typical), consent gate, organize/tags/connections/radar/questions on the sheet, Pauta by theme, Ajustes › IA revoke, both themes.
- Owner: if OpenRouter is chosen later, set the workspace privacy to "ZDR only" (the Groq global ZDR was confirmed on 2026-12-24).
- Phase 2 iPhone check (D-12) and the second Phase 3 real-phone check (after the redeploy) remain open owner gates.

### Blockers/Concerns

- [Spike open items]: Reconfirm API pricing at deploy. Zero Data Retention: the owner activated it in Groq's Data Controls on 2026-12-23 (D-07) and validated `GROQ_API_KEY` with an HTTP 200 from `whisper-large-v3-turbo` (`.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 5).
- [Repository]: Remote `guilherminol/between-sessions` does not exist on GitHub yet; nothing pushed. No `git push` without owner approval.
- [Phase 1 gates]: blocking-human checkpoint on the pinned package list before any install (plan 01-01, D-11 — passed); VPS deploy approval (plan 01-04, D-10 — open); owner verification on a real phone (plan 01-05, D-12 — open).
- [Phase 4 gates]: execution waits for the owner's review of Sketch 008 and the plans; D-11 — no new npm/PyPI package needed (informational); the real provider run (owner's `GROQ_API_KEY`, ZDR global) is a manual gate after the deploy.
- [Phase 2 gates]: real iPhone + Android recording/lock/recovery check still open (plan 02-05 Task 2, D-12 — checklist in `02-05-SUMMARY.md`). D-07 closed on 2026-12-23 by the owner: Groq ZDR enabled and `GROQ_API_KEY` validated (HTTP 200, `whisper-large-v3-turbo`); only the pricing reconfirmation stays with the deploy step (plan 02-05 Task 3). Deferred to the deploy gate (no Docker/ffmpeg on this host): `docker compose build` of both images, image-size delta of the ffmpeg layer, `ffmpeg`/`ffprobe` inside the image, the real iOS `audio/mp4` conversion, a real Groq/OpenAI call.

## Deferred Items

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| v2 | Therapist space (THRP-01..03), voice-first post-session (CAP-V2-01), extra languages and `local-privacy` profile (PLT-V2-01/02) | Tracked in REQUIREMENTS.md v2 | 2026-12-23 | v2.0 |

## Session Continuity

Last session: 2026-12-24T20:30:00.000Z
Stopped at: Phase 4 planned (context, research, Sketch 008, five plans); the owner reviews Sketch 008 and the plans before `/gsd-execute-phase 4`
Resume file: .planning/phases/04-contained-ai/04-CONTEXT.md
