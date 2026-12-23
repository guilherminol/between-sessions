---
phase: 02-voice-capture-transcription
plan: 04
subsystem: infra
tags: [docker, docker-compose, ffmpeg, local-stt, faster-whisper, env-example, readme, zdr]

requires:
  - phase: 02-voice-capture-transcription/02-01
    provides: "pyproject optional extra local-stt (faster-whisper 1.2.1, locked), STT settings (STT_PROVIDER, keys, LOCAL_WHISPER_*), AUDIO_DIR, ffmpeg/ffprobe conversion helpers"
provides:
  - "Dockerfile: Debian ffmpeg in the runtime stage (--no-install-recommends, before USER app), AUDIO_DIR=/data/audio, ARG INSTALL_LOCAL_STT=0 gating `uv sync --extra local-stt` in the builder"
  - "docker-compose.yml: service app-local-stt under profiles [local-stt] (same 127.0.0.1 port, ./data volume, read_only + tmpfs, STT_PROVIDER=faster-whisper-local, mem_limit 2g, cpus 4)"
  - ".env.example: STT_PROVIDER, STT_LANGUAGE, GROQ_API_KEY, OPENAI_API_KEY, OPENAI_STT_MODEL, LOCAL_WHISPER_MODEL, LOCAL_WHISPER_THREADS with the ZDR step, the retention posture and the prices"
  - "README: ### Transcription providers (table, before-production checklist, 100% offline profile) and the audio rule in the privacy section"
  - "Packaging tests that read the repository files (Dockerfile, compose, .env.example, README) so they run without Docker; .env.example variables must match Settings fields"
affects: [02-voice-capture-transcription/02-05, 05-privacy-controls]

actuals:
  tokens: 6000
  tasks: 2
  commits: 2

tech-stack:
  added: ["ffmpeg (Debian bookworm, apt --no-install-recommends) in the runtime image"]
  patterns: ["Optional heavy dependencies ride behind a build arg and a Compose profile; the default image stays light (D-06)", "Conversion runs through pipes with TMPDIR=/tmp so the read-only rootfs is never written", "Packaging facts are asserted from the repository text so the checks pass on hosts without Docker"]

key-files:
  created: []
  modified:
    - Dockerfile
    - docker-compose.yml
    - .env.example
    - README.md
    - backend/tests/test_production_config.py
    - backend/tests/test_config_stt.py

key-decisions:
  - "ffmpeg comes from Debian (auditable, security-maintained) rather than a static binary wheel; the image-size ceiling moves from 300 MB to 450 MB and the real delta is measured at the deploy gate (no Docker on this host)"
  - "The local-stt service repeats the default topology (port, volume, read-only, tmpfs, logging) with raised limits and never runs together with `app` (shared port and volume)"
  - "Only the user-facing STT variables are documented; internal knobs (MAX_AUDIO_BYTES, FFMPEG_BIN) stay code-only, and APP_PORT is recognised as Compose-only"

patterns-established:
  - "test_production_config.py is the single place that keeps Dockerfile/compose/.env.example/README in sync with the code"

requirements-completed: [STT-01, STT-02]

coverage:
  - id: D1
    description: "Default image carries only ffmpeg; the local Whisper image is an opt-in build flag + Compose profile"
    requirement: STT-01
    verification:
      - kind: unit
        ref: "backend/tests/test_production_config.py#test_dockerfile_installs_ffmpeg_and_gates_the_local_extra, #test_compose_has_opt_in_local_stt_profile"
        status: pass
  - id: D2
    description: "ffmpeg in the image as the conversion fallback for rejected containers"
    requirement: STT-02
    verification:
      - kind: unit
        ref: "backend/tests/test_production_config.py (apt layer before USER app)"
        status: pass
    human_judgment: true
    rationale: "docker compose build, the image-size delta, ffmpeg/ffprobe presence in the image and the real fMP4 conversion need Docker (absent on the host): deploy-gate checklist in the SUMMARY."
  - id: D3
    description: "Documentation names the providers, the ZDR step, the retention posture, the prices and the local profile"
    requirement: STT-01
    verification:
      - kind: unit
        ref: "backend/tests/test_production_config.py#test_env_example_documents_stt_without_secrets, #test_readme_documents_providers; test_config_stt.py#test_env_example_variables_match_the_settings_fields"
        status: pass

duration: 12min
completed: 2026-12-23
status: complete
---

# Phase 2: Voice Capture & Transcription — Plan 02-04 Summary

**Packaging for self-hosters: the default image gains only Debian `ffmpeg`; local Whisper is a build flag and a Compose profile away with its own limits; `.env.example` and the README explain the providers, the keys, the ZDR step and the prices — asserted from the repository files so the checks run without Docker**

## Performance

- **Duration:** 12 min
- **Started:** 2026-12-23T15:48Z
- **Completed:** 2026-12-23T16:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Dockerfile: `ffmpeg` layer before the non-root switch, `AUDIO_DIR`, `INSTALL_LOCAL_STT` build arg around `uv sync --extra local-stt`.
- Compose: `app-local-stt` under `profiles: ["local-stt"]` with `STT_PROVIDER=faster-whisper-local`, `mem_limit: 2g`, `cpus: 4.0`, same port/volume/read-only/tmpfs.
- `.env.example` documents every STT variable with empty keys; README gets the providers table, the before-production checklist and the offline profile.
- Tests: 27 in `test_production_config.py` + `test_config_stt.py` (7 new); full backend suite 163 passed, 1 skipped.

## Task Commits

1. **Task 1: Dockerfile + Compose profile + packaging assertions** — `06d6299` (build)
2. **Task 2: .env.example + README + sync test** — `1cd4ed0` (docs)

## Deviations from Plan

None. (The Docker build/inspect/size commands could not run — no Docker on the host — and stay as the deploy-gate checklist below; the repository-text assertions are the automated proof.)

## Issues Encountered

- Docker is absent on the execution host, so the ffmpeg image-size delta, `command -v ffmpeg/ffprobe` inside the image, the `local-stt` build and the real fMP4 conversion are **not verified here**. Deploy-gate checklist (Phase 1 D-10 gate): `docker compose config -q && docker compose --profile local-stt config -q`, `docker compose build`, `docker compose run --rm --no-deps app sh -c 'command -v ffmpeg && command -v ffprobe'`, `docker compose --profile local-stt build app-local-stt && docker compose --profile local-stt run --rm --no-deps app-local-stt python -c 'import faster_whisper'`, `docker image inspect between-sessions:local --format '{{.Config.User}} {{.Size}}'` (user `app`, size < 450 MB, record the delta against the Phase 1 size).

## User Setup Required

- Before production: enable Zero Data Retention in the Groq console, put `GROQ_API_KEY` in the VPS `.env` (D-07, plan 02-05 Task 3).

## Next Phase Readiness

- Plan 02-05 runs the integration on the local stack (`STT_PROVIDER=fake`); the Docker and VPS steps wait for the deploy gate.

---
*Phase: 02-voice-capture-transcription*
*Completed: 2026-12-23*
