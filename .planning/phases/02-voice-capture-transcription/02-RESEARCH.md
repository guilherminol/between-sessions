# Phase 2: Voice Capture & Transcription - Research

**Researched:** 2026-12-23
**Domain:** Mobile PWA audio capture (`MediaRecorder` + `IndexedDB` chunks + Web Audio `AnalyserNode`), pluggable speech-to-text providers in FastAPI (Groq, OpenAI, faster-whisper), multipart uploads, `ffmpeg` container fallback, encrypted audio at rest (AES-256-GCM + HKDF), tags model, Docker packaging with an optional local-Whisper profile
**Confidence:** HIGH on the provider APIs and versions (verified against the npm and PyPI registries, the Groq and OpenAI official docs and Context7 on 2026-12-23) · MEDIUM on iOS `MediaRecorder`/`AudioContext` behaviour (needs the real-iPhone gate D-12) and on the `ffmpeg` image-size delta (Docker is absent on the planning host — measure at execution)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Raw STT text stored verbatim in `raw_transcript`; the review sheet shows an editable preview with light local cleanup (spaces and line breaks only, no LLM), a raw toggle and manual editing before saving; `body` is the clean-version field prepared for Phase 4.
- **D-02:** Audio deleted by default after transcription and note confirmation (never written to server disk in the default path; phone deletes recording + chunks on save); opt-in "Guardar áudio" saves an AES-256-GCM file under `/data/audio/` with a key derived through HKDF from `DB_KEY` plus metadata in SQLCipher; the file is removed with the note; container `read_only: true` with `/data` writable by `uid=999 app`.
- **D-03:** 10 minutes / 20 MB per recording enforced on client and backend; runtime MIME detection (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`); `timeslice` 2–5 s with every chunk persisted immediately in `IndexedDB`.
- **D-04:** Offline queue in `IndexedDB` for offline or interrupted recordings; on reconnect/reopen the app recovers the chunks and queues/processes the transcription without data loss; discreet recovery banner.
- **D-05:** `ffmpeg` in the Docker image only as a conversion fallback when the provider rejects the container, within the VPS budget; conversions use `/tmp` (tmpfs) and delete right after.
- **D-06:** Pluggable `STTProvider` selected by `STT_PROVIDER` with no code changes; `groq` (`whisper-large-v3-turbo`, default) and `openai` complete in the default image; `faster-whisper-local` as a real adapter behind an optional extra and optional Compose profile.
- **D-07:** ZDR policy and current Groq/OpenAI pricing checked in this research and as a human verification item before production.
- **D-08:** `tags` model/table created in Phase 2 (reusable by Phase 3 / AGD-05); suggested emotion/trigger chips plus free typing in the review sheet; always optional.
- **D-09:** Real audio wave through an `AnalyserNode` fed by `stream.clone()` only; graceful calm-pulse fallback; mandatory real-iPhone test at the Phase 2 human gate.
- **D-10:** Discreet provider badge (`Groq API` / `OpenAI` / `Local`) in the bottom sheet; recovery banner when an interrupted recording is found.
- **D-11:** Blocking human checkpoint with the full list of new packages before any install for this phase.
- **D-12 [informational]:** Human verification at the end of the phase on a real iPhone and an Android phone.
- **D-13 [informational]:** Commits as `guilherminol <guilherminolucasc@gmail.com>` (global config), no bot co-authorship, on `gsd/phase-02-voice-capture`; no push; `main` and the Phase 1 branch untouched.
- **D-14:** Provider API keys only in the Compose `.env`; automated tests and the local stack run on a `fake` provider refused in production.
- **D-15:** React + Vite PWA + FastAPI; PT-BR UI in the typed resource module; English code/docs/commits; AGPL-3.0; tokens from `themes/default.css`; Sketch 002 Variant A.
- **D-16:** 1 vCPU / 3.8 GiB, no GPU, shared — no local model in the default path; one process; `/tmp` tmpfs; `read_only` rootfs.
- **D-17:** LGPD Art. 11 sensitive data — encryption at rest, no API caching, no audio/transcript/key in logs.

### the agent's Discretion
- Provider client libraries and versions; default `openai` model id; the `fake` provider; table shapes (`tags`, `note_tags`, `audio_files`, new `notes` columns); endpoint paths and the upload flow shape; a note-deletion endpoint with audio cascade; `IndexedDB` v2 store names; the static PT-BR tag list; light-cleanup details; `ffmpeg` installation route and command; Compose profile name and limits; e2e fixtures.

### Deferred Ideas (OUT OF SCOPE)
- Agenda triage, one-tap tags on saved cards, connections (Phase 3); AI clean-up into `body` (Phase 4); delete-all/export UI, provider transparency in Ajustes, consent (Phase 5); LLM local profile (v2); automated WebKit device testing.

## Phase Requirements

| ID | Requirement (REQUIREMENTS.md) | Phase 2 scope |
|---|---|---|
| CAP-01 | Record audio in the PWA and get a dated note transcribed by the configured `STTProvider`, raw transcript preserved verbatim | Live voice button, recording sheet, `POST /api/transcriptions`, `raw_transcript` stored with the note |
| CAP-03 | A recording survives screen lock or app switching on iOS (chunks persisted every 2–5 s) | `timeslice` 3 s, chunk store in `IndexedDB`, recovery of interrupted recordings, banner |
| CAP-04 | Works on iOS WebKit (`audio/mp4`) and Android Chrome (`audio/webm;codecs=opus`), container detected at runtime | `pickMimeType()` over `MediaRecorder.isTypeSupported`, no manual choice |
| CAP-05 | Raw audio deleted by default after transcription and confirmation; opt-in to keep it | Default path never persists audio; "Guardar áudio" → AES-256-GCM file + `audio_files` row; cascade on delete |
| CAP-06 | Review the cleaned note, toggle the raw transcript and edit tags in the review bottom sheet (Sketch 002 A) | Review sheet with editable clean text, raw toggle (mono), suggested + free tags |
| STT-01 | Pluggable `STTProvider` by environment variable — `groq` default, `openai` and `faster-whisper-local` adapters | `STTProvider` protocol + factory, three real adapters + `fake`, optional extra `local-stt`, Compose profile `local-stt` |
| STT-02 | Backend accepts `audio/webm` and `audio/mp4` uploads and transcribes them, with fallback conversion when a provider rejects the container | Multipart upload, 20 MB / 10 min limits, `ffmpeg` flac fallback on provider rejection |

## Project Constraints (from PROJECT.md and AGENTS rules)

- Default runtime on 1 vCPU / 3.8 GiB shared with other services: the Whisper call is an HTTPS request (zero model load); `ffmpeg` conversion of a ≤ 10 min file takes seconds and tens of MB; the local Whisper profile is opt-in with its own limits.
- Sensitive mental-health data (LGPD Art. 11): raw audio is biometric-adjacent — discarded by default, encrypted when kept, never logged; transcripts encrypted inside SQLCipher; provider ZDR confirmed by the owner (D-07).
- Commits in English as `guilherminol` with the global git config; planning docs tracked in git; `.planning/config.json` has `branching_strategy: phase`, `parallelization: true`.
- Node 24 portable runtime at `$GSD_ROOT/tools/node24/bin` (source `/data/OpenBot/Shared/dev-gsd/env.sh` before `node`/`npm`/`npx`); `uv` 0.13.15 at `/data/.local/bin/uv`; no Docker and no `ffmpeg` on the planning host.

<architectural_responsibility_map>
## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Microphone capture, MIME detection, chunk persistence, wave visual | Browser/Client | — | Must keep working with the screen locked and offline; only the device has the microphone and `IndexedDB` |
| Recording recovery and the transcription queue | Browser/Client | API/Backend | The device decides when chunks are complete; the backend only receives a finished blob |
| Transcription (`STTProvider`, fallback conversion) | API/Backend | External service (Groq / OpenAI) | Keys stay server-side; the provider is a sub-processor chosen by env |
| Light cleanup of the transcript | API/Backend | — | One tested implementation shared by every client; no LLM |
| Note + tags + raw transcript storage | Database/Storage (SQLCipher) | API/Backend | The encrypted file is the single source of truth once saved |
| Opt-in audio encryption at rest | Database/Storage (`/data/audio`) | API/Backend | AES-256-GCM with an HKDF-derived key; the backend never persists the key |
| Provider badge and privacy copy | Browser/Client | API/Backend (`/api/transcriptions/config`) | The client only displays what the server reports |

Security-sensitive capabilities (provider keys, fallback conversion, audio encryption, deletion cascade) stay on the backend tier; the client never decides what is kept.

</architectural_responsibility_map>

<research_summary>
## Summary

Phase 2 adds voice on top of the Phase 1 stack, so the research covered six areas: (1) how to record audio in a mobile PWA so that an iOS lock or app switch never loses data and both iOS and Android containers work, (2) how to draw a real audio wave without routing the recording through the Web Audio graph, (3) how to call the three speech-to-text providers from FastAPI behind one interface, including their limits, pricing and data-retention policies, (4) how to accept multipart uploads and convert a rejected container with `ffmpeg`, (5) how to keep opted-in audio encrypted at rest next to the SQLCipher database, and (6) how to test all of it without a phone, Docker or provider keys.

The standard approach is: `MediaRecorder` with `isTypeSupported` detection and `start(3000)`, each `dataavailable` blob written to a new `IndexedDB` store (`chunks`) keyed by a `recordings` row (schema v2, additive); an `AnalyserNode` fed only by `stream.clone()` with a CSS pulse fallback; `POST /api/transcriptions` (multipart, ≤ 20 MB, ≤ 10 min) → `STTProvider` protocol with the official `groq` 1.7.0 and `openai` 3.58.0 SDKs plus `faster-whisper` 1.2.1 behind the optional extra `local-stt`, and a `fake` provider for tests; an `ffmpeg` flac fallback (piped through stdin/stdout, no temp file) when the provider rejects the container; a light cleanup function; a `tags` + `note_tags` model and `audio_files` with AES-256-GCM (`cryptography` 51.0.1, already in the lock through py_webauthn) using an HKDF-derived key; Playwright with `permissions: ['microphone']` and a fake capture device for e2e; Dockerfile `apt-get install --no-install-recommends ffmpeg` and a Compose profile `local-stt` for the local Whisper image.

**Primary recommendation:** Keep the default path audio-free on the server (upload → transcribe in memory → drop), make the review sheet the only place where a note is born from voice, and keep the three provider adapters thin: the official SDK for Groq and OpenAI, `WhisperModel(..., device="cpu", compute_type="int8")` for faster-whisper, and a protocol that the `fake` provider also satisfies so every automated test runs offline.

Key facts verified on 2026-12-23: Groq `whisper-large-v3-turbo` costs $0.04/hour, accepts `webm` and `mp4` directly with a 25 MB free-tier limit, and offers Zero Data Retention to every customer in Data Controls (inference inputs are otherwise logged for up to 30 days for reliability/abuse monitoring); OpenAI's `/v1/audio/transcriptions` keeps no abuse-monitoring logs and no application state (Whisper $0.006/min, `gpt-4o-mini-transcribe` $0.003/min); the `openai` SDK 3.x line depends on `httpx2` (pydantic's fork), so the image carries two HTTP clients; `faster-whisper` pulls `av`, `onnxruntime` and `ctranslate2` (~ 100 MB of wheels) — hence the optional extra.

</research_summary>

<standard_stack>
## Standard Stack

All versions below were read from PyPI (`info.version`, `requires_dist`, release dates) on 2026-12-23 and checked against the current `backend/uv.lock`. No new npm package is needed: `MediaRecorder`, `AnalyserNode` and `IndexedDB` are browser APIs, `idb` 8.0.4 is already installed, and Playwright 1.66.1 already drives the fake microphone.

### New runtime dependencies (backend, default image)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| groq | 1.7.0 | Official Groq SDK: `client.audio.transcriptions.create(model="whisper-large-v3-turbo", file=…, language="pt")` | Official client (github.com/groq/groq-python); multipart, retries and typed errors (`groq.APIStatusError` with `status_code`) |
| openai | 3.58.0 | Official OpenAI SDK: `client.audio.transcriptions.create(model=…, file=(name, bytes, mime))` | Official client; 3.58.0 (2026-11-23) is the newest release with ≥ 30 days of soak — 3.76.1 was published on the research date |
| python-multipart | 0.0.37 | Multipart parser required by FastAPI `UploadFile`/`Form` | Documented FastAPI requirement (`uv add python-multipart`); Kludex is the maintainer |
| cryptography | 51.0.1 | `AESGCM` (AES-256-GCM) and `HKDF` for the opted-in audio files | Already in `uv.lock` through py_webauthn 3.1.0; declared explicitly so the audio key derivation does not rely on a transitive dependency |
| httpx | 0.29.0 | Runtime dependency of `groq` (`httpx<1,>=0.23.0`) and `httpx.Timeout` | Already in the lock as a dev dependency; moves to runtime (same pin) |
| ffmpeg (Debian bookworm 5.1.x) | apt | Conversion fallback to 16 kHz mono FLAC when a provider rejects the container | Groq's documented preprocessing tool; Debian-maintained; installed with `--no-install-recommends` |

### Optional extra `local-stt` (backend, not in the default image)

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| faster-whisper | 1.2.1 | `WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=…, download_root=…)` + `model.transcribe(audio, language="pt", beam_size=5)` | SYSTRAN/faster-whisper; pulls `ctranslate2` 4.9.4, `av` 19.1.0 (29.6 MB wheel; also decodes webm/mp4), `onnxruntime` <2 (Silero VAD), `tokenizers`, `huggingface-hub`, `tqdm` |
| Model files | `small` int8 (~ 500 MB) default, env `LOCAL_WHISPER_MODEL` | Downloaded from the Hugging Face Hub on first use into `/data/models` (volume) | Needs ~ 1 GB RAM free; the Compose profile raises `mem_limit` to 2 GB and `cpus` to the host's count |

### Transitive packages the two SDKs bring (for the D-11 gate)

| Package | Required by | Version line | Note |
|---------|-------------|--------------|------|
| httpx2 + httpcore2 | openai ≥ 3.0 (`httpx2<3,>=2.12.0`) | 2.18.1 | `pydantic/httpx2` — the OpenAI SDK 3.x no longer uses `httpx`; the image carries both clients |
| jiter | openai (`jiter<1,>=0.16.0`) | — | Fast JSON parsing |
| distro | groq (`distro<2,>=1.7.0`) | — | Platform detection |
| anyio, sniffio, typing-extensions, pydantic | both | already in the lock | No change |

### Existing tools reused (no change)

| Tool | Version | Role in this phase |
|------|---------|--------------------|
| fastapi / uvicorn / pydantic / pydantic-settings | 0.168.4 / 0.58.0 / 2.14.4 / 2.16.4 | `UploadFile` endpoints, settings for the STT variables |
| sqlalchemy / alembic / sqlcipher3 | 2.1.10 / 1.20.1 / 0.7.0 | Migration `0003_voice_tags_audio` (tags, note_tags, audio_files, notes columns) |
| pytest / httpx `TestClient` / ruff / mypy | 9.2.0 / 0.29.0 / 0.17.8 / 2.5.0 | Backend tests (multipart through `TestClient`) |
| idb / zod | 8.0.4 / 4.6.7 | `IndexedDB` v2 stores, response schemas |
| vitest / fake-indexeddb / Testing Library | 5.1.2 / 6.2.9 / 16.3.3 | Unit tests of the recorder engine (mocked `MediaRecorder`, `AudioContext`) |
| @playwright/test / @axe-core/playwright | 1.66.1 / 4.14.1 | e2e with `permissions: ['microphone']` and the fake capture device; a11y on the sheet |
| Docker images `node:24-alpine`, `python:3.12-slim-bookworm` | — | Same multi-stage image; `apt-get install ffmpeg` joins the runtime stage |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Official `groq` / `openai` SDKs | raw `httpx` multipart calls | Hand-rolled retries, error mapping and multipart encoding for two providers; the SDKs are official, typed and already depend on the HTTP clients in the lock |
| `openai` 3.76.1 (latest) | `openai` 3.58.0 | Same major line (3.x since 2026-08-12); 3.76.1 is hours old, 3.58.0 has 30 days of soak |
| `openai` default model `whisper-1` | `gpt-4o-mini-transcribe` ($0.003/min) or `gpt-transcribe` ($0.0045/min) | `whisper-1` is the documented Whisper endpoint with `text`/`verbose_json` output; the gpt-transcribe models answer `json` only — overridable through `OPENAI_STT_MODEL` |
| apt `ffmpeg` in the runtime stage | `imageio-ffmpeg` 0.8.2 wheel (68 MB static binary, py3-none-manylinux) | The wheel is pinned in `uv.lock` and needs no apt, but ships an opaque binary; Debian packages are auditable and security-maintained — default apt, wheel documented as the fallback |
| Piping `ffmpeg` through stdin/stdout | temp files in `/tmp` | Piping writes nothing to disk at all (better than the decision's minimum); `/tmp` + delete stays the rule if a temp file is ever needed |
| Separate `/api/notes/voice` multipart endpoint that transcribes and saves at once | transcribe first, review, then `POST /api/notes` (+ `POST /api/notes/{id}/audio` when opted in) | The review step must happen before saving (Sketch 002 A); a combined endpoint would need server-side temp audio — the opposite of D-02 |
| JSON column for tags | `tags` + `note_tags` tables | Phase 3 needs tag listing, usage counts and one-tap reuse (AGD-05); tables give that without a migration later |
| New env var `AUDIO_KEY` | HKDF from `DB_KEY` | One secret to lose instead of two; HKDF domain separation (`info=b"between-sessions/audio/v1"`) keeps the audio key unrelated to the database key |
| Local `faster-whisper` in the default image | optional extra `local-stt` + Compose profile | ~ 100 MB of wheels plus a ~ 500 MB model in the VPS image for a path the owner cannot run comfortably on 1 vCPU (D-06, D-16) |
| WebKit in Playwright for iOS recording tests | real iPhone gate (D-12) | Playwright's WebKit on Linux does not reproduce iOS `MediaRecorder`/`AudioContext` quirks (the silent-audio trap of Spike § 2) |

**Installation (after the D-11 human gate):**

```bash
# backend/ (uv, Python 3.12) — default image
uv add groq@1.7.0 openai@3.58.0 python-multipart@0.0.37 cryptography@51.0.1 httpx@0.29.0
# backend/ — optional extra (pyproject [project.optional-dependencies] local-stt), locked but not installed by default
uv add --optional local-stt faster-whisper@1.2.1
# Dockerfile runtime stage (Debian bookworm)
apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
# frontend/ — nothing new (npm ls is unchanged)
```

</standard_stack>

<package_legitimacy>
## Package Legitimacy Audit (input for the D-11 human gate)

Checked on 2026-12-23 against PyPI (`project_urls`, release dates, `requires_dist`) and the current `uv.lock`.

- **New PyPI packages (5 default + 1 optional + transitives):**
  - `groq` 1.7.0 — github.com/groq/groq-python (official), released 2026-08-26. Verdict `OK`.
  - `openai` 3.58.0 — github.com/openai/openai-python (official), released 2026-11-23. Verdict `OK`.
  - `python-multipart` 0.0.37 — github.com/Kludex/python-multipart (the FastAPI-documented package), released 2026-12-18. **Too-new flag (5 days)** — recency is the only signal; FastAPI documents this exact package. Verdict `OK` (SUS by recency only).
  - `cryptography` 51.0.1 — github.com/pyca/cryptography (official), already locked through py_webauthn; becomes a direct dependency. Verdict `OK`.
  - `httpx` 0.29.0 — github.com/encode/httpx, already locked (dev group). Verdict `OK`.
  - `faster-whisper` 1.2.1 (optional) — github.com/SYSTRAN/faster-whisper, released 2025-10-31; pulls `ctranslate2` 4.9.4 (OpenNMT/ctranslate2), `av` 19.1.0 (PyAV/PyAV), `onnxruntime` (microsoft/onnxruntime), `tokenizers` (huggingface), `huggingface-hub`, `tqdm`. Verdict `OK`.
  - Transitives of `openai` 3.x: `httpx2` 2.18.1 + `httpcore2` (github.com/pydantic/httpx2 — maintained by the pydantic team), `jiter` (pydantic/jiter). Verdict `OK`; verify the exact locked versions at the gate.
- **System package:** `ffmpeg` from Debian bookworm (5.1.x) through `apt-get --no-install-recommends`; the image grows by an estimated 100–150 MB (core `ffmpeg` + `libavcodec59` + `libavformat59` + `libavfilter8` + `libswscale6` + `libswresample4` + `libavutil57` ≈ 12.4 MB installed, plus codec libraries). Measure the real delta at execution (`docker image inspect` before/after) and record it in the SUMMARY.
- **npm:** no new package; `npm ls` is unchanged.
- **Models:** the optional profile downloads `Systran/faster-whisper-small` (or the configured size) from the Hugging Face Hub at first use into the `/data/models` volume — nothing is baked into the image.
- No package declares install scripts on PyPI; no `[SLOP]`.

</package_legitimacy>

<architecture_patterns>
## Architecture Patterns

### System Architecture Diagram

```
  Phone (iOS / Android)                                   VPS (1 vCPU, 3.8 GiB, no GPU)
