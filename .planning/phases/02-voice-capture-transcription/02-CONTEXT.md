# Phase 2: Voice Capture & Transcription - Context

**Gathered:** 2026-12-23
**Status:** Ready for planning

<domain>
## Phase Boundary

The patient can dictate a thought and get a dated, reviewed note — even if the screen locks mid-recording — with the raw transcript preserved and the audio discarded by default, through a pluggable `STTProvider` (ROADMAP.md Phase 2; requirements CAP-01, CAP-03, CAP-04, CAP-05, CAP-06, STT-01, STT-02).

Inside the boundary: the voice button in the Inbox becomes live; a calm bottom sheet over the Inbox (Sketch 002 Variant A) records with runtime MIME detection, persists every chunk to `IndexedDB` against iOS lock/app switch, shows a real audio wave through a cloned stream, and recovers interrupted or offline recordings; the backend transcribes through `STTProvider` adapters (`groq` default, `openai`, `faster-whisper-local` behind an optional extra) with an `ffmpeg` conversion fallback, returns the raw transcript untouched next to a lightly cleaned preview, stores the note with `raw_transcript`, editable tags and — only when the patient opts in — an AES-256-GCM encrypted audio file; a discreet provider badge names who transcribes.

Outside this phase: agenda triage of voice notes, one-tap tags on saved cards and connections (Phase 3 — this phase only creates the `tags` table and the review-sheet editor that Phase 3 reuses); the AI organizer writing into the clean version (Phase 4 — this phase only keeps the clean-version field ready); delete-all, export, provider transparency in Ajustes and consent screens (Phase 5 — this phase only adds the audio cascade behind a note-deletion endpoint); the `local-privacy` LLM profile (v2).

**Provenance:** the six topics below were discussed and approved by the owner through the Secreatário on 2026-12-23 before this file was written. No `/gsd-discuss-phase` run produced this file; the discussion happened outside GSD and is recorded here verbatim in decision form.

**Base:** this phase is planned and executed on the branch `gsd/phase-02-voice-capture`, created from `gsd/phase-01-foundation-text-capture` (not from `main`, because Phase 1 still waits for DNS propagation and the real-phone check D-12 before merging). Phase 2 builds directly on the Phase 1 code: the typed PT-BR resource, the `idb` schema v1 (`draft`, `outbox`), the disabled `VoiceButton`, the `Note` model and the session gate.

</domain>

<decisions>
## Implementation Decisions

### Reviewed text versus raw transcript (CAP-01, CAP-06, Sketch 002 A)
- **D-01:** The text returned by the STT provider is stored **verbatim in `raw_transcript`** and never modified. The review bottom sheet (Sketch 002 A) shows an **editable preview with light local cleanup** — normalization of spaces and line breaks only, no LLM in Phase 2 — plus a **toggle to see the raw transcript** (mono type, read-only) and manual editing before saving. The saved `body` is the clean-version field; it is prepared so the Phase 4 on-demand organizer can write into it later while `raw_transcript` stays intact.

### Opt-in audio storage (CAP-05, PRV-03)
- **D-02:** By default the raw audio is **deleted automatically after transcription and confirmation of the note**: it is never written to the server disk in the default path, and the phone deletes the recording and its chunks from `IndexedDB` once the note is saved. When the patient explicitly turns on **"Guardar áudio"**, the audio is saved as an **encrypted file under `/data/audio/` (AES-256-GCM with a key derived through HKDF from `DB_KEY`)** plus metadata in the SQLCipher database (id/path, mime, duration, size, nonce; the GCM tag travels appended to the ciphertext). The encrypted file is **removed together with the note** (or with everything) when deleted. The container runs `read_only: true` with the `/data` volume writable by `uid=999 app`.

