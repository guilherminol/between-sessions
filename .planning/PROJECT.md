# Between Sessions (`between-sessions`)

## What This Is

Between Sessions (PT-BR interface name: **Entre Sessões**) is a privacy-first, self-hostable PWA for therapy patients. Between appointments, the patient captures thoughts by voice or text in seconds, keeps a living agenda for the next session, records what happened after each session, connects episodes and — only when they choose — shares a selective, temporary, read-only summary with their therapist, who never needs an account. It is born as a personal MVP on the owner's VPS (real dogfooding in their own therapy) and designed from day one as an open-source (AGPL-3.0), self-hostable AI-engineering portfolio project.

## Core Value

The patient can discharge a thought in seconds — by voice or text — and trust it becomes a dated, organized note that feeds the next session, with everything private by default and the raw transcript always preserved.

## Requirements

### Validated

(None yet — ship to validate)

### Active

Hypotheses until shipped and validated. Full list with IDs in `.planning/REQUIREMENTS.md`.

- [ ] Capture by voice and text with the raw transcript preserved and no audio loss on iOS (CAP, STT)
- [ ] Living agenda, dated timeline, manual connections, one-tap tags and a 3-step post-session record (AGD, PST)
- [ ] Contained AI: organizer plus 1–2 reflective questions on demand, never a therapist or a coach (AIS)
- [ ] Selective sharing through temporary, revocable, read-only links without therapist login (SHR)
- [ ] Privacy by design: export and deletion in one click, encryption in transit and at rest, sub-processor transparency, consent (PRV)
- [ ] Single-user access gate; share links are the only public route (ACC)
- [ ] Installable PWA in PT-BR following the approved design direction, self-hostable via Docker Compose (PLT)

### Out of Scope

- AI acting as a therapist, diagnosing or giving generic "AI coach" advice — explicit product limit; the AI organizes and asks, never treats
- Unprompted AI messages or interruptions during a vent — AI output only appears after an explicit user action
- Continuous patient + therapist space, therapist accounts and per-note visibility (`só meu` vs `visível para o terapeuta`) — deferred to v2, pending a CFP (professional ethics) review
- Any role as a clinical record (prontuário) — v1 is a patient tool and does not replace the therapist's formal record
- Native iOS/Android apps — PWA only
- Local `faster-whisper` as the default on the owner's VPS — 1 vCPU with ~2 GiB free cannot run `large-v3` comfortably; the adapter exists for self-hosters with more hardware
- Therapist-side features (two-way commitments, questions, tasks) — v2

## Context

- **Origin.** The project came out of a `/gsd-explore` session on 2026-12-22, before any repository or code existed. Its artifacts are imported into `.planning/` and are the source of truth for product intent, technical constraints and visual direction:
  - `.planning/research/exploration-note.md` — problem, vision, v1 features, v2 evolution and main flow.
  - `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` — technical spike (VPS vs Whisper, PWA audio on iOS/Android, LGPD, market references). Non-negotiables are listed in `.planning/spikes/MANIFEST.md`.
  - `.planning/sketches/MANIFEST.md`, sketches 001–005 and `themes/default.css` — the approved design direction and per-flow winners.
