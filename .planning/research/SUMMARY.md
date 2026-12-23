# Project Research Summary

**Project:** Between Sessions (`between-sessions`) — privacy-first PWA for therapy patients
**Domain:** Personal mental-health companion PWA (voice capture + organizer AI), self-hosted
**Researched:** 2026-12-22 (technical spike during `/gsd-explore`), synthesized 2026-12-23
**Confidence:** MEDIUM

## Executive Summary

This is a single-user, mobile-first PWA that turns spoken or typed thoughts into dated, organized notes for therapy patients, with a living agenda for the next session and selective, temporary sharing with the therapist. Experts build this class of product as a thin mobile client (installable PWA with local persistence) talking to a small backend API, with speech-to-text and LLM work delegated to pluggable providers so the deployment can choose between a fast external API and a fully local stack.

The recommended approach, validated in the technical spike and approved by the owner: React + Vite PWA frontend, FastAPI backend, and a pluggable `STTProvider` whose default is Groq `whisper-large-v3-turbo` (zero load on the owner's 1 vCPU / 3.8 GiB VPS), with `openai` and `faster-whisper-local` adapters for self-hosters with more hardware. Audio recording detects the container at runtime and persists chunks to IndexedDB every 2–5 s so an iOS lock or app switch never loses a recording. Raw audio is discarded after transcription by default; the raw transcript is kept.

The key risks are privacy/regulatory (mental-health notes are sensitive data under LGPD Art. 11, including AI inferences), iOS PWA audio quirks (no `audio/webm` before iOS 18.4, fragmented MP4, `MediaStream` killed in background, Web Audio silent-audio trap) and AI fatigue (the main complaint about competitors). Mitigations are built into the roadmap: privacy-by-design from Phase 1, contained on-demand AI in Phase 4, and a real-device audio check in Phase 2.

## Key Findings

### Recommended Stack

Approved by the owner; details in `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 1 and § 2. Specific library versions are deliberately not pinned here — they must be verified against official docs during Phase 1 research.

**Core technologies:**
- **React + Vite PWA (TypeScript)**: installable on iOS and Android, mobile-first inbox — approved stack.
- **FastAPI (Python)**: small async backend that fits the VPS and hosts the STT/LLM adapters — approved stack.
- **Pluggable `STTProvider`** (`groq` | `openai` | `faster-whisper-local`), env-selected: zero VPS load by default with Groq `whisper-large-v3-turbo` (~$0.04/h of audio, ~216x real time); local adapter for 4+ vCPU or GPU hosts.
- **IndexedDB** for audio chunks (2–5 s `timeslice`) and offline resilience on the client.
- **Docker Compose** for self-hosting behind a TLS reverse proxy; optional `local-privacy` profile (faster-whisper + Ollama) for zero external traffic.
- **Database — open decision**: SQLite + FTS5 (zero-ops, fits the VPS) vs PostgreSQL (only if search needs exceed SQLite). To be settled in the Phase 1 discussion.

### Expected Features

Derived from `.planning/research/exploration-note.md` § 3 and the approved sketches.

**Must have (table stakes for v1):**
- Voice-to-clean-note with the raw transcript preserved — the core capture (sketch 002 A)
- Text capture with zero form friction — the inbox must never slow a thought down
- Living agenda (`para levar` → discussed / rolls / closed) — the patient flow competitors ignore (sketch 004 A)
- Dated timeline of what happened since the last session — the "what happened since" view
- Post-session record (what was talked about, what resonated, weekly commitments) — closes the cycle
- Private by default, one-click export and deletion, encryption in transit and at rest — LGPD Art. 11/18
- Selective temporary sharing without therapist login — the v1 bridge to the therapist (sketch 005 A)

**Should have (differentiators):**
- Contained AI: organizer (clean text, tags, connections, agenda themes, recurring patterns) + 1–2 reflective questions on demand — never a coach
- Connections between notes and a pattern radar across weeks — "years of data, zero wisdom" is the competitor gap
- Pluggable STT/LLM providers with visible sub-processor transparency — portfolio-grade architecture

**Defer (v2+):**
- Continuous patient + therapist space with accounts and per-note visibility — pending CFP review
- Light two-way: therapist records commitments, questions or tasks between sessions
- Voice-first post-session with AI pre-triage (sketch 004 variant B) — v1 uses the 3-step flow with optional dictation
- Additional UI languages — v1 is PT-BR, structured for i18n

### Architecture Approach

Client (PWA) holds the inbox, the recorder and local resilience (IndexedDB chunks, pending uploads); the backend is a small FastAPI service owning storage, the agenda/timeline logic, the share links and two provider boundaries — `STTProvider` (approved) and the LLM boundary (open decision). Everything sensitive is encrypted at rest and behind a single-user access gate; the only public route is the read-only, expiring share token.

**Major components:**
1. **PWA client (React + Vite)** — inbox (text + voice recorder with runtime MIME detection and IndexedDB chunk buffering), review bottom sheet, sessions panel (agenda, timeline, connections, pattern radar), post-session flow, sharing flow, settings (privacy, provider transparency, export/delete).
2. **Backend API (FastAPI)** — notes, agenda states, sessions, connections, share links, export/delete, consent; audio upload (webm/opus and mp4/fMP4 with fallback conversion).
3. **Provider layer** — `STTProvider` (`groq` default, `openai`, `faster-whisper-local`) and the organizer-AI boundary (API with ZDR vs local).
4. **Storage** — encrypted note bodies and transcripts; database choice open (SQLite + FTS5 vs PostgreSQL).
5. **Deployment** — Docker Compose behind a TLS reverse proxy on the VPS; optional `local-privacy` profile.

### Critical Pitfalls

From the spike § 2, § 3 and § 5. Each must be addressed in the phase that owns it.

1. **Hardcoded `audio/webm`** breaks iOS (no webm recording before 18.4; every iOS browser is WebKit) — detect with `MediaRecorder.isTypeSupported` at runtime (Phase 2).
2. **iOS kills the `MediaStream` when the PWA goes to background or the screen locks** — record with `timeslice` and persist chunks to IndexedDB every 2–5 s (Phase 2).
3. **Safari's `audio/mp4` is fragmented MP4**, rejected by some parsers — keep a backend fallback (ffmpeg or provider-accepted container) (Phase 2).
4. **Web Audio API (`AudioContext`/`AnalyserNode`) can produce silent audio on iOS** — only add waveform visualizations after a real-iPhone test (Phase 2).
5. **Sensitive data without a legal basis** — LGPD Art. 11 requires specific, highlighted consent; AI inferences are sensitive too; export and deletion are rights (Art. 18) — privacy-by-design from Phase 1, consent and transparency in Phase 5.
6. **AI fatigue and "coach" behavior** — the top complaint about Rosebud/Mindsera; AI acts only on explicit user action with hard limits in prompts and output validation (Phase 4).
7. **Zero Data Retention assumed, not confirmed** — verify the provider's ZDR terms for the actual plan before production (open item).

## Implications for Roadmap

Suggested phase structure (Vertical MVP: each phase delivers an end-to-end user capability). Final structure in `.planning/ROADMAP.md`.

### Phase 1: Foundation & Text Capture
**Rationale:** Nothing works without the PWA, the API, storage, the access gate and the design system — and a text note is the smallest end-to-end slice to prove them on the VPS.
**Delivers:** Installable PT-BR PWA in the approved design direction, FastAPI backend, encrypted storage, single-user gate, Docker Compose, text note capture.
**Addresses:** CAP-02, PLT-01..04, ACC-01, PRV-03
**Avoids:** Building on a stack that does not fit the 1 vCPU VPS (pitfall 5 privacy-by-design from day one).

### Phase 2: Voice Capture & Transcription
**Rationale:** Voice is the core value and the riskiest technical area (iOS audio); it deserves its own phase right after the foundation exists.
**Delivers:** Recorder with runtime MIME detection and IndexedDB chunks, `STTProvider` with Groq default, review bottom sheet with raw-text toggle, audio discard by default.
**Addresses:** CAP-01, CAP-03..06, STT-01, STT-02
**Avoids:** Pitfalls 1–4 (iOS audio).

### Phase 3: Sessions Panel — Agenda, Timeline & Post-Session
**Rationale:** With notes flowing in, the patient needs the agenda cycle, the timeline and the post-session record — the flow competitors ignore.
**Delivers:** Agenda states and 3-state triage, dated timeline, manual connections, one-tap tags, 3-step post-session flow.
**Addresses:** AGD-01..05, PST-01

### Phase 4: Contained AI — Organizer & Reflective Questions
**Rationale:** AI needs notes, agenda and connections to organize; it comes after the data model is stable and depends on the open LLM-provider decision.
**Delivers:** On-demand clean-up (preserving the original), tag/connection suggestions, agenda grouping by theme, pattern radar, 1–2 reflective questions, hard limits.
**Addresses:** AIS-01..03, AGD-06
**Avoids:** Pitfall 6 (AI fatigue).

### Phase 5: Selective Sharing & Privacy Controls
**Rationale:** Sharing is the last step before a session and must be built on explicit selection and exact preview; export, deletion, transparency and consent complete the LGPD posture.
**Delivers:** 2-step selective share with exact preview, temporary revocable read-only link with one-tap copy, one-click export and deletion, sub-processor transparency, consent flow.
**Addresses:** SHR-01..04, ACC-02, PRV-01, PRV-02, PRV-04, PRV-05

### Phase Ordering Rationale

- Phase 1 before everything: the PWA, API, storage and deploy pipeline are prerequisites for any user-visible capability.
- Phase 2 right after: voice capture is the core value and where the iOS risk lives; validating it early de-risks the product.
- Phase 3 after notes exist (text from Phase 1, voice from Phase 2 — the post-session flow uses optional dictation).
- Phase 4 after the data model (notes, agenda, connections) is stable, so the organizer has something to organize.
- Phase 5 last in v1: sharing is the bridge to the therapist and benefits from the full note/agenda model; whether the ~1-minute summary uses AI is an open decision (if yes, Phase 4 already precedes it in numeric order).

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** Database choice (SQLite + FTS5 vs PostgreSQL), auth strategy for a mobile PWA, encryption-at-rest approach, Vite PWA plugin and service-worker strategy, current library versions (verify with official docs).
- **Phase 2:** `MediaRecorder` behavior on current iOS/Android, Groq/OpenAI STT API contracts and ZDR terms, fMP4 handling, real-device test plan.
- **Phase 4:** LLM provider decision (API with ZDR vs local), prompt design for "organizer, never therapist", output validation, cost on the VPS.
- **Phase 5:** Share-token entropy/expiry design, consent wording for LGPD Art. 11, I, export formats.

Phases with standard patterns (lighter research):
- **Phase 3:** CRUD + state machine for agenda items; the design is already approved in sketches 003 and 004.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM | Frontend/backend approved; versions and DB/auth libraries not yet verified against official docs |
| Features | HIGH | Derived from the owner's exploration and 5 approved sketches |
| Architecture | MEDIUM | `STTProvider` validated; LLM boundary, database and auth are open decisions |
| Pitfalls | HIGH | iOS audio and LGPD findings verified in the spike; ZDR and pricing flagged as open |

**Overall confidence:** MEDIUM

### Gaps to Address

- **Database (SQLite + FTS5 vs PostgreSQL):** decide in the Phase 1 discussion; prototype full-text search on realistic note volume if PostgreSQL is considered.
- **Authentication strategy (personal MVP / self-hosted):** decide in Phase 1; must work smoothly in a mobile PWA.
- **LLM provider abstraction:** decide before Phase 4; confirm ZDR terms of the chosen provider.
- **faster-whisper `small int8` benchmark on this VPS:** optional; only if the 100% offline mode is to be validated here.
- **CFP resolutions (v2):** review before any therapist login.
- **API pricing:** reconfirm Groq/OpenAI prices on implementation day.

## Sources

### Primary (HIGH confidence)
- Owner's VPS measurements on 2026-12-22 (1 vCPU AMD EPYC 9354P, 3.8 GiB RAM, no GPU) — `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 1
- `.planning/research/exploration-note.md` — product vision, v1 features, v2 evolution, main flow
- `.planning/sketches/MANIFEST.md` and sketches 001–005 — approved design direction and per-flow winners
- LGPD (Lei nº 13.709/2018) Art. 11 and Art. 18 — framing recorded in the spike § 3

### Secondary (MEDIUM confidence)
- Groq, OpenAI and `faster-whisper` pricing and latency figures — research references recorded in the spike; reconfirm on official pages
- WebKit `audio/webm;codecs=opus` support since iOS 18.4 — recorded in the spike § 2
- Market references (Rosebud, Mindsera, Daylio) — user-review themes recorded in the spike § 4

### Tertiary (LOW confidence)
- Zero Data Retention policy per plan for Groq / OpenAI / Anthropic — needs confirmation in the account panel before production
- CFP resolutions on digital records and telepsychology — needs review before v2

---
*Research completed: 2026-12-23 (synthesized from the 2026-12-22 technical spike; no new web research was run for this summary)*
*Ready for roadmap: yes*