┌──────────────────────────────────────────┐            ┌───────────────────────────────────────────────┐
│ PWA — Inbox                               │            │ existing reverse proxy (Caddy, TLS)           │
│  VoiceButton ──▶ VoiceSheet (Sketch 002 A)│            │            │ 127.0.0.1:8080                      │
│   getUserMedia ─┬─▶ MediaRecorder(3 s)    │            │            ▼                                   │
│                 │     │ dataavailable     │            │ ┌───────────────────────────────────────────┐ │
│                 │     ▼                   │            │ │ uvicorn (FastAPI)                         │ │
│                 │   IndexedDB v2          │            │ │  POST /api/transcriptions (multipart)     │ │
│                 │    recordings/chunks ───┼──HTTPS────▶│ │   ├─ limits: 20 MB / 10 min / MIME        │ │
│                 └─▶ stream.clone()        │            │ │   ├─ STTProvider (STT_PROVIDER)           │ │
│                      └▶ AnalyserNode ─▶ wave           │ │   │   groq ──▶ api.groq.com (ZDR on)      │ │
│  recovery queue ──▶ transcribe ─▶ review ─┼─POST notes▶│ │   │   openai ──▶ api.openai.com          │ │
│   (offline / interrupted)                 │            │ │   │   faster-whisper-local (extra)      │ │
│  keep-audio opt-in ──▶ POST /notes/{id}/audio        │ │   └─ rejected container? ffmpeg │ flac │ │
│                                           │            │ │  POST /api/notes (+raw_transcript, tags)    │ │
│  strings: i18n/pt-BR/voice.ts             │            │ │  POST /api/notes/{id}/audio ─▶ AES-256-GCM │ │
│  provider badge ◀─ GET /api/transcriptions/config     │ │  DELETE /api/notes/{id} ─▶ file + row       │ │
└──────────────────────────────────────────┘            │ │         │ SQLCipher (DB_KEY) + HKDF audio key│ │
                                                        │ │         ▼                                  │ │
                                                        │ │  /data/between-sessions.db (FTS5, tags)    │ │
                                                        │ │  /data/audio/<uuid>.bin (opt-in only)      │ │
                                                        │ └───────────────────────────────────────────┘ │
                                                        │        Docker volume (bind ./data)  tmpfs /tmp   │
                                                        └───────────────────────────────────────────────┘
   Entry points: Falar nota (record), Recuperar (recovery), Salvar na pauta (save)
   Decisions:  MIME supported? → webm/opus → webm → mp4 → none (unsupported copy)
               provider rejects container (4xx)? → ffmpeg → flac → retry once → else 502
               keep audio? → no: nothing persisted · yes: encrypt → /data/audio + audio_files row
