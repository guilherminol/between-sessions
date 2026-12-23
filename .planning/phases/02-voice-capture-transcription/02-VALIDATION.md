---
phase: "02"
slug: "voice-capture-transcription"
status: draft
nyquist_compliant: false
wave_0_complete: true
created: "2026-12-23"
---

# Phase 02 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `02-RESEARCH.md` (Validation Architecture) and plans `02-01`…`02-05`. Backend commands run from `backend/` with `uv run …`; frontend commands run from `frontend/` after `source /data/OpenBot/Shared/dev-gsd/env.sh >/dev/null 2>&1` (Node 24 isolated). The test infrastructure (Wave 0 of Phase 1) already exists; the local e2e stack runs with `STT_PROVIDER=fake`.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Backend: pytest 9.2.0 + httpx `TestClient` (+ ruff 0.17.8, mypy 2.5.0) · Frontend: Vitest 5.1.2 (jsdom 31.3.0, fake-indexeddb 6.2.9, Testing Library 16.3.3) with mocked `MediaRecorder`/`AudioContext`/`getUserMedia` · E2E: Playwright 1.66.1 (Chromium, fake microphone, `STT_PROVIDER=fake`) + @axe-core/playwright 4.14.1 · guard script `frontend/scripts/check-i18n.mjs` |
| **Config file** | existing: `backend/pyproject.toml`, `backend/tests/conftest.py` (gains `stt_settings` + `wav_bytes` fixtures in plan 02-01), `frontend/vitest.config.ts`, `frontend/src/test/setup.ts` (gains the recorder mocks in plan 02-02), `frontend/playwright.config.ts` |
| **Quick run command** | Backend: `cd backend && uv run pytest tests/<file>.py -q` · Frontend: `cd frontend && npm run test:unit -- <file>` · E2E: `cd frontend && npm run test:e2e -- e2e/<spec>.ts` |
| **Full suite command** | Backend: `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` · Frontend: `cd frontend && npm test` (= `test:unit` → `build` → `test:e2e` → `test:a11y` → `test:wrongkey`) |
| **Estimated runtime** | Backend unit ~40 s (provider SDK calls mocked; no network); frontend unit < 40 s; full suite ~5 min (build ~30 s, e2e ~2.5 min with the voice flows) |

**Host limitation:** no `ffmpeg`/`ffprobe` and no Docker on the execution host. The real conversion test is `skipif` without `ffmpeg` and the conversion path is exercised through a `subprocess` double; the real `ffmpeg` run happens at the Docker/VPS gate (Phase 1 D-10) and is recorded in the plan 02-04 SUMMARY.

---

## Sampling Rate

