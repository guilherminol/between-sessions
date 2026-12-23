---
phase: 02-voice-capture-transcription
plan: 01
subsystem: stt
tags: [speech-to-text, groq, openai, faster-whisper, ffmpeg, fastapi-multipart, aes-gcm, hkdf, alembic, tags, pytest]

requires:
  - phase: 01-foundation-text-capture/01-01
    provides: "notes API with current_user gate, SQLCipher engine factory, Alembic chain (0002 head), Settings with validate_runtime, test fixtures"
provides:
  - "STTProvider protocol + get_provider(settings) selected by STT_PROVIDER: GroqProvider (groq 1.7.0, whisper-large-v3-turbo, lazy httpx client), OpenAIProvider (openai 3.58.0 on httpx2, whisper-1), FasterWhisperProvider (optional extra local-stt, lazy import, int8 cpu) and FakeProvider for tests"
  - "POST /api/transcriptions (multipart, streamed 20 MB cap → 413, MIME allow-list → 415, duration via ffprobe → 422, generic 502/504 codes, provider bodies never surfaced) returning raw_transcript verbatim + light_clean(cleaned_text); GET /api/transcriptions/config for the badge; one-shot ffmpeg FLAC fallback on ProviderRejected through a fixed argv with audio on stdin"
  - "Migration 0003_voice_tags_audio: notes.raw_transcript/source, tags, note_tags, audio_files; tags service (normalize, upsert keeping kind, usage counts) + GET /api/tags"
  - "POST /api/notes with source/raw_transcript/tags and NoteRead.{source, raw_transcript, tags, has_audio}; POST /api/notes/{id}/audio (AES-256-GCM, HKDF-derived key from DB_KEY, fresh nonce per file, atomic write under /data/audio); DELETE /api/notes/{id} with file-first cascade; startup orphan sweep"
  - "Settings: STT_PROVIDER (groq default), provider keys/models, STT_LANGUAGE, LOCAL_WHISPER_MODEL/THREADS, AUDIO_DIR, MAX_AUDIO_BYTES/SECONDS (10 min / 20 MB cap); production refuses fake and requires the provider key"
  - "Dependencies (owner-approved D-11 list): groq 1.7.0, openai 3.58.0, python-multipart 0.0.37, cryptography 51.0.1 (direct), httpx 0.29.0 (runtime); optional extra local-stt = faster-whisper 1.2.1 (locked, not installed by default)"
affects: [02-voice-capture-transcription/02-03, 02-voice-capture-transcription/02-04, 02-voice-capture-transcription/02-05, 03-sessions-panel]

actuals:
  tokens: 28000
  tasks: 4
  commits: 3

tech-stack:
  added: ["groq==1.7.0", "openai==3.58.0", "python-multipart==0.0.37", "cryptography==51.0.1 (direct)", "httpx==0.29.0 (runtime)", "optional extra local-stt: faster-whisper==1.2.1 (ctranslate2 4.9.4, av 19.1.0, onnxruntime 1.32.0, locked)"]
  patterns: ["STTProvider Protocol + get_provider factory with lazy adapter imports; adapters raise ProviderRejected/ProviderTimeout/ProviderError, the service maps them to generic HTTP codes", "Cloud SDK clients are built lazily on the first call so the badge works without a key in development and an empty key fails with a clear ProviderError", "ffmpeg fallback through a fixed argv with the audio on stdin/stdout and TMPDIR=/tmp — nothing touches the read-only rootfs", "Tags: upsert by (user_id, normalized) keeping the stored name/kind; note.tags ordered by lower(name), id", "Kept audio: row pending → atomic encrypted write → ready; delete removes the file before the row; startup sweep drops *.bin without a ready row"]

key-files:
  created:
    - backend/app/stt/__init__.py
    - backend/app/stt/base.py
    - backend/app/stt/cleanup.py
    - backend/app/stt/convert.py
    - backend/app/stt/service.py
    - backend/app/stt/router.py
    - backend/app/stt/groq_provider.py
    - backend/app/stt/openai_provider.py
    - backend/app/stt/faster_whisper_provider.py
    - backend/app/stt/fake_provider.py
    - backend/app/tags/__init__.py
    - backend/app/tags/service.py
    - backend/app/tags/router.py
    - backend/app/audio/__init__.py
    - backend/app/audio/crypto.py
    - backend/app/audio/store.py
    - backend/alembic/versions/0003_voice_tags_audio.py
    - backend/tests/test_config_stt.py
    - backend/tests/test_stt_cleanup.py
    - backend/tests/test_stt_providers.py
    - backend/tests/test_stt_convert.py
    - backend/tests/test_transcriptions.py
    - backend/tests/test_tags.py
    - backend/tests/test_audio_store.py
    - backend/tests/test_notes_voice.py
  modified:
    - backend/pyproject.toml
    - backend/uv.lock
    - backend/app/config.py
    - backend/app/models.py
    - backend/app/schemas.py
    - backend/app/main.py
    - backend/app/notes/service.py
    - backend/app/notes/router.py
    - backend/tests/conftest.py
    - backend/tests/test_production_config.py
    - backend/tests/test_db_encryption.py