```

### Recommended Project Structure (additions in bold)

```
between-sessions/
├── backend/
│   ├── pyproject.toml                 # + groq, openai, python-multipart, cryptography, httpx; [project.optional-dependencies] local-stt
│   ├── uv.lock                        # regenerated (locked, including the optional group)
│   ├── alembic/versions/0003_voice_tags_audio.py
│   ├── app/
│   │   ├── config.py                  # + stt_provider, groq_api_key, openai_api_key, openai_stt_model, stt_language,
│   │   │                              #   audio_dir, max_audio_bytes, max_audio_seconds, local_whisper_model, local_whisper_threads
│   │   ├── models.py                  # + Tag, NoteTag, AudioFile; Note.raw_transcript/source
│   │   ├── schemas.py                 # + TranscriptionResponse, TranscriptionConfig, TagRead, NoteCreate.{raw_transcript,source,tags}
│   │   ├── main.py                    # includes stt.router
│   │   ├── stt/
│   │   │   ├── __init__.py            # get_provider(settings)
│   │   │   ├── base.py                # STTProvider Protocol, TranscriptionResult, ProviderRejected/ProviderError/ProviderTimeout
│   │   │   ├── cleanup.py             # light_clean(raw) -> str
│   │   │   ├── convert.py             # to_flac(bytes) via ffmpeg pipe; duration_seconds(bytes) via ffprobe
│   │   │   ├── groq_provider.py
│   │   │   ├── openai_provider.py
│   │   │   ├── faster_whisper_provider.py   # imports faster_whisper lazily (optional extra)
│   │   │   ├── fake_provider.py       # ENV=development only
│   │   │   ├── service.py             # transcribe_upload(settings, data, mime, duration_ms) with the fallback
│   │   │   └── router.py              # GET /api/transcriptions/config, POST /api/transcriptions
│   │   ├── audio/
│   │   │   ├── __init__.py
│   │   │   ├── crypto.py              # derive_audio_key(db_key_hex) via HKDF; encrypt/decrypt helpers
│   │   │   └── store.py               # AudioStore.save(user, note, data, mime, duration_ms), .delete(audio)
│   │   ├── tags/
│   │   │   ├── __init__.py
│   │   │   ├── service.py             # resolve_tags(db, user, names, kinds) -> list[Tag]; list_tags(db, user)
│   │   │   └── router.py              # GET /api/tags
│   │   └── notes/
│   │       ├── service.py             # create_note with raw_transcript/source/tags; delete_note cascade; attach_audio
│   │       └── router.py              # + POST /{id}/audio, DELETE /{id}
│   └── tests/
│       ├── conftest.py                # + fixtures: stt_settings(fake), wav_bytes()
│       ├── test_stt_cleanup.py, test_stt_convert.py, test_stt_providers.py, test_transcriptions.py
│       ├── test_audio_store.py, test_tags.py, test_notes_voice.py, test_config_stt.py
├── frontend/
│   ├── src/lib/api.ts                 # + postForm() (multipart, credentials, typed errors, 401 event)
│   ├── src/features/inbox/
│   │   ├── idb.ts                     # DB_VERSION 2: recordings, chunks; OutboxItem + rawTranscript/source/tags; clearLocalData covers new stores
│   │   ├── queue.ts, useNotes.ts, api.ts   # outbox carries voice fields; noteSchema + raw_transcript/source/tags/has_audio
│   │   ├── VoiceButton.tsx            # enabled: onStartRecording
│   │   ├── NoteComposer.tsx, InboxPage.tsx, NoteCard.tsx, inbox.css   # host the sheet, show tags/voice chip
│   │   └── clearLocalData.ts?         # (logout clears recordings too — inside idb.ts)
│   ├── src/features/voice/
│   │   ├── lib/
│   │   │   ├── mime.ts                # pickMimeType()
│   │   │   ├── recorder.ts            # RecorderController (MediaRecorder + events)
│   │   │   ├── analyser.ts            # attachAnalyser(streamClone, onLevels) -> detach()
│   │   │   ├── recordingStore.ts      # recordings/chunks CRUD (idb v2)
│   │   │   ├── recovery.ts            # interrupted/ready lists, recover/discard
│   │   │   ├── transcribe.ts          # transcribeRecording(id), transcribeBlob(blob)
│   │   │   ├── useRecorder.ts         # the UI-facing hook (contract in 02-02-PLAN.md)
│   │   │   ├── useRecovery.ts         # the UI-facing recovery hook
│   │   │   └── *.test.ts
│   │   ├── ui/
│   │   │   ├── VoiceSheet.tsx         # sheet container: recording | transcribing | review
│   │   │   ├── RecordingPanel.tsx     # dot-live, serif line, wave, timer, Pausar/Retomar, Concluir e transcrever, safe pill
│   │   │   ├── ReviewPanel.tsx        # Prévia + provider badge, editable clean text, Ver texto bruto, TagEditor, keep-audio, Regravar/Salvar
│   │   │   ├── Wave.tsx               # 7 bars from levels (or calm pulse)
│   │   │   ├── TagEditor.tsx          # suggested chips + free input
│   │   │   ├── RecoveryBanner.tsx
│   │   │   ├── ProviderBadge.tsx
│   │   │   ├── voice.css
│   │   │   └── *.test.tsx
│   │   └── api.ts                     # getTranscriptionConfig, saveVoiceNote, attachAudio, listTags
│   ├── src/i18n/pt-BR/voice.ts        # every voice string incl. suggested tags; pt-BR.ts gains `voice`
│   └── e2e/
│       ├── fixtures/pt-br-tone.wav    # generated synthetic tone (fake capture device)
│       ├── make-tone-wav.mjs          # generator (node, no deps)
│       ├── voice.spec.ts, voice-offline.spec.ts, a11y-voice.spec.ts
│       ├── fixtures.ts, local-stack.ts, package.json (test:a11y list)
├── Dockerfile                          # runtime stage: apt-get ffmpeg; build arg INSTALL_LOCAL_STT
├── docker-compose.yml                  # profile local-stt (app-local-stt service)
├── .env.example                        # STT_PROVIDER, GROQ_API_KEY, OPENAI_API_KEY, OPENAI_STT_MODEL, LOCAL_WHISPER_*
└── README.md                           # "Transcription providers" section (ZDR, pricing check, local profile)
```

### Pattern 1: Runtime MIME detection and chunked `MediaRecorder` (CAP-03, CAP-04)
**What:** Pick the first supported container, record with a 3 s `timeslice`, persist every `dataavailable` blob immediately, and treat `onstop` (normal or after an iOS kill) as "recording complete from the chunks".
**When to use:** `features/voice/lib/{mime,recorder,recordingStore}.ts`.
**Example:**
```typescript
// Source: MDN via Context7 — MediaRecorder.isTypeSupported, start(timeslice), dataavailable, onstop (2026-12-23)
const CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] as const;
export function pickMimeType(): { mimeType: string; extension: 'webm' | 'mp4' } | null {
  for (const mimeType of CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mimeType)) return { mimeType, extension: mimeType.includes('mp4') ? 'mp4' : 'webm' };
  }
  return null;
}
const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
recorder.ondataavailable = async (e) => { if (e.data.size > 0) await appendChunk(recordingId, e.data, seq++); };
recorder.onstop = () => void finishRecording(recordingId);   // state 'ready': blob assembled from the chunks later
recorder.start(3000);                                          // 3 s slices (D-03: 2–5 s)
```
Notes: `audioBitsPerSecond: 64_000` keeps a 10-minute recording near 5 MB (well under 20 MB); iOS ignores the bit rate for AAC but the cap holds. The assembled blob is `new Blob(chunks, { type: recorder.mimeType })` — never the recorder's `mimeType` string when the recorder is gone; store it on the `recordings` row.

### Pattern 2: Cloned stream for the `AnalyserNode` (D-09)
**What:** `stream.clone()` gives the analyser its own tracks; the original stream feeds only the `MediaRecorder`. If `AudioContext` cannot be created or resumed, the hook reports `levels = null` and the UI shows the calm pulse.
**When to use:** `features/voice/lib/analyser.ts`.
**Example:**
```typescript
// Source: project design over the Web Audio API (createMediaStreamSource/createAnalyser/getByteTimeDomainData) —
// Spike § 2 item 4 forbids routing the recorded stream through AudioContext; the clone isolates it. Real-iPhone check D-12.
export function attachAnalyser(clone: MediaStream, onLevels: (levels: number[] | null) => void): () => void {
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { onLevels(null); return () => undefined; }
  const source = ctx.createMediaStreamSource(clone);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);                      // never connected to ctx.destination (no playback)
  const buf = new Uint8Array(analyser.fftSize);
  let raf = 0;
  const tick = () => {
    analyser.getByteTimeDomainData(buf);
    onLevels(downsample(buf, 7));                // 7 bars as in the sketch
    raf = requestAnimationFrame(tick);
  };
  void ctx.resume().then(tick, () => onLevels(null));
  return () => { cancelAnimationFrame(raf); void ctx.close(); clone.getTracks().forEach((t) => t.stop()); };
}
```

### Pattern 3: `IndexedDB` v2 — recordings and chunks (additive upgrade)
**What:** Version 2 adds `recordings` (keyPath `id`, autoIncrement) and `chunks` (keyPath `id`, autoIncrement, index `byRecording` on `recordingId`); the upgrade never touches `draft`/`outbox` (Phase 1 Pitfall 7). Blobs are stored as-is by `idb`.
**When to use:** `features/inbox/idb.ts` (schema), `features/voice/lib/recordingStore.ts` (CRUD).
**Example:**
```typescript
// Source: Context7 / idb (openDB upgrade, createObjectStore, createIndex, transactions) — same API as Phase 1 (2026-12-23)
export const DB_VERSION = 2;
upgrade(db, oldVersion) {
  if (oldVersion < 1) { db.createObjectStore('draft'); db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true }); }
  if (oldVersion < 2) {
    db.createObjectStore('recordings', { keyPath: 'id', autoIncrement: true });
    db.createObjectStore('chunks', { keyPath: 'id', autoIncrement: true }).createIndex('byRecording', 'recordingId');
  }
}
// state machine on a recording row: 'recording' → 'ready' → 'transcribing' → 'done' (deleted) | 'failed'
```

### Pattern 4: `STTProvider` protocol with a factory and a lazy local adapter (STT-01)
**What:** One `Protocol`, one factory keyed by `settings.stt_provider`, three thin adapters over documented client calls, and a `fake` adapter for tests. The faster-whisper import happens inside the adapter so the default image never needs the package.
**When to use:** `backend/app/stt/{base,__init__,groq_provider,openai_provider,faster_whisper_provider,fake_provider}.py`.
**Example:**
```python
# Source: Context7 / groq-python audio.create, openai-python audio.transcriptions.create (file tuple), faster-whisper WhisperModel + transcribe (2026-12-23)
from typing import Protocol, runtime_code
@runtime_checkable
class STTProvider(Protocol):
    name: str          # "groq" | "openai" | "faster-whisper-local" | "fake"
    model: str
    def transcribe(self, audio: bytes, *, mime: str, filename: str, language: str) -> TranscriptionResult: ...

