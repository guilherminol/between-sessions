# Roadmap: Between Sessions

## Overview

The project delivers the personal MVP of Between Sessions (Entre Sessões) in five vertical phases: a foundation with text capture running self-hosted on the owner's VPS, voice capture with pluggable transcription, the sessions panel (agenda, timeline, connections, post-session), contained on-demand AI, and selective sharing with the privacy controls required by the LGPD. Each phase delivers an end-to-end user capability that the owner can dogfood in their own therapy; the v2 therapist space stays out of this roadmap until the CFP review.

## Milestones

- 🚧 **v1.0 Personal MVP** - Phases 1-5 (Phases 1-2 merged into `main` on 2026-12-23 with the owner's approval after the real-phone validation on Android and the VPS deploy; the iPhone check of gate D-12 stays pending; Phase 3 executed and checked on the owner's Android; Phase 4 executed, polished (`✦ Reescrever`) and fast-forwarded into `main` on 2026-12-25 after the owner's phone check; Phase 5 planned on 2026-12-26 and executed locally on 2026-12-28 on `gsd/phase-05-selective-sharing-privacy`, 05-01…05-08 in three waves; the three 05-08 integration findings resolved by the orchestrator (`49457e2`); owner gate: deploy + a real link through WhatsApp)
- 📋 **v2.0 Therapist Space** - therapist accounts, per-note visibility and light two-way (planned, pending CFP review; not in this roadmap)

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Foundation & Text Capture** - Installable PT-BR PWA + FastAPI + encrypted storage + single-user gate + Docker Compose; the patient saves a text note
- [ ] **Phase 2: Voice Capture & Transcription** - Recorder resilient to iOS lock (IndexedDB chunks), pluggable `STTProvider` (Groq default), review bottom sheet, audio discarded by default
- [ ] **Phase 3: Sessions Panel — Agenda, Timeline & Post-Session** - Living agenda with 3-state triage, dated timeline, manual connections, one-tap tags and the 3-step post-session record
- [x] **Phase 4: Contained AI — Organizer & Reflective Questions** - On-demand clean-up (original preserved), tag/connection suggestions, agenda themes, pattern radar and 1–2 reflective questions with hard limits (executed 2026-12-24 on `gsd/phase-04-contained-ai`; owner gate: deploy + real phone + the owner's own `GROQ_API_KEY` run)
- [x] **Phase 5: Selective Sharing & Privacy Controls** - 2-step selective share with exact preview, temporary revocable read-only link, one-click export/delete, provider transparency and consent (executed locally 2026-12-26 → 2026-12-28 on `gsd/phase-05-selective-sharing-privacy`, eight plans in three waves; owner gate: deploy + real link through WhatsApp + the first real `✦ Sintetizar abertura` run + the `curl -I` header check)

## Phase Details

### Phase 1: Foundation & Text Capture
**Goal**: The patient can install the PWA on their phone, open it through a private access gate, type a thought and find it saved as a dated note — with the whole stack self-hosted via Docker Compose on the 1 vCPU VPS and note bodies encrypted at rest.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: CAP-02, PLT-01, PLT-02, PLT-03, PLT-04, ACC-01, PRV-03
**Success Criteria** (what must be TRUE):
  1. The patient can install the app from the phone browser and open it full-screen from the home screen, in PT-BR, with the approved warm-paper look (Variant D, Castanho `#8E5238`).
  2. The patient can type a thought in the inbox and find it saved as a dated note after reopening the app.
  3. Anyone who is not the owner is refused access; no note content is readable without passing the access gate.
  4. Note bodies are unreadable at rest without the server key, and the app is only served over HTTPS.
  5. `docker compose up` on the VPS brings frontend and backend up together within the 1 vCPU / 3.8 GiB budget, alongside the services already running there.
**Plans**: 3/5 plans executed in 3 waves (parallel Wave 2 on disjoint files; owner gates: package list before any install, VPS deploy approval, real-phone verification)
Plans:
**Wave 1**
- [x] 01-01-PLAN.md — Walking Skeleton: backend + frontend scaffolds, SQLCipher (FTS5) through SQLAlchemy/Alembic, PT-BR string module, tokens and basic shell, PWA config, Compose on 127.0.0.1; tracer: note → encrypted file → dated card; **blocking gate: pinned package list (D-11)** (CAP-02, PLT-01, PLT-02, PLT-03, PLT-04, PRV-03)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-02-PLAN.md — Passkey + backup password, bootstrap, secure session cookie, rate limit, Ajustes access panel, passkey e2e with the virtual authenticator; runs in parallel with 03 and 04 on disjoint files (ACC-01, PRV-03) — wave 2
- [x] 01-03-PLAN.md — Full shell of Sketch 001 D (Inbox, Sessões preview, Ajustes layout), offline draft + outbox with idempotent sync, PWA installability and no-API-caching e2e, a11y (CAP-02, PLT-01, PLT-02, PLT-03)
- [ ] 01-04-PLAN.md — Production image and Compose hardening, `.env.example`, Caddy/Nginx examples, README self-hosting; **blocking gate: VPS deploy approval (D-10)** (PLT-04, PRV-03, ACC-01)

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 01-05-PLAN.md — Full suites on the Compose stack, combined e2e flow (access → passkey → offline → sync → 401), wrong-key 503; **blocking gate: owner verification on a real phone (D-12)** (CAP-02, PLT-01, ACC-01, PRV-03)
**UI hint**: yes

### Phase 2: Voice Capture & Transcription
**Goal**: The patient can dictate a thought and get a dated, reviewed note — even if the screen locks mid-recording — with the raw transcript preserved and the audio discarded by default, through a pluggable `STTProvider`.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: CAP-01, CAP-03, CAP-04, CAP-05, CAP-06, STT-01, STT-02
**Success Criteria** (what must be TRUE):
  1. The patient can dictate a 20-second thought and see a clean, dated note in the review bottom sheet with the raw transcript one toggle away and tags editable before saving.
  2. Locking the screen or switching apps mid-recording on an iPhone does not lose the audio; the recording completes from the chunks persisted in IndexedDB.
  3. The same recording flow works on Android Chrome (`audio/webm;codecs=opus`) and iOS Safari (`audio/mp4`) with no manual format choice.
  4. After saving, the raw audio is deleted by default; with "keep audio" turned on, the file stays attached to the note.
  5. Changing the `STT_PROVIDER` environment variable switches the transcription backend without code changes (Groq default; the OpenAI adapter transcribes the same upload).
**Plans**: 4/5 plans executed in 3 waves (parallel Waves 1 and 2 on disjoint files); plan 02-05 halted at the owner gates: real iPhone check (D-12, Android validated 2026-12-23) — D-07 closed 2026-12-23 (Groq ZDR on, key validated). Merged into `main` on 2026-12-23 (owner's approval) together with the post-validation polish (Cacau dark theme, Aparência, capitalized tags, auto-pause when hidden)
Plans:
**Wave 1**
- [x] 02-01-PLAN.md — Backend tracer: dependencies, STT settings, migration 0003 (tags, note_tags, audio_files), `STTProvider` protocol + `fake`, light cleanup, `POST /api/transcriptions`, voice notes with `raw_transcript`/tags, groq/openai adapters, `ffmpeg` FLAC fallback, `faster-whisper-local` adapter, AES-256-GCM audio store with delete cascade; **blocking gate: new-package list (D-11)** (CAP-01, CAP-05, CAP-06, STT-01, STT-02) — runs in parallel with 02-02 on disjoint files
- [x] 02-02-PLAN.md — Frontend recorder engine: `IndexedDB` v2 (recordings/chunks), runtime MIME detection, `MediaRecorder` 3 s chunks, cloned-stream `AnalyserNode`, 10-minute cap, `useRecorder`, multipart client, recovery queue with single in-flight (CAP-03, CAP-04, STT-02)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-03-PLAN.md — Voice UI per Sketch 002 A: sheet with focus trap, live wave, safe pill, transcribing + provider badge, review (clean/raw/tags/keep-audio), recovery banner, live voice button, voice note card, outbox voice fields — depends on 02-02 (CAP-01, CAP-03, CAP-05, CAP-06, STT-01)
- [x] 02-04-PLAN.md — Packaging: `ffmpeg` layer + `INSTALL_LOCAL_STT` build arg in the Dockerfile, Compose profile `local-stt`, `.env.example` STT variables, README "Transcription providers" (ZDR, pricing, local profile) — depends on 02-01 (STT-01, STT-02)

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 02-05-PLAN.md — Integration: e2e with the fake microphone on the `fake` provider (record → transcribe → review → save; keep-audio; interrupted → recovery; offline save → sync), axe on the voice states, voice step in the combined flow, both full suites; **blocking gates: owner check on a real iPhone + Android (D-12) and ZDR + pricing confirmation (D-07)** (CAP-01, CAP-03, CAP-04, CAP-05, CAP-06, STT-01, STT-02)
**UI hint**: yes

### Phase 3: Sessions Panel — Agenda, Timeline & Post-Session
**Goal**: The patient has a living agenda for the next appointment, a dated timeline of what happened since the last one, manual connections between notes and a 3-step post-session record that triages the agenda.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: AGD-01, AGD-02, AGD-03, AGD-04, AGD-05, PST-01
**Success Criteria** (what must be TRUE):
  1. Every saved note appears in the agenda as `para levar` until the patient triages it.
  2. In the post-session flow the patient can mark each agenda item `✓ Citado`, `→ Rola` or `· Não rolar` in one tap, then record "what resonated" (typed or dictated) and the weekly commitments, skipping any step.
  3. Items still pending when a session is recorded show up in the next session's agenda automatically.
  4. The patient can open a dated timeline and see what happened since the last appointment.
  5. The patient can link two notes and see the connection on both note sheets, and tag an emotion or trigger in one tap.
**Plans**: 5/5 executed on 2026-12-24 in 2 waves (wave 1 in parallel: 03-01 backend, 03-02 note sheet, 03-03 Sessões, 03-04 Caderno search; wave 2: 03-05 integration + e2e + axe both themes) with strict TDD in every task; no new package (D-11 informational). Suites: backend 202 passed, `npm test` green (Vitest 427, Playwright 44, axe 18, wrong-key 503). Owner gate pending: real-phone check after the VPS deploy (migration `0004_sessions_panel`)
- [x] 03-01-PLAN.md — Backend: migration 0004 (appointments, commitments, note_connections), `PATCH /api/notes/{id}`, FTS5 search + tag/status filter, bidirectional connections + local candidates, kept-audio streaming (`206` Range) + audio-only delete, appointments (close session with automatic roll, next agenda, timeline, later edit, next date) — AGD-01…05, PST-01 (wave 1)
- [x] 03-02-PLAN.md — Frontend note sheet (Sketch 003 A+C): status menu, edit title/body, one-tap tags, audio player + erase, connections + connect drawer with local candidates, raw drawer, delete with confirmation, disabled `Pergunta IA` — AGD-02, AGD-04, AGD-05 (wave 1)
- [x] 03-03-PLAN.md — Frontend Sessões: `Pauta | Linha do tempo`, agenda (number, editable next date, commitments, items, `Fechar sessão`), timeline (search, tag filter, editable session cards), Pós-Sessão 3 steps with dictation + mood + commitments — AGD-01…03, PST-01 (wave 1)
- [x] 03-04-PLAN.md — Frontend Caderno: search bar + tag filter (server-side FTS5, debounced, offline cards matched locally) — AGD-03, AGD-04 (wave 1)
- [x] 03-05-PLAN.md — Integration (sheet + flow wired into Sessões and Caderno), e2e (sessions, sheet, post-session with fake mic), axe in both themes, full suites, docs — all requirements (wave 2)
Context: `03-CONTEXT.md`, `03-RESEARCH.md`, `03-VALIDATION.md`, `03-UI-SPEC.md` (from Sketch 007), `03-PATTERNS.md`
**UI hint**: yes

### Phase 4: Contained AI — Organizer & Reflective Questions
**Goal**: On demand, the AI organizes the patient's notes (clean text with the original preserved, tags, connections, agenda themes, recurring patterns) and offers 1–2 short reflective questions — never as a therapist and never unprompted.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: AIS-01, AIS-02, AIS-03, AIS-04, AGD-06, PRV-04, PRV-05 (pulled into this phase by D-06: the Ajustes › IA card and the highlighted consent; the full provider transparency screen stays in Phase 5)
**Success Criteria** (what must be TRUE):
  1. From a note, the patient can ask the AI to clean up the dictated text and gets a cleaned version while the original stays intact and reachable.
  2. On demand, the AI suggests tags, connections to earlier notes and agenda grouping by theme, and the patient can accept or dismiss each suggestion.
  3. The `✦ Pergunta IA` sheet from the note's bottom bar offers 1–2 short reflective questions only when the patient opens it; nothing appears unprompted.
  4. No AI response contains advice, diagnosis or coaching language, enforced by the system prompt, by output validation and by a test suite of adversarial prompts.
  5. The pattern radar on the note sheet shows recurring themes across the weeks.
**Plans**: 5 plans in 3 waves, planned on 2026-12-24 on `gsd/phase-04-contained-ai` after the owner's complete discussion (D-01…D-08 in `04-CONTEXT.md`) and Sketch 008 (Claro + Cacau, harness 71/71, axe 0); strict TDD in every task; no new package (D-11 informational). The owner approved Sketch 008 and the plans and confirmed the global Groq ZDR (chat included) on 2026-12-24; executed the same day in three waves — wave 1 (`04-01` backend ∥ `04-02` foundation), wave 2 (`04-03` note sheet ∥ `04-04` Pauta), wave 3 (`04-05` e2e + axe + docs) — commits `cfa4342`, `b8d5db9`, `b6cddfd`, `1f93c47`, `8451359`. Backend 384 passed, every frontend `npm test` step green run blocking (Vitest 616, Playwright 64 incl. `ai.spec` 9 and `a11y-ai` 8 in Claro and Cacau), axe 0 violations, 44 px targets; no new package, nothing pushed, VPS untouched.
- [x] 04-01-PLAN.md — Backend: `LLM_PROVIDER` adapters (Groq default + ZDR, OpenRouter `provider.zdr`, `ollama-local`, `fake` tests-only), migration 0005 (`users.ai_consent_at`, `notes.ai_questions`), consent + status endpoints with the 403 gate, guardrails (system rules, output validator with one retry, adversarial suite, crisis short-circuit), six on-demand endpoints over local pre-filters — AIS-01…04, AGD-06, PRV-04/05 (wave 1)
- [x] 04-02-PLAN.md — Frontend foundation: typed AI client with the `runAi` outcome wrapper, consent store + highlighted ConsentGate, CrisisBlock (CVV 188), `ai.ts` strings, Ajustes › IA card with revoke — AIS-04, PRV-04, PRV-05 (wave 1)
- [x] 04-03-PLAN.md — Note sheet: `✦ Organizar texto` preview (Aceitar/Descartar), `✦ Sugerir tags`, hybrid pattern radar + `✦ Sintetizar padrão`, `✦ Sugerir conexões` in `+ Conectar`, `✦ Pergunta IA` drawer with saved questions — AIS-01, AIS-02, AIS-03, AIS-04, AGD-06 (wave 2)
- [x] 04-04-PLAN.md — Pauta: `✦ Agrupar por tema` with `Ordem cronológica | Por tema`, view-only — AIS-02, AIS-04 (wave 2)
- [x] 04-05-PLAN.md — Integration: `LLM_PROVIDER=fake` in the local stack, e2e of every surface (consent, organize, tags, connections, radar, questions, crisis, themes, revoke), axe both themes + 44 px targets, full suites, docs — all requirements (wave 3)
Polish (2026-12-25, owner-approved after the Phase 4 phone check): `✦ Reescrever` — the same idea rewritten in the first person through the same three guardrail layers (own validator, growth cap instead of the content ratio) — and the kept original of a typed note (`notes.original_body`, migration `0006_note_original_body`; `Texto original` drawer with `Restaurar original`); backend 410 passed, frontend Vitest 635 / Playwright 67, strict TDD, no new package; commits `0ae00e8`, `3a823fd` and the e2e/docs commit.
Context: `04-CONTEXT.md`, `04-RESEARCH.md`, `04-VALIDATION.md`, `04-UI-SPEC.md` (from Sketch 008), `04-PATTERNS.md`
**UI hint**: yes

### Phase 5: Selective Sharing & Privacy Controls
**Goal**: The patient can share only the notes they choose through a temporary, revocable, read-only link the therapist opens without an account, and can export or delete everything in one click with clear provider transparency and consent.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: SHR-01, SHR-02, SHR-03, SHR-04, ACC-02, PRV-01, PRV-02 (PRV-04 and PRV-05 landed in Phase 4; this phase keeps the full provider transparency screen)
**Success Criteria** (what must be TRUE):
  1. The patient can select specific notes, see exactly the ~1-minute card the therapist will see, and create a temporary read-only link with `Expira 24h`, `1 leitura` or `Só texto`.
  2. The therapist opens the link in any browser without login and sees only the selected notes; the link stops working after expiry or revocation.
  3. The patient copies the link in one tap with `✓ Link copiado!` and revokes it from a visually separated control.
  4. The patient exports the full history (JSON and Markdown) and, separately, deletes everything permanently after a confirmation step.
  5. The provider transparency screen lists every processor (transcription, AI, storage) with retention terms and links to their terms, next to the Ajustes › IA card and the consent that Phase 4 already ships.
**Plans**: 8 plans in 3 waves, planned on 2026-12-26 after the owner's complete discussion (D-01…D-07 in `05-CONTEXT.md`) and Sketch 009 (Claro + Cacau, harness 151/151, axe 0, 44 px at 360 px), approved by the owner and executed locally 2026-12-26 → 2026-12-28 on `gsd/phase-05-selective-sharing-privacy` with strict TDD in every task; no new package (D-11 informational). Wave 1 (05-01 `04e1f32` ∥ 05-02 `7ce3a45` ∥ 05-03 `e35181e`), wave 2 (05-04 `fa20888` ∥ 05-05 `1f0f489` ∥ 05-06 `64e694d` ∥ 05-07 `939b284`), wave 3 (05-08: `fix 49457e2` — the three integration findings — then `feat(05-08)`). Suites on the final tree: backend 514 passed, 1 skipped; frontend Vitest 790; `npx playwright test` 93 passed in one invocation (20 spec files) and `npm run test:a11y` 26 passed, axe 0 violations in Claro and Cacau at 360 px incl. the public page in both color schemes; `check:i18n`, `eslint .`, `prettier --check .`, `tsc --noEmit` clean; `check-wrong-key` 503; `alembic heads` → `0007_shares`. **Resolved before the commit** (the three 05-08 findings, outside its file boundary, in `49457e2`): the public page's `Abrir resumo` form POST was refused by the Origin middleware in a real browser (`Origin: null` under `Referrer-Policy: no-referrer` → 403) — now accepted only with `Sec-Fetch-Site: same-origin`, five backend rows; two 44 px CSS rules (Pauta entry, the transparency drawer's `Fechar`); the stale `Privacidade` heading pin in `appearance.spec.ts`. Owner gate after the deploy: a real `1 leitura` link through WhatsApp (neutral preview → `Abrir resumo` → "Este resumo já foi aberto" → revoke), the first real `✦ Sintetizar abertura` run, `curl -I` on `/s/<token>`.
Plans:
**Wave 1**
- [x] 05-01-PLAN.md — Backend shares core: migration `0007_shares` (`shares` table), `ShareDocument` + `build_document` (the deterministic ~1-minute preview from note ids only, originals never enter), `app/share/{service,router}.py` (`POST /api/shares/preview`, `POST /api/shares` with a 256-bit `token_urlsafe(32)` token stored as SHA-256 and the absolute `url` in the create answer, `GET /api/shares` with the 7-day prune, `DELETE /api/shares/{id}`), the `resolve` / `consume` state machine (single use consumed exactly once), the empty `app/privacy/router.py` scaffold included in `main.py` — SHR-01, SHR-02, SHR-03, SHR-04 (wave 1) — (executed 2026-12-26, `04e1f32`; 24 tests, `alembic heads` → 0007_shares)
- [x] 05-02-PLAN.md — Backend AI `opening` task: `POST /api/ai/share/opening` (`✦ Sintetizar abertura`) through the Phase 4 layers (consent 403, crisis pre-check on every selected note before any provider call, strict schema, `_validate_opening` with one retry → 422 `ai_output_refused`), the fake provider's `canned_opening`, adversarial rows — SHR-02, AIS-04, PRV-05 (wave 1) — (executed 2026-12-26, `7ce3a45`; 16 opening tests + the shared adversarial rows)
- [x] 05-03-PLAN.md — Frontend foundation: `share.ts` + `privacy.ts` string modules (the Phase 1 privacy placeholder removed), the typed clients (`features/share/api.ts` incl. `synthesizeOpening` through `runAi`, `shareText.ts` with the clipboard fallback, `features/privacy/api.ts` with `downloadExport` / `eraseAll`), the PWA `navigateFallbackDenylist` entry for `/s/` — SHR-03, SHR-04, PRV-01, PRV-02, PRV-04 (wave 1) — (executed 2026-12-26, `e35181e`; Vitest 686, the `/s/` denylist in sw.js)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-04-PLAN.md — Backend public page: the five server-rendered HTML states (`gate_page`, `open_page`, expired / consumed / revoked / invalid) with `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`, both token sets under `prefers-color-scheme`, no JavaScript; `GET /s/{token}` (neutral metadata only) + `POST /s/{token}/open` (reveals the snapshot, consumes a single-use link); the per-IP rate limit, the `/s/` exclusion from the SPA fallback, the `uvicorn.access` token redaction, compose env — SHR-03, SHR-04, ACC-02 (wave 2) — (executed 2026-12-26, `fa20888`; 25 page / route / rate-limit rows + 7 logging rows)
- [x] 05-05-PLAN.md — Backend privacy: `GET /api/data` summary, `GET /api/data/export.json` and `GET /api/data/export.md` (every text incl. `raw_transcript` / `original_body`, no password hashes / WebAuthn / keys / audio), `POST /api/data/erase` with `{confirm: "APAGAR"}` removing every patient table and audio file while keeping `users` / `credentials` / `sessions` — PRV-01, PRV-02 (wave 2) — (executed 2026-12-26, `1f0f489`; 13 tests)
- [x] 05-06-PLAN.md — Frontend share sheet: `Compartilhar seleção` on the Pauta, the full-screen two-step sheet (step 1 selection: agenda on top unchecked, Caderno search, optional commitments; step 2: the document, the editable opening note with `✦ Sintetizar abertura`, `Expira 24h | 1 leitura | Só texto`, the alias, the link box with `✓ Link copiado!` and the separated confirmed revoke, `Só texto` without a server link) — SHR-01, SHR-02, SHR-03, SHR-04 (wave 2) — (executed 2026-12-26/27, `64e694d`; 80 tests over the share sheet)
- [x] 05-07-PLAN.md — Frontend privacy card: Ajustes › Privacidade e dados (active links with the confirmed revoke, `Exportar JSON` / `Exportar Markdown` with the conditional audio notice, the transparency drawer of the three processors with badges and official links, the `APAGAR`-gated erase dialog that also clears IndexedDB and keeps the login), the IA card separate below — SHR-04, PRV-01, PRV-02, PRV-04 (wave 2) — (executed 2026-12-28, `939b284`; 79 tests over the privacy card)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 05-08-PLAN.md — Integration: e2e `share.spec.ts` (entry → selection → preview → ✦ opening → modes → link → copy → public page in a cookie-less context → consumed / expired / revoked → `Só texto`), `privacy.spec.ts` (links, downloads, transparency, typed erase with the login surviving), `a11y-share.spec.ts` (axe in Claro and Cacau, 44 px at 360 px, the public page in both color schemes), full frontend and backend suites run blocking, README / STATE / ROADMAP / `.env.example` — all requirements (wave 3) — executed 2026-12-28 on the fake stack: `share.spec.ts` 13 rows (11 green; (h) and (h3) red on the 05-04 Origin finding, scratch-proven green once the middleware accepts the browser's form POST), `privacy.spec.ts` 7, `a11y-share.spec.ts` 6 (4 red on the two 44 px CSS rules, scratch-proven green with them), `pwa.spec.ts` + the `/s/` row, `a11y-sessions` + the entry row, `a11y-ai` untouched (10 green); README / `.env.example` / STATE / ROADMAP updated; D-11 no new package
Context: `05-CONTEXT.md`, `05-RESEARCH.md`, `05-VALIDATION.md`, `05-UI-SPEC.md` (from Sketch 009), `05-PATTERNS.md`
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation & Text Capture | v1.0 | 3/5 | In Progress | - |
| 2. Voice Capture & Transcription | v1.0 | 4/5 | In Progress | - |
| 3. Sessions Panel — Agenda, Timeline & Post-Session | v1.0 | 5/5 | Executed, merged into `main` and checked on the owner's phone (second real-phone check open) | - |
| 4. Contained AI — Organizer & Reflective Questions | v1.0 | 5/5 | Executed and merged into `main` (2026-12-25); owner gate: VPS deploy + first real provider run | - |
| 5. Selective Sharing & Privacy Controls | v1.0 | 8/8 | Executed locally on `gsd/phase-05-selective-sharing-privacy` (2026-12-28); three 05-08 findings resolved (`49457e2`); owner gate: deploy + real link through WhatsApp + first real `✦ Sintetizar abertura` + `curl -I` | - |