key-decisions:
  - "Provider keys are required in production only: the local stack (ENV=development) starts with STT_PROVIDER=groq and no key, the badge reads provider/model from the lazy adapter, and a call without a key is a clear ProviderError"
  - "The OpenAI SDK 3.x refuses an empty api_key at construction, so both cloud adapters build their client lazily; OpenAIProvider uses httpx2.Timeout (the 3.x SDK rides on pydantic's httpx2 fork, not httpx)"
  - "A provider 400/415/422 is ProviderRejected → one FLAC retry when ffmpeg is on the PATH; 408/504 are ProviderTimeout → 504; everything else → 502 with the generic codes transcription_rejected / transcription_failed / transcription_timeout"
  - "Pydantic already refuses an unknown STT_PROVIDER at Settings construction; the factory's exhaustive branch is still tested through model_construct"
  - "DELETE /api/notes/{id} returns a fresh Response(status_code=204): returning the injected `response` parameter produced a status-less Starlette Response in the TestClient"
  - "uv add --optional installs the extra into the venv; `uv sync` (exact) afterwards restores the 'locked, not installed' default state"
  - "Tag order on notes is lower(name), id so the create response and later reads agree regardless of request order"

patterns-established:
  - "Streamed uploads: read_up_to() reads the spooled file in 1 MiB pieces and raises 413 before buffering beyond the cap"
  - "Sync `def` routes for blocking provider calls (FastAPI runs them in the threadpool)"
  - "HKDF domain separation derives the audio key from DB_KEY (no second secret); AAD binds each ciphertext to its file id"
  - "Tests never call a provider: SDK classes are monkeypatched with recording doubles; the real ffmpeg conversion is skipif without ffmpeg"

requirements-completed: [CAP-01, CAP-05, CAP-06, STT-01, STT-02]

coverage:
  - id: D1
    description: "Transcription through STTProvider by env with four adapters; fake refused in production, keys required in production only"
    requirement: STT-01
    verification:
      - kind: unit
        ref: "backend/tests/test_config_stt.py, test_stt_providers.py (factory, SDK call shapes, httpx/httpx2 timeouts, error mapping, lazy clients)"
        status: pass
  - id: D2
    description: "POST /api/transcriptions: both containers, 20 MB cap, MIME allow-list, raw transcript verbatim + light cleanup, generic errors, ffmpeg FLAC fallback on rejection"
    requirement: STT-02
    verification:
      - kind: unit
        ref: "backend/tests/test_transcriptions.py (18 tests), test_stt_cleanup.py (7), test_stt_convert.py (5 + 1 skipped without ffmpeg)"
        status: pass
  - id: D3
    description: "Voice note keeps raw_transcript verbatim, source and tags; Phase 1 text notes unchanged"
    requirement: CAP-01
    verification:
      - kind: unit
        ref: "backend/tests/test_notes_voice.py#test_voice_note_keeps_raw_transcript_source_and_tags, #test_transcribe_then_save_end_to_end_with_the_fake_provider"
        status: pass
  - id: D4
    description: "Audio discarded by default (no file written); opt-in attach is AES-256-GCM with HKDF key and fresh nonce; delete cascades file + row; orphan sweep"
    requirement: CAP-05
    verification:
      - kind: unit
        ref: "backend/tests/test_audio_store.py (9 tests), test_transcriptions.py#test_default_path_writes_no_audio_file"
        status: pass
  - id: D5
    description: "Tags table reusable by Phase 3: normalization, upsert keeping kind, limits, usage counts, per-user isolation"
    requirement: CAP-06
    verification:
      - kind: unit
        ref: "backend/tests/test_tags.py (8 tests)"
        status: pass
  - id: D6
    description: "Real provider calls with the owner's keys (Groq default, OpenAI optional) and the real ffmpeg conversion of an iOS audio/mp4"
    requirement: STT-01
    verification: []
    human_judgment: true
    rationale: "No provider keys and no ffmpeg/Docker on the execution host; D-07 (ZDR + keys) and the Docker/VPS gate run them for real (plan 02-05 Tasks 2–3)."

duration: 38min
completed: 2026-12-23
status: complete
---

# Phase 2: Voice Capture & Transcription — Plan 02-01 Summary

**Backend tracer proven in pytest: a multipart upload goes through the provider named by `STT_PROVIDER` and comes back as the verbatim transcript next to the light-clean preview; the note keeps `raw_transcript`, tags and — only when opted in — an AES-256-GCM audio file that dies with the note**

## Performance