# groq
import groq
client = groq.Groq(api_key=settings.groq_api_key, timeout=httpx.Timeout(60.0, connect=10.0))
res = client.audio.transcriptions.create(
    model="whisper-large-v3-turbo", file=(filename, audio, mime), language=language,
    response_format="json", temperature=0.0)
# errors: groq.APIStatusError has .status_code and .body; 400/415/422 → ProviderRejected (fallback), others → ProviderError

# openai (SDK 3.x)
import openai
client = openai.OpenAI(api_key=settings.openai_api_key)
res = client.audio.transcriptions.create(model=settings.openai_stt_model, file=(filename, audio, mime), language=language)
# gpt-4o-*-transcribe models accept response_format="json" only; whisper-1 also "text"

# faster-whisper-local (optional extra; import inside the function)
from faster_whisper import WhisperModel
model = WhisperModel(settings.local_whisper_model, device="cpu", compute_type="int8",
                     cpu_threads=settings.local_whisper_threads, download_root=f"{settings.audio_dir}/../models")
segments, info = model.transcribe(io.BytesIO(audio), language=language, beam_size=5)
text = "".join(s.text for s in segments)   # PyAV decodes webm/mp4 inside faster-whisper (av dependency)

# fake (ENV=development only)
class FakeProvider: name, model = "fake", "fake-pt-BR"; transcribe() returns a canned PT-BR string with messy whitespace
```

### Pattern 5: `ffmpeg` fallback on provider rejection (STT-02, D-05)
**What:** When a provider answers 400/415/422 for the uploaded container, convert once to 16 kHz mono FLAC (Groq's documented preprocessing) through `ffmpeg` reading stdin and writing stdout — no file touches the read-only rootfs; retry once; map any second failure to 502 with a generic body.
**When to use:** `backend/app/stt/{convert,service}.py`.
**Example:**
```python
# Source: Groq docs "Audio Preprocessing" (ffmpeg -ar 16000 -ac 1 -map 0:a -c:a flac) — fetched 2026-12-23
CMD = ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-ar", "16000", "-ac", "1", "-map", "0:a", "-c:a", "flac", "-f", "flac", "pipe:1"]   # no -nostdin: stdin is the input
def to_flac(data: bytes, *, tmp_dir: str = "/tmp") -> bytes:
    env = {**os.environ, "TMPDIR": tmp_dir}          # if ffmpeg ever needs a temp file, it lands on the tmpfs
    proc = subprocess.run(CMD, input=data, capture_output=True, env=env, timeout=120, check=False)
    if proc.returncode != 0 or not proc.stdout:
        raise ConversionError(proc.returncode)
    return proc.stdout
