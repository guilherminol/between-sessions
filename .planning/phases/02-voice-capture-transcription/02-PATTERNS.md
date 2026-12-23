# Phase 2: Voice Capture & Transcription - Pattern Map

**Mapped:** 2026-12-23
**Codebase type:** brownfield for production code (Phase 1 shipped `backend/` and `frontend/` on the branch `gsd/phase-01-foundation-text-capture`). Analogs below were verified this session on that code; the new voice surfaces also draw on `.planning/sketches/002-gravacao-e-transcricao/index.html` (Variant A).

## File Classification

| Planned production file | Role | Data flow | Closest analog (verified this session) |
|---|---|---|---|
| `frontend/src/features/inbox/idb.ts` (modified: v2) | `IndexedDB` schema — adds `recordings` + `chunks`; `OutboxItem` gains optional voice fields; `clearLocalData` covers the new stores | IDB ↔ recorder/outbox | `frontend/src/features/inbox/idb.ts:22-38` (additive `upgrade` guards per store; `DB_VERSION = 1` → 2) |
| `frontend/src/features/voice/lib/recordingStore.ts` | Recordings/chunks CRUD (create, append chunk, patch state, list interrupted/ready, read chunks, delete) | recorder → IDB; recovery ← IDB | `frontend/src/features/inbox/draft.ts` + `queue.ts` (small typed `idb` helpers; `pendingCount`, `subscribeQueue` listener pattern) |
| `frontend/src/features/voice/lib/mime.ts` | `pickMimeType()` over `MediaRecorder.isTypeSupported` | none (capability probe) | spike § 2 item 1 — **No Analog Found** for code |
| `frontend/src/features/voice/lib/recorder.ts` | `RecorderController`: `getUserMedia`, `MediaRecorder` with 3 s `timeslice`, pause/resume/stop/cancel, timer cap, events | mic → chunks → store | `queue.ts` single in-flight mutex and listener emission (`inFlight`, `listeners`) — **No Analog Found** for the recorder itself |
| `frontend/src/features/voice/lib/analyser.ts` | `attachAnalyser(clone, onLevels)` with graceful `null` fallback | cloned stream → levels | spike § 2 item 4 — **No Analog Found** |
| `frontend/src/features/voice/lib/transcribe.ts` | `transcribeBlob(blob, mime)`, `transcribeRecording(id)` (assemble chunks → upload → patch state) | IDB → `POST /api/transcriptions` | `frontend/src/features/inbox/api.ts:32-37` (`createNote` through `lib/api.ts` with a zod schema) |
| `frontend/src/features/voice/lib/recovery.ts` | Interrupted/ready lists, `recover(id)`, `discard(id)`; retry triggers | IDB ↔ transcribe | `frontend/src/features/inbox/queue.ts:83-93` (retry on `online`/`focus`/`visibilitychange`/20 s) |
| `frontend/src/features/voice/lib/useRecorder.ts`, `useRecovery.ts` | UI-facing hooks | engine → React | `frontend/src/features/inbox/useNotes.ts` (`useCallback`/`useEffect` + subscription pattern, `classifyError`) |
| `frontend/src/lib/api.ts` (modified: `postForm`) | Multipart `fetch` with cookies, typed errors, 401 event | components → `/api` | `frontend/src/lib/api.ts:14-47` (`request()` — same error mapping, no `Content-Type` for `FormData`) |
| `frontend/src/features/voice/api.ts` | `getTranscriptionConfig`, `saveVoiceNote`, `attachAudio`, `listTags` with zod schemas | UI → `/api` | `frontend/src/features/inbox/api.ts` and `features/auth/api.ts` (zod-parsed responses) |
| `frontend/src/features/inbox/api.ts` (modified) | `noteSchema` gains `raw_transcript`, `source`, `tags`, `has_audio`; `createNote` payload gains the voice fields | UI → `/api/notes` | `frontend/src/features/inbox/api.ts:4-13` |
| `frontend/src/features/inbox/queue.ts`, `useNotes.ts` (modified) | Outbox items carry voice fields; `fromOutbox` maps them; `addNote` accepts the extended payload | outbox → `/api/notes` | `frontend/src/features/inbox/queue.ts:60-82` (`CreateNotePayload` built per item), `useNotes.ts:63-72` (`fromOutbox`) |
| `frontend/src/features/voice/ui/VoiceSheet.tsx` | Bottom sheet container with focus trap and three states | hooks → panels | `.planning/sketches/002-…/index.html:110-115` (`.sheet`, `.handle`), `:194-230` (both states); `frontend/src/features/auth/LoginPage.tsx` for the calm state-machine pattern |
| `frontend/src/features/voice/ui/RecordingPanel.tsx` | Dot + label, serif prompt, wave, timer, buttons, safe pill | `useRecorder` | `002-…/index.html:194-207` (`.dot-live`, `.waves`, `#a-timer`, `Pausar` / `Concluir e transcrever`, `.safe-pill`) and CSS `:87-120` |
| `frontend/src/features/voice/ui/Wave.tsx` | 7 bars from `levels` or the calm animation | levels | `002-…/index.html:93-106` (`.waves i`, `@keyframes wave`, `.paused`) |
| `frontend/src/features/voice/ui/ReviewPanel.tsx` | `Prévia` + badge, editable clean text, raw toggle (mono), `TagEditor`, keep-audio, `Regravar` / `Salvar na pauta` | transcript → `saveVoiceNote` | `002-…/index.html:209-230` (`Prévia · Whisper`, `Ver texto bruto`, `#a-raw`, chips, `.safe-pill` hint, buttons) |
| `frontend/src/features/voice/ui/TagEditor.tsx` | Suggested chip groups + free input | selection → note payload | `002-…/index.html:221-224` (`.chip`, `.chip-b`); `frontend/src/components/ui/TextField.tsx` for the input |
| `frontend/src/features/voice/ui/ProviderBadge.tsx` | Provider label pill | config | `002-…/index.html:63` (`.p-badge`), `:213` (`Prévia · Whisper`) |
| `frontend/src/features/voice/ui/RecoveryBanner.tsx` | Calm card with recover/discard | `useRecovery` | `frontend/src/features/shell/ErrorBanner.tsx` (calm alert + retry) and `002-…/index.html:154-157` (`.pending-card` dashed card) |
| `frontend/src/features/voice/ui/voice.css` | Sheet, wave, pills, chips, raw block — tokens only | — | `002-…/index.html:66-157` (inline styles) + `frontend/src/features/inbox/inbox.css` (per-feature CSS convention) |
| `frontend/src/features/inbox/VoiceButton.tsx` (modified) | Enabled; `onStartRecording`; unsupported state | click → `InboxPage` | `frontend/src/features/inbox/VoiceButton.tsx:5-16` (disabled with `voiceHint`) |
| `frontend/src/features/inbox/NoteComposer.tsx`, `InboxPage.tsx` (modified) | Pass `onStartRecording`; mount `VoiceSheet` and `RecoveryBanner` | — | `frontend/src/features/inbox/InboxPage.tsx:11-37` (page composition with banners) |
| `frontend/src/features/inbox/NoteCard.tsx` (modified) | `voz` chip + tag row | `NoteView` | `frontend/src/features/inbox/NoteCard.tsx:19-23` (`.tag-warm` chip on the date row) |
| `frontend/src/i18n/pt-BR/voice.ts` + `pt-BR.ts` + `pt-BR/inbox.ts` (modified) | Every voice string; `inbox.voice` becomes `Falar nota` | read by components | `frontend/src/i18n/pt-BR/inbox.ts` (flat `as const` object, default export) and `pt-BR.ts` (feature composition) |
| `backend/app/config.py` (modified) | STT settings + validation (keys, fake refusal, limits) | env → app | `backend/app/config.py:31-63` (`Settings`, `validate_runtime`) |
| `backend/app/stt/base.py`, `__init__.py` | `STTProvider` Protocol, result/errors, `get_provider(settings)` | — | `backend/app/auth/dependencies.py` (thin typed modules); factory pattern — **No Analog Found** |
| `backend/app/stt/groq_provider.py`, `openai_provider.py`, `faster_whisper_provider.py`, `fake_provider.py` | Adapters | bytes → provider → text | **No Analog Found** (RESEARCH Pattern 4) |
| `backend/app/stt/cleanup.py` | `light_clean(raw)` | raw → clean | `backend/app/schemas.py:16-21` (`_first_line_title` — small pure helper with a unit test) |
| `backend/app/stt/convert.py` | `to_flac(data)` / `duration_seconds(data)` via `subprocess` | bytes → flac | **No Analog Found** (RESEARCH Pattern 5) |
| `backend/app/stt/service.py`, `router.py` | `transcribe_upload` with the one-shot fallback; `GET /api/transcriptions/config`, `POST /api/transcriptions` | upload → provider | `backend/app/notes/router.py` (`APIRouter(prefix="/api/notes", dependencies=[Depends(current_user)])`) and `notes/service.py` |
| `backend/app/models.py` (modified) + `alembic/versions/0003_voice_tags_audio.py` | `Tag`, `NoteTag`, `AudioFile`; `Note.raw_transcript`, `Note.source` | — | `backend/app/models.py:69-88` (`Note`), `alembic/versions/0002_webauthn.py` (revision id pattern `000N_name`) |
| `backend/app/schemas.py` (modified) | `TranscriptionResponse`, `TranscriptionConfig`, `TagRead`, `NoteCreate` voice fields, `NoteRead` voice fields | — | `backend/app/schemas.py:25-45` (`NoteCreate` with `Field` limits and validators) |
| `backend/app/tags/{service,router}.py` | `resolve_tags` (upsert by `(user_id, normalized)`), `list_tags`; `GET /api/tags` | — | `backend/app/notes/repository.py` (query helpers) — **No Analog Found** for tags |
| `backend/app/audio/crypto.py`, `store.py` | HKDF key derivation, AES-GCM encrypt/decrypt, save/delete under `audio_dir`, orphan sweep | bytes ↔ `/data/audio` | `backend/app/db.py` (one factory for the key material; key never persisted) — **No Analog Found** for the file store |
| `backend/app/notes/service.py`, `router.py` (modified) | Voice fields on create, `attach_audio`, `delete_note` cascade; `POST /{id}/audio`, `DELETE /{id}` | — | `backend/app/notes/service.py:36-58` (`create_note` idempotent on `client_id`), `notes/router.py` |
| `backend/app/main.py` (modified) | Includes `stt.router` and `tags.router`; startup orphan sweep | — | `backend/app/main.py:48-54` (`include_router` lines; lifespan for startup work) |
| `backend/pyproject.toml`, `uv.lock` (modified) | New runtime deps + optional extra `local-stt` | — | `backend/pyproject.toml:7-17` (pinned `dependencies`), `:38-44` (`[dependency-groups] dev`) |
| `Dockerfile` (modified) | Runtime stage installs `ffmpeg`; `INSTALL_LOCAL_STT` build arg | — | `Dockerfile:16-24` (builder stage `uv sync --frozen --no-dev`) |
| `docker-compose.yml` (modified) | Profile `local-stt` service | — | `docker-compose.yml` (single service with limits) |
| `.env.example`, `README.md` (modified) | STT variables; providers section | — | `.env.example` (commented variables) |
| `backend/tests/{conftest,test_stt_*,test_transcriptions,test_audio_store,test_tags,test_notes_voice,test_config_stt,test_production_config}.py` | Tests | — | `backend/tests/conftest.py` (temp encrypted DB fixtures), `test_production_config.py:14-30` (`_env(monkeypatch, **overrides)`) |
| `frontend/src/features/voice/lib/*.test.ts`, `ui/*.test.tsx`, `inbox/*.test.tsx` (modified) | Unit tests | — | `frontend/src/features/inbox/queue.test.ts` (fake-indexeddb + mocked fetch), `NoteComposer.test.tsx` |
| `frontend/e2e/{voice,voice-offline,a11y-voice}.spec.ts`, `make-tone-wav.mjs`, `fixtures.ts`, `local-stack.ts` (modified), `package.json` (modified) | E2E | — | `frontend/e2e/capture.spec.ts`, `offline.ts` (`goOffline/goOnline`), `fixtures.ts:19-60`, `local-stack.ts:40-56` (`stackEnv`) |