- **Duration:** 38 min
- **Started:** 2026-12-23T14:50Z
- **Completed:** 2026-12-23T15:10Z
- **Tasks:** 4 (1 approved checkpoint + 3 executed)
- **Files modified:** 36 (25 new)

## Accomplishments

- Dependencies installed from the owner-approved D-11 list; `openai` 3.58.0 rides on `httpx2` (confirmed: `openai._base_client.httpx2`), the optional `faster-whisper` is locked but absent from the default venv.
- Backend: 158 tests green (86 new, 1 skipped without ffmpeg), ruff and mypy strict clean; Alembic `0003_voice_tags_audio` applies and downgrades through the same engine factory.
- Tracer: `POST /api/transcriptions` with the fake provider → verbatim `raw_transcript` + `cleaned_text`; `POST /api/notes` with `source=voice`, two tags (one seeded as `trigger`, one free as `custom`) → `GET /api/tags` with usage counts; no audio file in the default path.
- Fallback: a rejecting provider double gets one FLAC retry (`audio.mp4` → `audio.flac`); without ffmpeg → 502 `transcription_rejected`; timeouts → 504; no provider body in any response.
- Audio at rest: HKDF key from `DB_KEY`, fresh nonce per file, wrong key / swapped AAD / bit flip → `InvalidTag`; `DELETE /api/notes/{id}` removes the file first; the startup sweep removes orphan `.bin`.

## Task Commits

1. **Task 1: Package checkpoint (D-11)** — approved by the owner through the Secreatário before execution (no commit).
2. **Task 2: Tracer** — `48653ed` (feat)
3. **Task 3: Cloud adapters + ffmpeg fallback** — `60f266c` (feat)
4. **Task 4: Local adapter + encrypted audio store** — `5ede990` (feat)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `uv add --optional` installs the extra**
- **Issue:** uv 0.13.15 synced `faster-whisper` and its ~100 MB of wheels into the default venv, breaking the "locked, not installed" truth.
- **Fix:** `uv sync` (exact) after the add removes everything outside the default set; `import faster_whisper` → `ModuleNotFoundError`, `uv.lock` keeps the `local-stt` group.
- **Verification:** `uv run python -c "import faster_whisper"` fails in the default venv.

**2. [Rule 3 - Blocking] OpenAI SDK refuses an empty key at construction**
- **Issue:** `openai.OpenAI(api_key="")` raises `OpenAIError`, so the badge endpoint would 500 in development without a key.
- **Fix:** both cloud adapters build their client lazily on the first `transcribe()`; an empty key raises `ProviderError("… api key not configured")` only when a transcription is attempted.
- **Verification:** `test_stt_providers.py#test_empty_key_is_a_clear_provider_error_not_a_crash`.

**3. [Rule 1 - Bug] Tag order differed between create and read**
- **Issue:** the relationship ordered by `Tag.name` (case-sensitive) so `Trabalho` sorted before `certeza` on read but not on create.
- **Fix:** `order_by=[lower(Tag.name), Tag.id]` on the relationship and in `list_tags`; `create_note` refreshes the collection after linking.
- **Verification:** `test_notes_voice.py#test_voice_note_keeps_raw_transcript_source_and_tags`.

**4. [Rule 1 - Bug] Returning the injected `response` parameter from DELETE**
- **Issue:** the TestClient received a Starlette `Response` with no status.
- **Fix:** return a fresh `Response(status_code=204)`; the security middleware already sets `Cache-Control: no-store` on `/api`.

**5. [Rule 3 - Blocking] Production settings now require `GROQ_API_KEY`**
- **Issue:** Phase 1's production tests built settings without a provider key.
- **Fix:** the `production_settings` fixture and `test_production_config._env` carry a dummy key (never real).

**6. [Sequencing] `convert.py` landed with the tracer commit**
- **Issue:** the service already referenced the fallback helpers, so the Task 2 commit includes the real `convert.py` instead of a stub; Task 3 added the adapters and the convert tests.

---

**Total deviations:** 6 auto-fixed (3 blocking, 2 bugs, 1 sequencing)
**Impact on plan:** No scope creep.

## Issues Encountered

- No `ffmpeg`/`ffprobe` on the host: the real conversion test is skipped here (`1 skipped`); the conversion path is proven with a `subprocess` double and runs for real at the Docker/VPS gate.

## User Setup Required

- Before any real transcription: `GROQ_API_KEY` (or `OPENAI_API_KEY`) in the Compose `.env` only after the ZDR confirmation (D-07, plan 02-05 Task 3).

## Next Phase Readiness

- Plans 02-02/02-03 consume `POST /api/transcriptions` (`{raw_transcript, cleaned_text, provider, model, duration_ms}`), `GET /api/transcriptions/config`, `POST /api/notes` (voice fields), `POST /api/notes/{id}/audio` and `GET /api/tags` exactly as specified in the contract.

---
*Phase: 02-voice-capture-transcription*
*Completed: 2026-12-23*