# duration: ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 pipe:0 (when ffprobe exists; else size-only)
```

### Pattern 6: Light cleanup of the transcript (D-01)
**What:** `light_clean(raw)` normalizes line endings, trims line ends, collapses 3+ blank lines to one blank line and runs of spaces to one space; nothing else changes (no LLM, no punctuation edits).
**When to use:** `backend/app/stt/cleanup.py`; the response carries both `raw_transcript` and `cleaned_text`.
**Example:**
```python
import re
def light_clean(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]{2,}", " ", line).strip() for line in text.split("\n")]
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()
```

### Pattern 7: Tags table reusable by Phase 3 (D-08)
**What:** `tags(user_id, name, normalized, kind)` unique per user on `normalized` (lowercase, trimmed, diacritics kept); `note_tags(note_id, tag_id)`. The review sheet sends names; the backend upserts by `(user_id, normalized)` and never changes the kind of an existing tag.
**When to use:** Alembic `0003`, `backend/app/tags/service.py`, `GET /api/tags`.
**Example:**
```sql
CREATE TABLE tags (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), name VARCHAR(40) NOT NULL,
  normalized VARCHAR(40) NOT NULL, kind VARCHAR(16) NOT NULL, created_at DATETIME NOT NULL);
CREATE UNIQUE INDEX uq_tags_user_normalized ON tags(user_id, normalized);
CREATE TABLE note_tags (note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id), PRIMARY KEY (note_id, tag_id));
```
Suggested chips (static, PT-BR, i18n): emotions `ansiedade, culpa, tristeza, raiva, alívio, gratidão, cansaço, esperança`; triggers `trabalho, família, relacionamento, sono, dinheiro, saúde`. Free-typed tags get `kind = 'custom'`.

### Pattern 8: Opt-in audio at rest — AES-256-GCM with an HKDF-derived key (D-02, PRV-03)
**What:** The audio key is `HKDF-SHA256(bytes.fromhex(DB_KEY), salt=b"between-sessions", info=b"between-sessions/audio/v1", length=32)`; each file uses a fresh 12-byte nonce stored in `audio_files.nonce`; the ciphertext (with the 16-byte tag appended) goes to `/data/audio/<public_id>.bin`; the AAD binds the file to its id.
**When to use:** `backend/app/audio/{crypto,store}.py`.
**Example:**
```python
# Source: Context7 / pyca/cryptography — AESGCM.encrypt(nonce, data, aad) returns ciphertext with the 16-byte tag appended; HKDF(algorithm, length, salt, info).derive (2026-12-23)
import os
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
def derive_audio_key(db_key_hex: str) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=b"between-sessions", info=b"between-sessions/audio/v1").derive(bytes.fromhex(db_key_hex))
nonce = os.urandom(12)                       # NEVER reuse a nonce with the same key
aad = b"between-sessions/audio/v1:" + public_id.bytes
ciphertext = AESGCM(key).encrypt(nonce, audio, aad)   # stored at audio/<public_id>.bin; nonce stored in audio_files.nonce
```
Deleting the note deletes the file first, then the row (a leftover file is cleaned by a startup sweep that removes orphan `.bin` files with no row).

### Pattern 9: Multipart upload through the existing API wrapper and FastAPI `UploadFile`
**What:** `lib/api.ts` gains `postForm()` (no `Content-Type` header — the browser sets the multipart boundary); the backend reads `UploadFile` in chunks up to the 20 MB cap and checks the duration with `ffprobe` when available.
**When to use:** `frontend/src/lib/api.ts`, `backend/app/stt/router.py`.
**Example:**
```python
# Source: Context7 / FastAPI request-files — UploadFile requires python-multipart; upload.read(size) streams (2026-12-23)
@router.post("", response_model=TranscriptionResponse)
def transcribe(file: UploadFile = File(...), language: str = Form("pt"), duration_ms: int | None = Form(None),
               user: User = Depends(current_user), settings: Settings = Depends(get_settings)) -> TranscriptionResponse:
    data = read_up_to(file, settings.max_audio_bytes)        # 413 beyond the cap
    mime = file.content_type or "application/octet-stream"   # 415 unless audio/webm|audio/mp4|audio/mpga|audio/x-m4a
    ...