- **Target hardware.** The owner's VPS: 1 vCPU (AMD EPYC 9354P, AVX2/AVX-512), 3.8 GiB RAM (~2.1 GiB free), 48 GB disk (19 GB free), no GPU, shared with OpenBot, Financeiro and auxiliary services. Every default runtime choice must fit this box.
- **Users.** One person for now — the owner, a patient in therapy, dogfooding in their own sessions. The open-source audience is self-hosters with varying hardware, hence pluggable providers.
- **Market gap (from the spike).** Rosebud (AI fatigue: too many comments when the user just wants to vent), Mindsera (price, generic or abrupt responses), Daylio (local-first but "years of data, zero wisdom"). The unique position combines zero-friction capture without interrupting AI, the real patient flow (agenda → session → post-session → connections), contained on-demand AI, and open-source self-hosting with verifiable privacy.
- **Language policy.** Code, repository docs, `README.md`, `.planning/` artifacts and commit messages in English (international AI-engineering portfolio). App UI in PT-BR ("Entre Sessões"), structured cleanly for future i18n.
- **Design direction (approved).** Calm and welcoming on light warm paper (`#F7F4EE` background, `#FFFDF9` surfaces), main color Castanho `#8E5238`, hybrid language **Editorial + Clean Agenda (Variant D)**: serif and generous spacing for writing and reading notes, a scannable checklist for the session panel. Approved per-flow decisions:
  - **001 Visual direction and layout** — Winner: Variant D (Editorial notes + Clean agenda) + Castanho `#8E5238`.
  - **002 Recording and transcription** — Winner: Variant A, a bottom sheet over the inbox with quick review (clean note preview + raw-text toggle + editable tags before saving); chunks saved to IndexedDB are shown as local protection.
  - **003 Note detail and connections** — Winner: Synthesis A+C, a calm editorial sheet with connections and the pattern radar visible in the scroll, plus a bottom bar opening sheets on demand for raw text, manual link and the AI reflective question.
  - **004 Post-session record** — Winner: Variant A, 3 short skippable steps (Agenda → What resonated, with optional dictation → Weekly commitments) with 3-state triage `✓ Citado` · `→ Rola` · `· Não rolar`.
  - **005 Selective sharing** — Winner: Variant A, 2 steps (explicit checklist → exact preview of the ~1-minute card) with a validity selector (`Expira 24h`, `1 leitura`, `Só texto`), one-tap `Copiar link` next to the URL plus a thumb-zone button with `✓ Link copiado!`, and `Revogar` visually separated to avoid accidental taps.
- **Workflow rules (owner).** Every decision is relayed to the owner through the Secreatário before planning or executing any phase; the GSD Discuss step must cover all topics before Plan or Execute. No `git push`, pull request or remote change without explicit approval. Commits as `guilherminol <guilherminolucasc@gmail.com>` using the global git config, never with bot co-authorship.
- **Phase 1 planning (2026-12-23).** The six Phase 1 topics were discussed and approved by the owner (database, access, key management, offline capture, visual scope, deploy) and recorded in `.planning/phases/01-foundation-text-capture/01-CONTEXT.md` (D-01…D-15); research, validation strategy, UI design contract, pattern map, walking skeleton and five plans in three waves are in the same directory, awaiting the owner's approval before `/gsd-execute-phase 1`.

## Constraints

