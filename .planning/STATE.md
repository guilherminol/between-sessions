---
gsd_state_version: "1.0"
milestone: v1.0
milestone_name: Personal MVP
current_phase: 1
current_phase_name: Foundation & Text Capture
status: executing
stopped_at: "Phase 1 execution paused at two human gates: D-10 (plan 01-04 Task 3 — VPS deploy approval: hostname/RP_ID, directory, executor) and D-12 (plan 01-05 Task 2 — owner check on a real phone). Phase 2 (Voice Capture & Transcription) planned on gsd/phase-02-voice-capture: 5 plans in 3 waves, awaiting owner approval before /gsd-execute-phase 2 (first stop: the new-package checkpoint D-11). No push."
last_updated: "2026-12-23T14:42:15.310Z"
last_activity: 2026-12-23
last_activity_desc: Phase 1 waves 1-3 executed locally (Docker absent on host); Phase 2 planned (5 plans, 3 waves); awaiting owner gates 1-D-10, 1-D-12 and Phase 2 approval
state_head: 8fb31a203eec4729d4a339ee27dbaab851c034f6
progress:
  total_phases: 5
  completed_phases: 0
  total_plans: 10
  completed_plans: 3
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-23)

**Core value:** The patient can discharge a thought in seconds — by voice or text — and trust it becomes a dated, organized note that feeds the next session, with everything private by default and the raw transcript always preserved.
**Current focus:** Phase 1 — Foundation & Text Capture

## Current Position

Phase: 1 (Foundation & Text Capture) — EXECUTING
Plan: 3 of 5 complete (01-01 ✓, 01-02 ✓, 01-03 ✓; remaining: 01-04 in Wave 2 (pause at D-10); 01-05 in Wave 3 (pause at D-12))
Status: Executing Wave 2
Last activity: 2026-12-23 — Phase 1 waves 1-3 executed locally (Docker absent on host); awaiting owner gates D-10 and D-12

Progress: [######░░░░] 60%
Also planned: Phase 2 (Voice Capture & Transcription) — 5 plans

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

Full log in `.planning/PROJECT.md` Key Decisions (16 locked, 4 pending). Recent highlights:

- [Init]: Name `between-sessions` ("Between Sessions" / "Entre Sessões"), AGPL-3.0, React + Vite PWA + FastAPI, pluggable `STTProvider` (Groq `whisper-large-v3-turbo` default), English docs + PT-BR UI, approved design direction from sketches 001–005.
- [Phase 1 planning]: SQLCipher-encrypted SQLite with FTS5 via `sqlcipher3` 0.7.0 + SQLAlchemy `pysqlcipher` dialect + Alembic; passkey (py_webauthn 3.1 + @simplewebauthn/browser 14.2) + Argon2id password with server-side secure sessions; key only in Compose `.env`; offline draft/outbox with idempotent sync; Sketch 001 Variant D shell; TypeScript pinned to 6.0.3 (typescript-eslint peer `<6.1.0`).
- [Phase 2 planning (2026-12-23, branch `gsd/phase-02-voice-capture`)]: raw transcript stored verbatim with a light whitespace-only cleanup as the editable clean version (no LLM); audio discarded by default, opt-in "Guardar áudio" as AES-256-GCM files under `/data/audio/` with an HKDF-derived key from `DB_KEY`; 10 min / 20 MB limits; runtime MIME detection + 3 s `IndexedDB` chunks + recovery queue; `ffmpeg` (Debian) as a piped FLAC fallback in the default image; `STTProvider` adapters `groq` 1.7.0 (`whisper-large-v3-turbo`, default) and `openai` 3.58.0 (`whisper-1`) in the default image, `faster-whisper` 1.2.1 behind the optional extra `local-stt` and Compose profile; `fake` provider for tests refused in production; `tags` + `note_tags` tables reusable by Phase 3; AnalyserNode on `stream.clone()` only. Research verified: Groq ZDR is a self-serve Data Controls toggle (audio transcriptions ZDR-eligible; otherwise 30-day reliability/abuse logs), OpenAI `/v1/audio/transcriptions` retains no abuse logs/application state; prices $0.04/h (Groq turbo), $0.006/min (OpenAI whisper-1).
- [Still pending]: LLM provider abstraction (Phase 4), search approach (FTS5 now available; embeddings TBD in Phase 3/4), AI-assisted share summary and consent wording (Phase 5).

### Pending Todos

None yet.

### Blockers/Concerns

- [Spike open items]: Confirm the STT provider's Zero Data Retention policy for the actual plan and reconfirm API pricing before production (`.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 5).
- [Repository]: Remote `guilherminol/between-sessions` does not exist on GitHub yet; nothing pushed. No `git push` without owner approval.
- [Phase 1 gates]: blocking-human checkpoint on the pinned package list before any install (plan 01-01, D-11 — passed); VPS deploy approval (plan 01-04, D-10 — open); owner verification on a real phone (plan 01-05, D-12 — open).
- [Phase 2 gates]: owner approval of the plan set before `/gsd-execute-phase 2`; blocking checkpoint on the new package list (plan 02-01 Task 1: `groq` 1.7.0, `openai` 3.58.0, `python-multipart` 0.0.37, `cryptography` 51.0.1, `httpx` 0.29.0, optional `faster-whisper` 1.2.1, Debian `ffmpeg`); ZDR + pricing confirmation before any real key reaches the VPS (plan 02-05 Task 3, D-07); real iPhone + Android recording/lock/recovery check (plan 02-05 Task 2, D-12). To verify at run time: Playwright fake-microphone flags, `httpx2.Timeout` for the OpenAI SDK, the `ffmpeg` image-size delta (no Docker/ffmpeg on the planning host), the real iOS `audio/mp4` conversion.

## Deferred Items

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| v2 | Therapist space (THRP-01..03), voice-first post-session (CAP-V2-01), extra languages and `local-privacy` profile (PLT-V2-01/02) | Tracked in REQUIREMENTS.md v2 | 2026-12-23 | v2.0 |

## Session Continuity

Last session: 2026-12-23 14:42 UTC
Stopped at: Phase 1 execution paused at two human gates (plan 01-04 D-10 VPS deploy; plan 01-05 D-12 real phone). Phase 2 planned on `gsd/phase-02-voice-capture` (from the Phase 1 branch): CONTEXT, RESEARCH, VALIDATION, UI-SPEC, PATTERNS and plans 02-01…02-05 in 3 waves, all gates green; awaiting owner approval before execution. No push.
Resume file: .planning/phases/01-foundation-text-capture/01-04-PLAN.md (Task 3, the D-10 VPS deploy checkpoint) — or, for Phase 2, .planning/phases/02-voice-capture-transcription/02-01-PLAN.md (Task 1, the new-package checkpoint) after owner approval