```

### Pattern 10: Testing the recorder without a phone
**What:** Vitest mocks `navigator.mediaDevices.getUserMedia`, `MediaRecorder` and `AudioContext`; Playwright grants `microphone` and feeds Chromium's fake capture device with a generated WAV; the local stack runs `STT_PROVIDER=fake`.
**When to use:** `features/voice/lib/*.test.ts`, `frontend/e2e/{voice,voice-offline,a11y-voice}.spec.ts`, `e2e/local-stack.ts`.
**Example:**
```ts
// Source: Context7 / Playwright — contextOptions permissions ['microphone'], launchOptions.args (2026-12-23);
// the fake-device flags are Chromium's (--use-fake-device-for-media-stream, --use-fake-ui-for-media-stream,
// --use-file-for-fake-audio-capture=<wav>) — confirm Playwright's default args at execution
test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] } });
```

### Anti-Patterns to Avoid
- **Hard-coding `audio/webm`:** iOS recorded `audio/mp4` only until 18.4 and every iOS browser is WebKit (Spike § 2) — always detect at runtime.
- **Keeping the audio in memory only:** an iOS lock kills the `MediaStream`; without chunk persistence the recording is lost — write every chunk before the next `dataavailable`.
- **Routing the recorded stream through `AudioContext`:** the silent-audio trap of Spike § 2 — the analyser only ever sees a clone; the real-iPhone test (D-12) is mandatory before shipping.
- **Persisting audio on the server for the default path:** D-02 — the transcribe endpoint streams bytes to the provider and drops them.
- **Logging transcripts or provider bodies:** the provider error body may echo audio metadata — log the status code and provider name only.
- **Calling `faster-whisper` in the default image:** it is behind the optional extra; importing it at module top-level would crash the default image.
- **Allowing `STT_PROVIDER=fake` in production:** config validation refuses it (`ENV=production` + `fake` → startup error).
- **Reusing the `DB_KEY` directly as the audio key:** HKDF domain separation keeps the two keys unrelated; never skip it.
- **A delete button on note cards in this phase:** deletion UI is Phase 5; only the endpoint with the cascade ships now.

</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Provider HTTP calls, retries and error mapping | raw `httpx` multipart for Groq/OpenAI | `groq` and `openai` SDKs | Official, typed, documented error classes; both already ride the locked HTTP clients |
| Multipart parsing | manual `multipart/form-data` parser | `python-multipart` via FastAPI `UploadFile`/`Form` | Streaming, bounded reads, battle-tested |
| Audio container conversion | a Python re-muxer | `ffmpeg` (Debian) piped to flac | The documented preprocessing route; handles fMP4/webm edge cases |
| Authenticated encryption | AES-CBC + HMAC glue | `AESGCM` from `cryptography` | misuse-resistant AEAD; vetted library already in the lock |
| Key derivation | SHA-256 of the key | `HKDF` (SHA-256) with `info` | domain separation from the database key |
| `IndexedDB` plumbing | raw `IDBDatabase` code | `idb` 8 (installed) | Promises, typing, versioned upgrades |
| Local speech recognition | Web Speech API in the browser | `STTProvider` adapters | Web Speech is unavailable offline in iOS PWAs and sends audio to the browser vendor silently — against the transparency rule |
| Transcript "cleanup" with an LLM | a prompt in Phase 2 | `light_clean()` | D-01: no LLM in this phase; the organizer is Phase 4 |

**Key insight:** every external boundary in this phase (two providers, one converter, one AEAD) has an official or vetted library; custom code belongs only in the thin adapter layer and the recovery state machine.

</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: iOS kills the `MediaStream` on lock — the last chunk is never flushed
**What goes wrong:** The recording made before the lock exists only in the recorder's buffer; `onstop` never fires.
**Why it happens:** Backgrounded iOS PWAs lose the microphone; `MediaRecorder` stops without `stop()`.
**How to avoid:** 3 s `timeslice` so at most 3 s are at risk; on `visibilitychange` to `hidden` mark the recording `interrupted` if the recorder is still `recording`; on reopen, a row in `recording` state with chunks is recoverable (`ready` from the chunks). The real-iPhone gate (D-12) proves it.
**Warning signs:** recordings stuck in `recording` state after reopening the app; `sizeBytes` far below the timer.

### Pitfall 2: `audio/mp4` from Safari is fragmented MP4
**What goes wrong:** A provider or an older parser rejects the file with a 400/415.
**Why it happens:** Safari produces fMP4 (Spike § 2 item 2); Groq and OpenAI list `mp4`/`m4a` as accepted, so this is a safety net rather than the common path.
**How to avoid:** The fallback in Pattern 5 converts to FLAC once; the second failure maps to 502 with the calm generic copy; the e2e exercises the path through a test double (no `ffmpeg` on the planning host).
**Warning signs:** `ProviderRejected` logs with status 400 on iOS uploads only.

### Pitfall 3: The silent-audio trap of `AudioContext`
**What goes wrong:** The wave moves but the recorded file is silent.
**Why it happens:** Routing the recorded `MediaStream` through `AudioContext` on iOS (Spike § 2 item 4).
**How to avoid:** Only `stream.clone()` reaches the analyser; the recorder owns the original tracks; D-12 verifies on a real iPhone; the analyser never connects to `destination`.
**Warning signs:** `AnalyserNode` reports levels while the provider returns an empty transcript.

### Pitfall 4: Storing a `Blob` whose MIME comes from a disposed recorder
**What goes wrong:** `recorder.mimeType` read after `stop()` is empty on some browsers → the upload has no type → 415.
**How to avoid:** Persist `mimeType` on the `recordings` row at start; assemble the blob with that string.
**Warning signs:** 415 from `/api/transcriptions` only on recovered recordings.

### Pitfall 5: Multipart without `python-multipart`
**What goes wrong:** FastAPI answers 500 / asserts when an `UploadFile` route is declared without the parser.
**How to avoid:** `python-multipart` as a runtime dependency (D-11 gate) and an import test.
**Warning signs:** `Form data requires "python-multipart"` at startup.

### Pitfall 6: Reading the whole upload into memory before checking the size
**What goes wrong:** A 200 MB upload is buffered before the 20 MB check.
**How to avoid:** `read_up_to()` loops on `await file.read(chunk)` and raises 413 as soon as the cap is crossed; the reverse proxy may also cap `Content-Length`.
**Warning signs:** RSS spikes during uploads.

### Pitfall 7: Provider error bodies leak into logs or responses
**What goes wrong:** The provider's JSON error (which can echo the request) is returned to the browser or logged.
**How to avoid:** Map to `{ "detail": "transcription_failed" | "transcription_rejected" | "transcription_timeout" }`; log `provider`, `status_code` and `duration_ms` only.
**Warning signs:** provider payload text in the uvicorn log.

### Pitfall 8: `openai` 3.x brings `httpx2` next to `httpx`
**What goes wrong:** Two HTTP clients in the image; a `Timeout` type from the wrong package passed to a client.
**How to avoid:** Each adapter builds its own timeout with the package the SDK expects (`httpx.Timeout` for groq, `httpx2.Timeout` for openai); both pins stay in `uv.lock`.
**Warning signs:** `TypeError` on the `timeout` argument; peer warnings during `uv sync`.

### Pitfall 9: The local adapter imported eagerly
**What goes wrong:** The default image (without the extra) fails at import time.
**How to avoid:** `faster_whisper_provider.py` imports `faster_whisper` inside `__init__`/first use and raises a clear `ProviderError("local-stt extra not installed")` when missing.
**Warning signs:** `ModuleNotFoundError: faster_whisper` at app start.

### Pitfall 10: Nonce reuse in AES-GCM
**What goes wrong:** Reusing a nonce with the same key breaks confidentiality of both files.
**How to avoid:** `os.urandom(12)` per file; the nonce lives in the row, never derived from content.
**Warning signs:** none until it is too late — covered by a unit test asserting two encryptions of the same bytes differ.

### Pitfall 11: Orphan encrypted files
**What goes wrong:** A crash between the file write and the row insert (or a manual DB restore) leaves `.bin` files without rows.
**How to avoid:** Write the row first (status `pending`), then the file, then mark `ready`; a startup sweep deletes `.bin` files without a `ready` row older than 1 hour.
**Warning signs:** `ls /data/audio` shows more files than `SELECT count(*) FROM audio_files`.

### Pitfall 12: `IndexedDB` schema bump deletes user data
**What goes wrong:** A new `openDB` version without an additive `upgrade` wipes `draft`/`outbox`.
**How to avoid:** The v2 upgrade only creates the two new stores; `fake-indexeddb` unit test opens a v1 database with data, upgrades to v2 and asserts the old rows survive.
**Warning signs:** `VersionError`; drafts missing after the update.

### Pitfall 13: Transcribing twice after a flaky reconnect
**What goes wrong:** `online` + `visibilitychange` both trigger the recovery flush; the same recording is uploaded twice.
**How to avoid:** A single in-flight transcription (mutex as in `queue.ts`); the row moves to `transcribing` before the upload and back to `ready` on network failure only.
**Warning signs:** duplicated provider calls in the access log.

### Pitfall 14: `fake` provider leaking to production
**What goes wrong:** A copied `.env` keeps `STT_PROVIDER=fake` and every dictation "transcribes" to the canned text.
**How to avoid:** `validate_runtime()` refuses `fake` when `ENV=production`; `test_config_stt.py` asserts it.
**Warning signs:** the badge shows `fake` (it is labelled `Teste` in the UI and never shown in production).

### Pitfall 15: Playwright microphone without a fake device
**What goes wrong:** `getUserMedia` hangs or returns a silent track in headless Chromium.
**How to avoid:** `permissions: ['microphone']` plus the fake-device launch args and a generated WAV; confirm the exact arg names in Chromium's list at execution (Open Question 2).
**Warning signs:** `NotAllowedError` or a recording whose blob size stays 0.

</common_pitfalls>

<code_examples>
## Code Examples

### Settings for the STT layer (pydantic-settings, fail-fast)
```python
# Source: project design over the existing app/config.py (pydantic-settings BaseSettings)
class Settings(BaseSettings):
    ...
    stt_provider: Literal["groq", "openai", "faster-whisper-local", "fake"] = "groq"
    stt_language: str = "pt"
    groq_api_key: str = ""
    groq_stt_model: str = "whisper-large-v3-turbo"
    openai_api_key: str = ""
    openai_stt_model: str = "whisper-1"
    local_whisper_model: str = "small"
    local_whisper_threads: int = 2
    audio_dir: str = "/data/audio"
    max_audio_bytes: int = 20 * 1024 * 1024
    max_audio_seconds: int = 600
    ffmpeg_bin: str = "ffmpeg"
    ffprobe_bin: str = "ffprobe"

    def validate_runtime(self) -> None:
        ...
        if self.stt_provider == "fake" and self.env == "production":
            raise RuntimeError("STT_PROVIDER=fake is only allowed in development")
        if self.stt_provider == "groq" and not self.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is required when STT_PROVIDER=groq")
        if self.stt_provider == "openai" and not self.openai_api_key:
            raise RuntimeError("OPENAI_API_KEY is required when STT_PROVIDER=openai")
        if self.max_audio_seconds > 600 or self.max_audio_bytes > 20 * 1024 * 1024:
            raise RuntimeError("audio limits cannot exceed 10 minutes / 20 MB")
```

### Transcription service with the one-shot fallback
```python
# Source: project design over RESEARCH Patterns 4 and 5
def transcribe_upload(settings, data: bytes, *, mime: str, filename: str) -> TranscriptionResult:
    provider = get_provider(settings)
    try:
        return provider.transcribe(data, mime=mime, filename=filename, language=settings.stt_language)
    except ProviderRejected as exc:                     # provider refused the container
        if not ffmpeg_available(settings):              # shutil.which
            raise ProviderError("container rejected and ffmpeg unavailable") from exc
        flac = to_flac(data, tmp_dir="/tmp")
        return provider.transcribe(flac, mime="audio/flac", filename="audio.flac", language=settings.stt_language)
```

### Frontend multipart upload through `lib/api.ts`
```typescript
// Source: project design (fetch with FormData; the browser sets the multipart boundary)
export const api = {
  ...,
  postForm: async <T>(path: string, form: FormData, init?: ApiOptions): Promise<T> => {
    const res = await fetch(path, { method: 'POST', body: form, credentials: 'include', signal: init?.signal });
    if (res.status === 401) { window.dispatchEvent(new Event(UNAUTHORIZED_EVENT)); throw new ApiError(401, 'unauthorized'); }
    if (!res.ok) throw new ApiError(res.status, await res.text());
    return (await res.json()) as T;
  },
};
```

### Extended note creation (voice)
```json
POST /api/notes
{ "body": "Percebi que penso tanto antes de agir…", "client_id": "…", "occurred_at": "2026-12-23T22:42:00-03:00",
  "source": "voice", "raw_transcript": "  Percebi que penso tanto   antes de agir\n\n\nque travo…  ",
  "tags": ["certeza", "Trabalho"] }
→ 201 { ..., "source": "voice", "raw_transcript": "...", "tags": [{"id": 7, "name": "certeza", "kind": "custom"},
       {"id": 3, "name": "trabalho", "kind": "trigger"}], "has_audio": false }
```

### Synthetic WAV fixture for the fake microphone (no dependencies)
```js
// Source: project design — RIFF/WAVE header + 16 kHz mono 16-bit sine; content is irrelevant for the fake provider
export function writeToneWav(path, seconds = 3, freq = 440, rate = 16000) {
  const n = seconds * rate; const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000), i * 2);
  const header = Buffer.alloc(44); header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(data.length, 40); writeFileSync(path, Buffer.concat([header, data]));
}
```

### Compose profile for the local Whisper image
```yaml
# Source: project design over the existing docker-compose.yml; Docker Compose profiles are the documented way to add optional services
services:
  app: { ... }                                   # default image, STT_PROVIDER=groq
  app-local-stt:
    build: { context: ., target: runtime, args: { INSTALL_LOCAL_STT: "1" } }
    image: between-sessions:local-stt
    profiles: ["local-stt"]
    environment: { STT_PROVIDER: faster-whisper-local, LOCAL_WHISPER_MODEL: small, LOCAL_WHISPER_THREADS: "4" }
    volumes: [ "./data:/data" ]                 # models cached under /data/models
    mem_limit: 2g
    cpus: 4.0
    ports: [ "127.0.0.1:${APP_PORT:-8080}:8000" ]
```

</code_examples>

<sota_updates>
## State of the Art (2025–2026)

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| iOS Safari records only `audio/mp4` | WebKit records `audio/webm;codecs=opus` from iOS 18.4 | Spring 2025 | The mp4 path stays mandatory for older iPhones (runtime detection, D-03) |
| `openai` SDK 2.x on `httpx` | `openai` 3.x on `httpx2` (pydantic fork) | 2026-08-12 | Two HTTP clients in the image; per-adapter timeout types (Pitfall 8) |
| Groq ZDR only for enterprise plans | ZDR toggle available to every customer in Data Controls | 2026 | The owner can enable it without a sales process (D-07) |
| OpenAI abuse logs for all endpoints | `/v1/audio/transcriptions` has no abuse-monitoring retention and no application state | 2026 | Strongest retention posture of the two providers for audio |
| Local Whisper as the default on small VPSes | API transcription at ~ $0.04/h with 216× real-time speed | 2025–2026 | Default = Groq; local = optional profile (D-06) |
| Web Speech API in PWAs | `MediaRecorder` + server-side `STTProvider` | — | Transparency and offline queue; Web Speech sends audio to the browser vendor silently |

**New tools/patterns to consider:**
- `ffmpeg` piped through stdin/stdout for container conversion (no temp files on a read-only rootfs).
- HKDF domain separation to derive a second key from the single `DB_KEY` secret.
- Playwright fake capture device with a generated WAV for e2e voice flows.

**Deprecated/outdated:**
- `openai` 2.x (superseded by the 3.x line on `httpx2`); hand-rolled multipart provider calls; Web Speech API for this product.

</sota_updates>

<assumptions_log>
## Assumptions Log

- **A1:** Groq and OpenAI accept the `audio/webm;codecs=opus` and `audio/mp4` containers as produced by Chrome and Safari — both document `webm` and `mp4`/`m4a` as supported; confirmed at execution with a real upload when the owner's keys are in `.env` (D-07 step).
- **A2:** `python:3.12-slim-bookworm` + `apt-get install --no-install-recommends ffmpeg` adds roughly 100–150 MB — measured at execution (`docker image inspect` before/after); Docker is absent on the planning host.
- **A3:** `ffprobe` (same Debian package) can read the duration of a webm/mp4 blob from stdin; if not, the duration limit is enforced by size only (20 MB ≈ 40 min at 64 kbps — the client enforces the 10 min wall).
- **A4:** `faster-whisper` 1.2.1 installs from the optional extra on Python 3.12 with wheels for `ctranslate2` 4.9.4, `av` 19.1.0 and `onnxruntime` (manylinux x86_64) — verified by the wheel lists on PyPI; not installed on the planning host.
- **A5:** Playwright's bundled Chromium honours `--use-fake-device-for-media-stream` and `--use-file-for-fake-audio-capture` and produces non-empty `dataavailable` blobs with `permissions: ['microphone']` — confirmed at execution by `e2e/voice.spec.ts`.
- **A6:** `MediaRecorder.pause()`/`resume()` keep the chunk chain contiguous on iOS and Android — verified on real devices (D-12).
- **A7:** Network access is available on the execution host for `uv add`, `uv sync` and the Debian mirrors during the image build.

</assumptions_log>

<open_questions>
## Open Questions (RESOLVED)

1. **Provider client libraries** — Resolved: official `groq` 1.7.0 and `openai` 3.58.0 SDKs (D-11 gate), `faster-whisper` 1.2.1 behind the optional extra `local-stt`.
2. **Default OpenAI model** — Resolved (discretionary, listed for confirmation): `whisper-1` ($0.006/min, `text`/`json` output), overridable with `OPENAI_STT_MODEL` (`gpt-4o-mini-transcribe` $0.003/min, json only).
3. **`ffmpeg` route** — Resolved: Debian package in the runtime stage, piped conversion, no temp file; `imageio-ffmpeg` documented as the alternative.
4. **ZDR and pricing** — Resolved by research (see Security Domain); the owner's console confirmation is the human item D-07.
5. **Upload flow** — Resolved: transcribe → review → `POST /api/notes` → optional `POST /api/notes/{id}/audio`.
6. **Tags storage** — Resolved: `tags` + `note_tags` tables (Phase 3 reuses them).
7. **Audio key** — Resolved: HKDF-SHA256 from `DB_KEY` with `info=b"between-sessions/audio/v1"`; AES-256-GCM, 12-byte random nonce per file, AAD bound to the file id.

## Open Questions (TO VERIFY AT EXECUTION)

1. **Real conversion path** — `ffmpeg`/`ffprobe` are absent on the planning host: the pytest suite mocks `subprocess` and marks the real-conversion test `skipif` without `ffmpeg`; the Docker build and the VPS deploy run it for real (record the result in the SUMMARY).
2. **Playwright fake microphone args** — confirm the exact Chromium flags and that Playwright 1.66 launches with the fake device by default (Pitfall 15, A5).
3. **Image size delta** — measure before/after the `apt-get install ffmpeg` layer (A2).
4. **`httpx2` timeout type** — confirm `httpx2.Timeout` is the expected type for `openai.OpenAI(timeout=…)` in 3.58.0 (Pitfall 8).

</open_questions>

<environment_availability>
## Environment Availability

- **Node 24 portable:** `/data/OpenBot/Shared/dev-gsd/tools/node24/bin` via `source /data/OpenBot/Shared/dev-gsd/env.sh` (verified: `node v24.24.0`); frontend `node_modules/` installed; Playwright Chromium installed (Phase 1 e2e ran green).
- **Python/uv:** `uv` 0.13.15 at `/data/.local/bin/uv`; `backend/.venv` present (uvicorn runs the local e2e stack).
- **Docker:** not available on the host — `docker compose build/config`, the `ffmpeg` layer and the `local-stt` profile are verified on the VPS at the deploy gate (Phase 1 D-10) or wherever Docker exists.
- **ffmpeg/ffprobe:** not available on the host (see Open Question 1).
- **Provider keys:** none on the host; every automated test uses the `fake` provider.
- **Network:** registry.npmjs.org, pypi.org, console.groq.com and platform.openai.com were reachable on 2026-12-23.

</environment_availability>

<validation_architecture>
## Validation Architecture

### Test Framework

| Side | Framework | Config | Quick command | Full command |
|------|-----------|--------|---------------|--------------|
| Backend | pytest 9.2.0 + httpx `TestClient` (+ ruff 0.17.8, mypy 2.5.0) | `backend/pyproject.toml`, `backend/tests/conftest.py` (adds `stt_settings` and `wav_bytes` fixtures) | `cd backend && uv run pytest tests/<file>.py -q` | `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` |
| Frontend unit | Vitest 5.1.2 (jsdom, fake-indexeddb, Testing Library; mocked `MediaRecorder`/`AudioContext`) | `frontend/vitest.config.ts`, `frontend/src/test/setup.ts` | `cd frontend && npm run test:unit -- src/features/voice` | `cd frontend && npm run test:unit && node scripts/check-i18n.mjs && npm run typecheck && npm run lint && npm run format:check` |
| End-to-end | Playwright 1.66.1 (Chromium, fake microphone) + @axe-core/playwright 4.14.1 | `frontend/playwright.config.ts`, `frontend/e2e/local-stack.ts` (`STT_PROVIDER=fake`) | `cd frontend && npm run test:e2e -- e2e/voice.spec.ts` | `cd frontend && npm test` (= unit → build → e2e → a11y → wrong-key) |

Estimated runtime: backend unit < 60 s per run (the provider adapters are mocked; no network); frontend unit < 30 s; full suite ~4 min (build ~30 s, e2e ~2 min with the voice flows).

### Phase Requirements → Test Map

| Req | Automated checks | Type |
|-----|------------------|------|
| CAP-01 | `test_transcriptions.py` (200 with the fake provider, `raw_transcript` verbatim, `cleaned_text` light-cleaned), `test_notes_voice.py` (note created with `source=voice`, `raw_transcript`, tags), unit `useRecorder.test.ts`, e2e `voice.spec.ts` (record → review → save → dated card) | unit + e2e |
| CAP-03 | unit `recorder.test.ts` (every `dataavailable` chunk persisted before the next), `recordingStore.test.ts` (v1 → v2 upgrade keeps drafts; interrupted row recoverable), `idb.test.ts` upgrade case, e2e `voice-offline.spec.ts` (interrupted recording → banner → recover → review) | unit + e2e + human (iPhone, D-12) |
| CAP-04 | unit `mime.test.ts` (candidate order, `isTypeSupported` matrix), `test_transcriptions.py` (415 for non-audio, both mimes accepted), e2e with the Chromium fake device (webm) | unit + e2e + human (iOS Safari, D-12) |
| CAP-05 | `test_transcriptions.py` (default path writes nothing under `audio_dir`), `test_audio_store.py` (AES-GCM roundtrip, HKDF determinism, wrong key fails, nonce uniqueness, delete removes file + row), `test_notes_voice.py` (delete note cascades the audio), unit `ReviewPanel.test.tsx` (toggle default off), e2e `voice.spec.ts` (keep on → attach → `has_audio`) | unit + e2e |
| CAP-06 | `test_stt_cleanup.py`, `test_tags.py` (suggested + free, normalization, max 10, reuse by Phase 3 endpoint), unit `ReviewPanel.test.tsx` (raw toggle, editable text, chips), e2e `voice.spec.ts` + `a11y-voice.spec.ts` | unit + e2e |
| STT-01 | `test_stt_providers.py` (factory by env; groq/openai adapters with mocked SDK clients assert model/file/language; fake provider), `test_config_stt.py` (fake refused in production, keys required), `test_production_config.py` additions (compose profile + env example), e2e badge check | unit + e2e |
| STT-02 | `test_transcriptions.py` (webm and mp4 accepted, 413 over 20 MB, 422 empty), `test_stt_convert.py` (command shape, `TMPDIR=/tmp`, mocked `subprocess`; real conversion `skipif` without ffmpeg), fallback path with a rejecting double → retry with flac | unit |

### Sampling Rate

- After every task commit: the quick command for the side touched.
- After every plan wave: both full suites; after Wave 2 also `npm run build` + e2e voice specs.
- Before `/gsd-verify-work`: `npm test` green on the local stack (`STT_PROVIDER=fake`), then the human end-of-phase check on a real iPhone and Android (D-12) and the ZDR/pricing confirmation (D-07).

### Wave 0 Gaps

None for the test infrastructure (Wave 0 of Phase 1 exists). New fixtures created in plan 02-01: `backend/tests/conftest.py` gains `stt_settings` (fake provider, temp `audio_dir`) and `wav_bytes()`; `frontend/e2e/fixtures/pt-br-tone.wav` + `frontend/e2e/make-tone-wav.mjs` are created in plan 02-05.

</validation_architecture>

<security_domain>
## Security Domain

### Applicable ASVS Categories (L1)

- **V2 Authentication:** unchanged — every new endpoint depends on `current_user` (session cookie).
- **V4 Access Control:** audio files are keyed by owner through the note (`note_id` → `user_id`); `DELETE`/`POST /audio` verify ownership; the `fake` provider is refused in production.
- **V5 Validation:** upload size (≤ 20 MB, streamed), MIME allow-list (`audio/webm`, `audio/mp4`, `audio/x-m4a`, `audio/mpga`), duration (≤ 600 s via `ffprobe` when available), tag names (1–40 chars, ≤ 10 per note, normalized), `raw_transcript` ≤ 20 000 chars, `language` fixed to the configured value.
- **V6 Cryptography:** AES-256-GCM with HKDF-derived key for kept audio; SQLCipher for the database; TLS at the proxy; random nonce per file; AAD bound to the file id.
- **V7 Error/Logging:** provider failures map to generic codes; logs carry provider name, status code and duration only — never audio, transcripts, keys or provider bodies.
- **V9 Communications:** provider calls over HTTPS only (`https://api.groq.com`, `https://api.openai.com`); no custom base URL unless `ENV=development` (for test doubles).
- **V10 Storage:** raw audio never persisted by default; kept audio encrypted; orphan sweep at startup; the phone deletes chunks after save.
- **V13 API:** multipart endpoints behind the Origin check (existing middleware); `Cache-Control: no-store`; `Content-Length`/streamed cap; `DELETE` cascades.
- **V14 Config:** provider keys only in `.env`; `.env.example` documents them; `validate_runtime()` refuses missing keys and the fake provider in production.
- **Privacy / LGPD Art. 11 (sub-processors):** the active provider is shown to the patient (badge); Groq ZDR must be enabled by the owner in Data Controls (console.groq.com/settings/data-controls) — by default Groq may keep inputs/outputs up to 30 days for reliability/abuse monitoring; OpenAI's `/v1/audio/transcriptions` keeps no abuse-monitoring logs and no application state (ZDR-eligible); neither provider trains on API data. Pricing verified on 2026-12-23: Groq `whisper-large-v3-turbo` $0.04/h (WER 12 %), `whisper-large-v3` $0.111/h; OpenAI `whisper-1` $0.006/min, `gpt-transcribe` $0.0045/min, `gpt-4o-mini-transcribe` $0.003/min.

### Known Threat Patterns for this phase

- Upload of oversized or non-audio files → streamed size cap (413), MIME allow-list (415), duration check (422), session gate.
- Provider key leakage → keys only in env; adapters never log request bodies; generic error codes.
- Provider outage/timeout → bounded timeout (60 s), 504 mapping, the calm generic copy with `Tentar de novo`.
- Audio interception at rest → default discard; AES-256-GCM when kept; nonce uniqueness tests.
- Replay of a deleted note's audio → the file is removed before the row; orphan sweep; `DELETE` is idempotent (404 after).
- Silent Web Audio trap (integrity of the recording) → cloned stream only; real-device gate D-12.
- Supply chain → D-11 human gate; pinned versions; `uv.lock`; Debian `ffmpeg`.

</security_domain>

<sources>
## Sources

### Primary (HIGH confidence)
- PyPI JSON API (`info.version`, `requires_dist`, release dates, wheel lists) for `groq`, `openai` (release history 3.0.0 → 3.76.1), `faster-whisper`, `cryptography`, `python-multipart`, `httpx`, `httpx2`, `ctranslate2`, `av`, `imageio-ffmpeg` — fetched 2026-12-23.
- Groq docs — Speech to Text (`https://console.groq.com/docs/speech-to-text`): models, $0.04/h vs $0.111/h, 25 MB free / 100 MB dev tier, accepted formats, `ffmpeg` preprocessing command — fetched 2026-12-23.
- Groq docs — Your Data (`https://console.groq.com/docs/your-data`): retention defaults, 30-day reliability/abuse logs, ZDR toggle for all customers, ZDR-eligible endpoints, GCP US — fetched 2026-12-23.
- OpenAI docs — Pricing (`https://platform.openai.com/docs/pricing`): `whisper-1` $0.006/min, `gpt-transcribe` $0.0045/min, `gpt-4o-mini-transcribe` $0.003/min — fetched 2026-12-23.
- OpenAI docs — Data controls (`https://platform.openai.com/docs/guides/your-data`): no training on API data, 30-day abuse logs by default, `/v1/audio/transcriptions` retention "None / None / ZDR eligible: Yes" — fetched 2026-12-23.
- Context7 `/groq/groq-python` — `audio.transcriptions.create` signature (`file`, `language`, `response_format`, `temperature`, `timeout`), `APIStatusError`.
- Context7 `/openai/openai-python` — `audio.transcriptions.create` with the `(filename, contents, media_type)` tuple, `httpx2.Timeout`, response-format rules.
- Context7 `/systran/faster-whisper` — `WhisperModel(...)` options, `transcribe`, `decode_audio`.
- Context7 `/websites/developer_mozilla_en-us` — `MediaRecorder` (`isTypeSupported`, `start(timeslice)`, `dataavailable`, `onstop`, `mimeType`).
- Context7 `/pyca/cryptography` — `AESGCM.encrypt/decrypt`, `HKDF` usage.
- Context7 `/websites/fastapi_tiangolo` — `UploadFile`, `python-multipart` requirement.
- Context7 `/websites/playwright_dev` — `permissions`, `launchOptions.args`.
- packages.debian.org (bookworm) — installed sizes of `ffmpeg` and the `libav*` core packages.
- Repository: `backend/uv.lock` (cryptography 51.0.1, httpx 0.29.0, anyio present), `backend/app/{config,models,schemas,main}.py`, `frontend/src/features/inbox/*`, `frontend/e2e/local-stack.ts`, `Dockerfile`, `docker-compose.yml`.

### Secondary (MEDIUM confidence)
- Chromium fake-capture flags (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, `--use-file-for-fake-audio-capture`) — from Chromium documentation knowledge; confirm at execution.
- `ffmpeg` image-size delta (100–150 MB) — estimate from package sizes; measure at execution.
- `ffprobe` reading webm/mp4 duration from stdin — expected behaviour; confirm at execution.

### Tertiary (LOW confidence - needs validation)
- iOS `MediaRecorder` behaviour on lock, `pause()`/`resume`, and the `AudioContext` silent-audio trap on the owner's iPhone — real-device gate D-12.

</sources>

<metadata>
## Metadata

**Research scope:**
- Core technology: `MediaRecorder` + `IndexedDB` chunk buffering, Web Audio `AnalyserNode` on a cloned stream, FastAPI multipart uploads, `groq`/`openai` SDKs, `faster-whisper`, `ffmpeg`, AES-256-GCM + HKDF, Alembic migration, Playwright fake microphone
- Ecosystem: pydantic-settings validation, SQLAlchemy models, Vitest mocks, Docker Compose profiles, Debian packages
- Patterns: runtime MIME detection, chunk persistence and recovery, `STTProvider` protocol with a lazy optional adapter, piped container fallback, light cleanup, tags tables, HKDF-derived AEAD key, two-step upload flow
- Pitfalls: iOS stream kill, fMP4 rejection, silent audio, blob MIME after stop, multipart parser, upload memory, provider error leakage, dual HTTP clients, eager local import, nonce reuse, orphan files, IDB upgrade, double transcription, fake in production, fake microphone args

**Confidence breakdown:**
- Standard stack: HIGH — versions, dependencies and release dates verified on PyPI; APIs verified through Context7
- Architecture: HIGH — documented provider calls, FFmpeg command from Groq's docs, cryptography primitives from the official docs
- Pitfalls: MEDIUM — iOS behaviours and the image-size delta need execution-time confirmation
- Code examples: HIGH for Context7/official-doc snippets; MEDIUM for project-designed snippets (marked)

**Research date:** 2026-12-23
**Valid until:** 2027-01-22 (30 days — provider pricing and SDK lines move fast; `openai` 3.x ships daily)

</metadata>

---

*Phase: 02-voice-capture-transcription*
*Research completed: 2026-12-23*
*Ready for planning: yes*