- **Tech stack**: React + Vite PWA (TypeScript) on the frontend and FastAPI (Python) on the backend — approved by the owner.
- **Hardware**: Must run by default on 1 vCPU / 3.8 GiB RAM without GPU, shared with other services. Heavy models (local Whisper, local LLM) are optional plug-ins, never the default path.
- **STT architecture**: Transcription goes through a pluggable `STTProvider` interface selected by environment variable — `groq` (`whisper-large-v3-turbo`) by default, with `openai` and `faster-whisper-local` adapters.
- **Mobile audio**: MIME detected at runtime with `MediaRecorder.isTypeSupported` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`); chunks persisted to IndexedDB every 2–5 s against iOS lock/app switch; backend fallback for iOS fMP4 recordings; Web Audio API visualizations only after a real-iPhone test.
- **Privacy / LGPD**: Mental-health notes are sensitive data (Art. 11; AI inferences too, Art. 11 § 1º). Legal basis: specific and highlighted consent (Art. 11, I). Data-subject rights (Art. 18): access, correction, portability (export to JSON/Markdown) and definitive deletion. TLS in transit, encryption at rest for note bodies and transcripts, raw audio discarded by default after transcription, explicit sub-processor transparency, share tokens with high entropy, short expiry and manual revocation.
- **AI role**: Organizer (cleans dictated text preserving the original, suggests tags and connections, groups the agenda by theme, surfaces recurring patterns) plus 1–2 short optional reflective questions on demand. Never a therapist, never generic coaching, never interrupts a vent.
- **License**: AGPL-3.0 (`LICENSE` at the repository root).
- **Repository**: Single repository `between-sessions` with remote `guilherminol/between-sessions` (not yet created on GitHub — nothing is pushed until it exists and the owner approves). Planning docs are tracked in git.

## Key Decisions

<decisions>
| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Project name `between-sessions`; international name "Between Sessions"; PT-BR interface name "Entre Sessões" | International portfolio naming with a local, welcoming product name | ✓ Locked |
| License AGPL-3.0 (standard GNU text at the repository root) | Open-source with network-use copyleft, protecting the self-hosted privacy-first design | ✓ Locked |
| React (Vite) PWA + FastAPI (Python) | Installable mobile-first app on the owner's phone with a light Python backend that fits the VPS | ✓ Locked |
| Pluggable `STTProvider`: `groq` `whisper-large-v3-turbo` by default, `openai` and `faster-whisper-local` adapters | Zero load on the 1 vCPU VPS by default; self-hosters with more hardware can go 100% offline | ✓ Locked |
| Audio: runtime MIME detection, IndexedDB chunks every 2–5 s, raw audio discarded after transcription (raw transcript kept) | iOS PWAs kill the `MediaStream` on lock; voice is biometric data | ✓ Locked |
| Private by default; v1 sharing is a selective, temporary, revocable link with no therapist login | Avoids self-censorship and keeps CFP regulatory risk low until v2 | ✓ Locked |
| AI as organizer + 1–2 reflective questions on demand; never therapist or coach, never unprompted | The main complaint about competitors is AI fatigue | ✓ Locked |
| English for code, docs, planning and commits; PT-BR UI structured for i18n | International AI-engineering portfolio | ✓ Locked |
| Design: Variant D (Editorial + Clean Agenda) + Castanho `#8E5238`; per-flow winners 002 A, 003 A+C, 004 A, 005 A | Approved in the 5 sketches on 2026-12-22 | ✓ Locked |
| Vertical MVP roadmap — each phase delivers an end-to-end user capability | Solo owner and one implementer; dogfood early on the VPS | ✓ Locked |
| Database: SQLite encrypted as a whole by SQLCipher, FTS5 inside the encrypted file, single file on the Docker volume (Phase 1 D-01) | Zero extra service on the 1 vCPU VPS; FTS5 available for Phase 3 without a migration; binding verified in `01-RESEARCH.md` | ✓ Locked |
| Authentication: Passkey (WebAuthn, phone biometric) + backup password; secure session cookie; calm in-app login; owner bootstrap protected by a one-time setup secret (Phase 1 D-02, D-03) | Private single-user access without Basic Auth; passkey-first matches the phone usage | ✓ Locked |
| Master key only via the Compose `.env` (`DB_KEY`), documented in `.env.example`; password changes never touch the key (Phase 1 D-04) | Secrets out of git; data survives credential changes | ✓ Locked |
| Text capture with no form, auto-draft and offline queue in IndexedDB, automatic sync with a discreet indicator; client date preserved (Phase 1 D-05) | Instant capture is the core value; nothing is lost offline | ✓ Locked |
| Phase 1 ships the full Sketch 001 Variant D shell (Inbox, Sessões preview, Ajustes) with the voice button positioned and disabled; all strings in one typed PT-BR module; installable PWA with no API caching (Phase 1 D-06, D-07, D-08) | Approved design direction; future i18n; privacy (notes never cached by the service worker) | ✓ Locked |
| Self-contained Docker Compose bound to `127.0.0.1` behind the existing HTTPS proxy, with Caddy/Nginx examples; VPS changes only with owner approval; package list approved before any install (Phase 1 D-09, D-10, D-11) | Fits the shared VPS; owner keeps control of production and of the supply chain | ✓ Locked |
| LLM provider abstraction for the organizer AI (external API with ZDR vs local Ollama; one interface or per-deployment) | Mirrors the `STTProvider` design; depends on which API and terms are confirmed | — Pending |
| Search approach for connections and the pattern radar (FTS5 inside SQLCipher, embeddings or both) | FTS5 is already available in the encrypted file; embeddings would need a vector store — decide in Phase 3/4 | — Pending |
| Whether the ~1-minute share summary is assembled from cleaned notes only or with AI assistance | Decides whether the sharing phase depends on the AI phase | — Pending |
| Consent flow wording and placement (first run vs before first AI use on sensitive data) | LGPD Art. 11, I requires specific and highlighted consent | — Pending |
</decisions>

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-23 after Phase 1 planning (decisions D-01…D-11 locked)*