- **After every task commit:** the quick command of the side touched (`uv run pytest tests/<file>.py -q` or `npm run test:unit -- <file>`), < 45 s
- **After every plan wave:** both full suites; after Wave 2 also `npm run build` + the voice e2e specs
- **Before `/gsd-verify-work`:** `npm test` green on the local stack, then the human end-of-phase checks — real iPhone + Android (D-12) and the ZDR/pricing confirmation (D-07)
- **Max feedback latency:** 45 seconds per task; 5 minutes per wave

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | — (package gate, D-11) | T-02-SC | install only the approved pinned list (groq, openai, python-multipart, cryptography, httpx; optional faster-whisper) | checkpoint humano `blocking-human` | — | — | ⬜ pending |
| 02-01-02 | 01 | 1 | STT-01, STT-02, CAP-01 | T-02-01, T-02-02, T-02-05, T-02-08, T-02-10 | provider by env; keys required; fake refused in production; streamed 20 MB cap; MIME allow-list; ffmpeg argv fixed, data via stdin | unit | `cd backend && uv run pytest tests/test_stt_providers.py tests/test_stt_cleanup.py tests/test_stt_convert.py tests/test_transcriptions.py tests/test_config_stt.py -q` | ❌ (criado na tarefa) | ⬜ pending |
| 02-01-03 | 01 | 1 | CAP-05, CAP-06, CAP-01 | T-02-03, T-02-04, T-02-11 | default path writes no audio; AES-256-GCM + HKDF + unique nonce; delete cascades file + row; tags normalized and capped | unit | `cd backend && uv run pytest tests/test_audio_store.py tests/test_tags.py tests/test_notes_voice.py tests/test_db_encryption.py -q` | ❌ (criado na tarefa) | ⬜ pending |
| 02-02-01 | 02 | 2 | CAP-03 | T-02-07 | v1 → v2 upgrade keeps drafts/outbox; chunks persisted before the next `dataavailable`; logout clears recordings | unit | `cd frontend && npm run test:unit -- src/features/inbox/idb src/features/voice/lib/recordingStore` | ❌ (criado na tarefa) | ⬜ pending |
| 02-02-02 | 02 | 2 | CAP-03, CAP-04 | T-02-06 | MIME candidate order; analyser fed by the clone only; timer cap at 10:00; pause keeps the chain | unit | `cd frontend && npm run test:unit -- src/features/voice/lib/mime src/features/voice/lib/recorder src/features/voice/lib/analyser src/features/voice/lib/useRecorder` | ❌ (criado na tarefa) | ⬜ pending |
| 02-02-03 | 02 | 2 | CAP-03, STT-02 | T-02-09 | single in-flight transcription; interrupted → recoverable; `postForm` sends credentials and maps 401 | unit | `cd frontend && npm run test:unit -- src/features/voice/lib/transcribe src/features/voice/lib/recovery src/features/voice/lib/useRecovery src/lib/api` | ❌ (criado na tarefa) | ⬜ pending |
| 02-03-01 | 03 | 2 | CAP-06, CAP-03, STT-01 | T-02-07 | sheet per Sketch 002 A; timer not a live region; wave degrades to calm pulse; badge from server config | unit + a11y | `cd frontend && npm run test:unit -- src/features/voice/ui/VoiceSheet src/features/voice/ui/RecordingPanel src/features/voice/ui/Wave src/features/voice/ui/ProviderBadge && node scripts/check-i18n.mjs` | ❌ (criado na tarefa) | ⬜ pending |
| 02-03-02 | 03 | 2 | CAP-05, CAP-06 | T-02-03 (UI side) | keep-audio default off with the discard hint; raw read-only; tags optional, capped, removable | unit | `cd frontend && npm run test:unit -- src/features/voice/ui/ReviewPanel src/features/voice/ui/TagEditor src/features/voice/api` | ❌ (criado na tarefa) | ⬜ pending |
| 02-03-03 | 03 | 2 | CAP-03, CAP-01 | T-02-07, T-02-09 | recovery banner with recover/discard; voice note through the outbox with `client_id`; chunks deleted after save; card shows `voz` + tags | unit | `cd frontend && npm run test:unit -- src/features/voice/ui/RecoveryBanner src/features/inbox src/i18n && node scripts/check-i18n.mjs && npm run typecheck && npm run lint && npm run format:check` | ✅ (inbox tests exist; new files in-task) | ⬜ pending |
| 02-04-01 | 04 | 2 | STT-01, STT-02 | T-02-SC, T-02-03 | image has ffmpeg; non-root kept; local-stt profile opt-in with its own limits; default image unchanged in size apart from ffmpeg | CLI + unit | `docker compose config -q && docker compose --profile local-stt config -q && docker compose build && docker compose run --rm --no-deps app sh -c 'command -v ffmpeg && command -v ffprobe' && cd backend && uv run pytest tests/test_production_config.py -q` | ✅ (`test_production_config.py`) | ⬜ pending (no Docker on host — run where Docker exists) |
| 02-04-02 | 04 | 2 | STT-01, PRV-03 (docs) | T-02-02 | `.env.example` documents every STT variable without secrets; README names the providers, the ZDR step and the local profile | CLI + unit | `cd backend && uv run pytest tests/test_production_config.py tests/test_config_stt.py -q && grep -c "STT_PROVIDER" .env.example README.md` | ✅ | ⬜ pending |
| 02-05-01 | 05 | 3 | CAP-01, CAP-03, CAP-04, CAP-05, CAP-06, STT-02 | T-02-06, T-02-09 | fake microphone → record → review → save; interrupted recording recovered; keep-audio attaches; a11y on the sheet; `ffmpeg` fallback through a rejecting provider double | e2e + a11y | `cd frontend && npm run test:e2e -- e2e/voice.spec.ts e2e/voice-offline.spec.ts e2e/a11y-voice.spec.ts` · `cd backend && uv run pytest -q` | ❌ (criado na tarefa) | ⬜ pending |
| 02-05-02 | 05 | 3 | all (D-07, D-12) | T-02-06 | both full suites green; ZDR enabled + pricing recorded; real iPhone + Android recording, lock, recovery, wave, discard/keep | full suite + checkpoint humano `human-verify` (fim de fase) | `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` · `cd frontend && npm test` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Already satisfied by Phase 1 (test framework, configs, local e2e stack, i18n guard). Additive fixtures created by the task that needs them (no MISSING sentinel):