### Limits, iOS container fallback and the offline queue (CAP-03, CAP-04, STT-02)
- **D-03:** The limit is **10 minutes / 20 MB per recording**, enforced on the client and on the backend. The MIME type is detected at runtime with `MediaRecorder.isTypeSupported` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`), recording with a `timeslice` of 2–5 s and **persisting every chunk immediately in `IndexedDB`** to survive screen lock or app switching on iOS.
- **D-04:** Recordings made offline or interrupted by the OS live in an **offline queue in `IndexedDB`**: when the connection returns or the app reopens, the app recovers the chunks and queues/processes the transcription without data loss, with a discreet recovery banner when an interrupted recording is found.
- **D-05:** **`ffmpeg` is included in the Docker image only as a conversion fallback** for when the STT provider rejects the container sent (for example the iOS `fMP4`), respecting the RAM/image budget of the 1 vCPU / 3.8 GiB VPS and the `read_only` rootfs: conversions happen in `/tmp` (tmpfs) and the temporary file is deleted right after.

### Pluggable `STTProvider` adapters (STT-01)
- **D-06:** Transcription goes through a **plug-and-play `STTProvider` interface selected by the `STT_PROVIDER` environment variable** with no code changes. **`groq`** (`whisper-large-v3-turbo`, the default) and **`openai`** are complete and ready in the default Docker image, which stays light for the VPS. **`faster-whisper-local`** is implemented in code as a real adapter but packaged through an **optional extra** (`pyproject.toml` optional dependency + optional Compose profile for self-hosters with more CPU/GPU), never inflating the default image.
- **D-07:** The **Zero Data Retention (ZDR) policy and the current Groq/OpenAI pricing** are checked explicitly in `02-RESEARCH.md` and come back as a **human verification item before production** (the owner confirms the settings in the provider console before real API keys go into the VPS `.env`).

### Editable tags in the review sheet (CAP-06)
- **D-08:** Phase 2 already creates the **`tags` model/table** (directly reusable by Phase 3 / AGD-05), and the review bottom sheet shows **suggested emotion/trigger chips** plus the option to **type a free tag** before saving — always optional, never required to save.

### Recording visuals and iOS recovery (Sketch 002 A + Spike 001)
- **D-09:** The real audio wave uses an **`AnalyserNode` fed by a cloned stream (`stream.clone()`)**: the original `MediaStream` stays isolated for the `MediaRecorder`, the analyser only sees the clone, and the UI degrades gracefully to a **calm pulse** if `AudioContext` fails or is blocked. The **real-iPhone test at the Phase 2 human gate is mandatory** to confirm the waveform path does not produce silent audio on WebKit.
- **D-10:** The bottom sheet shows a **discreet badge with the active provider** (`Groq API` / `OpenAI` / `Local`) and a **recovery banner** whenever an interrupted recording is found saved in `IndexedDB`.

### Process steps and mandatory gates
- **D-11:** Before any `uv add`, `uv sync` or `apt-get install` for this phase, execution stops at a **blocking human checkpoint** showing the full list of new packages (name, exact version, purpose, optional or default) — the same package-legitimacy gate used in Phase 1 (D-11 there).
- **D-12 [informational]:** Human verification at the end of the phase (`human_verify_mode: end-of-phase`) on a **real iPhone and an Android phone**: install, record, lock the screen mid-recording, reopen and recover, see the wave move, review and save, and confirm the audio was discarded (or kept when opted in).
- **D-13 [informational]:** Git rules: commits as `guilherminol <guilherminolucasc@gmail.com>` through the global config, never with bot co-authorship, on the phase branch `gsd/phase-02-voice-capture`; no `git push`, pull request or merge without the owner's approval. The `main` and `gsd/phase-01-foundation-text-capture` branches are not touched.
- **D-14:** Provider API keys (`GROQ_API_KEY`, `OPENAI_API_KEY`) live **only in the Compose `.env`** (documented in `.env.example`, never committed, never logged). Automated tests and the local stack run on a **`fake` provider** that is refused in production.

### Decisions carried from PROJECT.md and Phase 1 (approved by the owner, valid for this phase)
- **D-15:** Stack and conventions: React + Vite PWA (TypeScript) and FastAPI (Python); PT-BR UI in the typed resource module; English code, docs and commits; AGPL-3.0; design tokens from `.planning/sketches/themes/default.css` (Variant D, Castanho `#8E5238`); Sketch 002 Variant A is the approved flow.
- **D-16:** Hardware budget: 1 vCPU / 3.8 GiB RAM without GPU, shared with other services — no local model in the default path, one process, one volume, `/tmp` on tmpfs, `read_only` rootfs.
- **D-17:** Privacy: notes and transcripts are sensitive data (LGPD Art. 11); encryption at rest (SQLCipher for the database, AES-256-GCM for kept audio); no API caching in the service worker; no audio, transcript or key in logs.