## Shared Patterns

- **Tokens only:** every color, font, radius and spacing from `tokens.css` custom properties (`.ed-mic`, `.tag-warm`, `.tag-sync` in `inbox.css`); the sheet CSS ports the sketch's inline styles onto the same variables.
- **Serif for the patient's words, sans for the interface, mono for the raw transcript:** `--font-serif` on the recording prompt and the clean preview; `--font-mono` reserved for `#a-raw`-style blocks (Phase 1 UI-SPEC).
- **Strings from i18n only:** `strings.voice.*` and the changed `strings.inbox.*`; `scripts/check-i18n.mjs` fails the build on literals.
- **Per-feature CSS files** imported by their components (`voice.css`); `inbox.css` keeps the mic/card tweaks — parallel plans stay on disjoint files.
- **API access through `lib/api.ts`:** JSON via `api.get/post`, multipart via the new `api.postForm`; `credentials: 'include'`; 401 → `auth:unauthorized`; errors classified `network` / `generic` by message.
- **Single in-flight operation with listeners:** `queue.ts` (`inFlight` mutex, `subscribeQueue`) is the model for the transcription queue in `recovery.ts` (Pitfall 13).
- **Retry triggers for iOS:** `online`, `focus`, `visibilitychange` (visible) and a slow interval — reused for recovery.
- **Idempotent creation by `client_id`:** the server answers 200 for a repeated `client_id`; the phone keeps using `crypto.randomUUID()` per note.
- **Backend security defaults:** every router declares `dependencies=[Depends(current_user)]`; `Cache-Control: no-store` on API responses; the Origin middleware covers the new mutating routes automatically; no bodies in logs.
- **Validated settings fail fast:** `validate_runtime()` raises on unsafe values; tests use `_env(monkeypatch, **overrides)` + `get_settings.cache_clear()`.
- **Migrations:** revision ids `000N_name`, `down_revision` chained, `batch_alter_table` for SQLite; models in `app/models.py`.
- **Pure helpers with focused tests:** `_first_line_title`, `validate_occurred_at`, `deriveTitle` (client mirror) — `light_clean` follows the same shape.
- **Commits:** `guilherminol <guilherminolucasc@gmail.com>` via the global git config, no co-authorship, on `gsd/phase-02-voice-capture` (D-13).

## No Analog Found

New files with no analog in the repository (they follow `02-RESEARCH.md`): everything under `backend/app/stt/` (protocol, adapters, cleanup, convert, service, router), `backend/app/audio/` (crypto, store), `backend/app/tags/`, the `0003` migration, `frontend/src/features/voice/**` (lib and ui), `voice.css`, `i18n/pt-BR/voice.ts`, `e2e/voice*.spec.ts`, `e2e/a11y-voice.spec.ts`, `e2e/make-tone-wav.mjs`.