- [ ] `backend/tests/conftest.py` — `stt_settings` (fake provider, temp `audio_dir`, `ffmpeg_bin`/`ffprobe_bin` pointing to absent binaries unless found) and `wav_bytes()` — plan 02-01
- [ ] `frontend/src/test/setup.ts` — `MediaRecorder`, `AudioContext`, `navigator.mediaDevices.getUserMedia` mocks (toggleable per test) — plan 02-02
- [ ] `frontend/e2e/make-tone-wav.mjs` → `frontend/e2e/fixtures/pt-br-tone.wav` (committed) — plan 02-05
- [ ] `frontend/e2e/local-stack.ts` — `STT_PROVIDER=fake`, `AUDIO_DIR` under the stack data dir — plan 02-05

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Recording survives screen lock and app switch on a real iPhone | CAP-03, D-12 | Headless Chromium cannot lock the screen or kill the `MediaStream` | Install the PWA → `Falar nota` → speak for 20 s → lock the phone for 30 s → unlock → reopen: the banner offers the recording with its duration → `Recuperar e transcrever` → review shows the transcript |
| The wave moves and the audio is not silent on iOS WebKit | CAP-04, D-09, D-12 | The Web Audio silent-audio trap only reproduces on real WebKit | Record 20 s on the iPhone while watching the bars; transcribe; confirm the transcript has the spoken words (not empty) |
| Android Chrome records `audio/webm;codecs=opus` and transcribes | CAP-04, D-12 | Real device codec support | Same flow on an Android phone; the badge shows the provider; the note saves |
| Pause/Resume keeps one contiguous recording | CAP-03, D-12 | Timer and chunk continuity on real devices | `Pausar` for 10 s, `Retomar`, finish; the transcript has no missing sentence |
| Real provider calls with the owner's keys (Groq default, OpenAI optional) | STT-01, D-07 | No provider keys on the execution host; the automated suites use the fake provider | Put `GROQ_API_KEY` in the local `.env`, record 20 s in PT-BR, confirm the transcript quality and the latency; repeat with `STT_PROVIDER=openai` |
| ZDR enabled and pricing recorded | STT-01, D-07, LGPD Art. 11 | Account settings belong to the owner | In `console.groq.com/settings/data-controls` enable Zero Data Retention (disables batch/fine-tuning); record the date; reconfirm `whisper-large-v3-turbo` $0.04/h and OpenAI `whisper-1` $0.006/min on the official pricing pages; note the values in the SUMMARY |
| `ffmpeg` fallback converts a real iOS `audio/mp4` | STT-02, D-05 | No `ffmpeg`/Docker on the execution host | On the VPS (or any Docker host): upload an iPhone recording with a provider double that rejects `mp4`; confirm the flac retry; check the uvicorn log shows the rejection and the retry |
| Image size delta of the `ffmpeg` layer | D-05, D-16 | No Docker on the host | `docker image inspect` before/after the layer; record the delta in the plan 02-04 SUMMARY (expected +100–150 MB) |
| Visual fidelity to Sketch 002 Variant A | CAP-06 | jsdom/axe cannot judge aesthetics | Compare the recording and review sheets at 390×844 with `.planning/sketches/002-gravacao-e-transcricao/index.html` (Variant A) |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (none new)
- [ ] No watch-mode flags
- [ ] Feedback latency < 45 s per task
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