### the agent's Discretion
- Provider client libraries (official `groq` and `openai` SDKs versus raw `httpx`), their exact versions and the default `openai` model id.
- The `fake` test provider used by automated tests and the local stack.
- Database schema details: the `tags` / `note_tags` / `audio_files` tables, the new `notes` columns (`raw_transcript`, `source`, `audio_id`) and the migration number.
- The upload flow shape (transcribe first, review, save the note, attach the audio afterwards only when opted in) and the exact endpoint paths.
- A note-deletion endpoint with audio cascade in Phase 2 (no delete button in the UI until Phase 5).
- The `IndexedDB` v2 store names and record shapes for recordings and chunks.
- The static PT-BR list of suggested emotion/trigger chips and the light-cleanup algorithm details (space and line-break normalization only).
- The `ffmpeg` installation route (Debian package in the runtime stage versus a static binary wheel) and the exact conversion command.
- The Compose profile name and resource limits for the optional local-Whisper image.
- E2E specifics: the fake microphone fixture, the synthetic WAV generator and the a11y spec files.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and decisions
- `.planning/PROJECT.md` — project context, constraints (hardware, LGPD, STT architecture, mobile audio) and key decisions.
- `.planning/REQUIREMENTS.md` — CAP-01, CAP-03, CAP-04, CAP-05, CAP-06, STT-01, STT-02 (v1) and the v2 items.
- `.planning/ROADMAP.md` — Phase 2 goal and the five success criteria.
- `.planning/phases/01-foundation-text-capture/01-CONTEXT.md` — Phase 1 decisions still in force (D-04 key via env, D-05 offline queue, D-07 strings module, D-08 no API caching, D-15 hardware budget).

### Technical spike (validated constraints)
- `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 1 — STT options and costs; § 2 — PWA audio facts (runtime MIME, fMP4, timeslice chunks, Web Audio trap); § 5 — open items (ZDR, pricing) verified in `02-RESEARCH.md`.
- `.planning/spikes/MANIFEST.md` — the non-negotiable list (runtime MIME detection, IndexedDB chunks, backend fallback, `STTProvider`, audio discard by default, Web Audio only after a real-iPhone test).

### Visual and functional contract (source of truth for the UI)
- `.planning/sketches/002-gravacao-e-transcricao/README.md` — Variant A wins: calm bottom sheet over the Inbox, quick review (clean preview, raw toggle, editable tags), local protection shown.
- `.planning/sketches/002-gravacao-e-transcricao/index.html` — Variant A markup and CSS: `.sheet` (22 px top radius, `.handle`), `.dot-live` (recording dot), `.waves` (7 bars, 34 px tall), `.safe-pill` (`Salvo offline · 3 chunks`), `Pausar` / `Concluir e transcrever`, review state `Prévia · Whisper`, `Ver texto bruto`, `#a-raw` block (`#F4EFE6`, mono), `.chip` / `.chip-b` tags, `Áudio será apagado ao salvar`, `Regravar` / `Salvar na pauta`, the saved card (`Agora · Whisper · Para levar`).
- `.planning/sketches/001-direcao-visual-e-layout/index.html` — `.ed-mic` (the voice button in the capture bar), `.ed-note` (dated card where tags appear).
- `.planning/sketches/themes/default.css` — tokens: palette (warm paper `#F7F4EE`, surface `#FFFDF9`, primary `#8E5238`), serif/sans/mono stacks, spacing scale, radii.

### Existing code this phase extends
- `frontend/src/features/inbox/{VoiceButton,NoteComposer,InboxPage,NoteCard}.tsx` — the disabled voice button, the composer that hosts it, the page that mounts the sheet, the card that gains tags.
- `frontend/src/features/inbox/{idb,queue,useNotes,api}.ts` — `IndexedDB` schema v1 (`draft`, `outbox`), the FIFO outbox, the note list merge, the note zod schema.
- `frontend/src/lib/api.ts` — the JSON `fetch` wrapper (gains multipart upload).
- `backend/app/{config,models,schemas,main}.py`, `backend/app/notes/{router,service,repository}.py` — settings, ORM models, Pydantic schemas, app factory and the notes API.
- `backend/alembic/versions/0001_initial.py`, `0002_webauthn.py` — migration pattern (next revision is `0003`).
- `Dockerfile`, `docker-compose.yml`, `.env.example`, `README.md`, `backend/pyproject.toml`, `backend/uv.lock` — packaging that gains `ffmpeg`, the STT variables and the optional extra.
- `frontend/e2e/{fixtures,local-stack,offline}.ts` — e2e fixtures, the local stack runner (env for the fake provider), offline helpers.

### Project rules
- `.agents/GEMINI.md` — GSD workflow enforcement for this repository.
- `README.md`, `LICENSE` (AGPL-3.0), `.gitignore`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `frontend/src/features/inbox/idb.ts`: `openLocalDB()` with `DB_VERSION = 1` and an additive `upgrade` guard per store — Phase 2 bumps to version 2 adding `recordings` and `chunks` without touching `draft`/`outbox` (Phase 1 Pitfall 7).
- `frontend/src/features/inbox/queue.ts`: FIFO flush with a single in-flight request, `subscribeQueue` listeners, and the iOS-friendly retry on `online`/`focus`/`visibilitychange`/20 s — the same retry triggers serve the transcription queue.
- `frontend/src/features/inbox/useNotes.ts`: merges server notes and outbox cards by date; `SaveOutcome` and `classifyError` are reused for voice notes.
- `frontend/src/features/auth/test-helpers.ts` and `frontend/e2e/fixtures.ts` (`loggedInPage`, `resetStack`, `ensureOwner`) — test helpers for logged-in flows.
- `backend/app/notes/service.py`: `create_note` idempotent on `client_id`, `validate_occurred_at`, `to_read` — voice notes go through the same path with extra fields.
- `backend/app/auth/dependencies.py`: `current_user` guards every new endpoint the same way.
- `backend/tests/conftest.py`: app fixture on a temp encrypted DB with a test key; `test_production_config.py` shows the `_env(monkeypatch, **overrides)` pattern for settings tests.
- `frontend/e2e/local-stack.ts`: `stackEnv()` — the place where `STT_PROVIDER=fake` and `AUDIO_DIR` join the local stack.

### Established Patterns
- Strings only from `src/i18n/pt-BR/*.ts` (guard `scripts/check-i18n.mjs` in `npm test`); per-feature CSS imported by components over `tokens.css`; serif for the patient's words, sans for the interface, mono reserved for the raw transcript.
- API access through `lib/api.ts` with `credentials: 'include'`; 401 → `auth:unauthorized`; errors classified into `network` / `generic`.
- Backend: one engine factory (`app/db.py`), Pydantic schemas with explicit limits, `Cache-Control: no-store` on API responses, Origin check on mutating methods, ruff + mypy strict.
- Migrations: Alembic revision ids `000N_name`, `down_revision` chained; models live in `app/models.py`, FTS triggers only in migrations.
- Packaging: multi-stage `Dockerfile` (`node:24-alpine` → `python:3.12-slim-bookworm`), `uv sync --frozen`, non-root `app`, Compose `read_only` + `tmpfs /tmp` + `mem_limit: 512m`.

### Integration Points
- Phone microphone → `getUserMedia` → `MediaRecorder` (original stream) and `AnalyserNode` (cloned stream) → chunks → `IndexedDB` → `POST /api/transcriptions` (multipart) → `STTProvider` → review sheet → `POST /api/notes` (+ `POST /api/notes/{id}/audio` when opted in).
- Backend → Groq (`https://api.groq.com/openai/v1/audio/transcriptions`) or OpenAI (`/v1/audio/transcriptions`) over HTTPS with the key from `.env`; `ffmpeg` in `/tmp` when the provider rejects the container.
- Docker volume `./data` → `/data/audio/*.bin` encrypted files next to the SQLCipher database.

</code_context>

<specifics>
## Specific Ideas

- The voice flow must feel like Sketch 002 A: the Inbox dims, a calm sheet rises with the serif line "Pode falar, eu organizo depois", the wave moves with the voice, and a small pill says the recording is safe on the phone (`Salvo offline · 3 chunks`).
- Recording stops by itself at 10:00 with the same `Concluir e transcrever` behaviour; `Pausar` / `Retomar` never breaks the chunk chain.
- The review sheet opens on the clean preview with the provider badge; `Ver texto bruto` reveals the verbatim transcript in mono; suggested tags are one tap, free tags are typed; `Salvar na pauta` saves; `Regravar` discards and starts over; the audio is deleted on save unless "Guardar áudio" is on, and the pill says so (`Áudio será apagado ao salvar` / `Áudio guardado com a nota`).
- Offline or interrupted recordings never disappear: a calm banner names what was found (`Uma gravação de 1 min 12 s ficou salva no celular`) with `Recuperar` and `Descartar`; recovery transcribes as soon as the connection is back.
- The provider badge is honest and small: `Groq API`, `OpenAI` or `Local` — the patient always knows who listens.
- Nothing is logged: no audio bytes, no transcript, no key — only the provider name and the request duration.

</specifics>

<deferred>
## Deferred Ideas

- Agenda triage of voice notes, one-tap tags on saved cards, connections between notes — Phase 3 (reuses the `tags` table and the review-sheet tag editor).
- AI clean-up of the dictated text into the clean-version field, suggested tags and connections — Phase 4 (the `body` field is the clean version; `raw_transcript` is immutable).
- Delete-all and export in one click, provider transparency in Ajustes, consent screens, a delete button on note cards — Phase 5 (this phase only ships the note-deletion endpoint with the audio cascade).
- `local-privacy` LLM profile with Ollama — v2 (the `local-stt` Compose profile covers only Whisper).
- Real WebKit device farms for automated tests — none in this phase; the real-iPhone check stays human (D-12).

</deferred>

---

*Phase: 02-voice-capture-transcription*
*Context gathered: 2026-12-23*
