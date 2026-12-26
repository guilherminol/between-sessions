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
- **Phase 1 planning (2026-12-23).** The six Phase 1 topics were discussed and approved by the owner (database, access, key management, offline capture, visual scope, deploy) and recorded in `.planning/phases/01-foundation-text-capture/01-CONTEXT.md` (D-01…D-15); research, validation strategy, UI design contract, pattern map, walking skeleton and five plans in three waves are in the same directory. Execution ran locally on `gsd/phase-01-foundation-text-capture` (plans 01-01 to 01-03 complete; 01-04 and 01-05 halted at the VPS deploy and real-phone gates).
- **Phase 2 planning (2026-12-23).** The six Phase 2 topics were discussed and approved by the owner (reviewed text vs. raw transcript, opt-in audio storage, limits + iOS fallback + offline queue, `STTProvider` adapters and packaging, editable tags, recording visuals and recovery) and recorded in `.planning/phases/02-voice-capture-transcription/02-CONTEXT.md` (D-01…D-17); research (providers, ZDR and pricing verified on 2026-12-23), validation strategy, UI design contract, pattern map and five plans in three waves live in the same directory, planned on the branch `gsd/phase-02-voice-capture` created from the Phase 1 branch — awaiting the owner's approval before `/gsd-execute-phase 2`.
- **Phases 3–4 (2026-12-23 → 2026-12-25).** Phase 3 (sessions panel) and Phase 4 (contained AI with the `✦ Reescrever` polish) were planned, executed and merged into `main` locally; the owner validated them on the phone. The AI layers (consent, guardrails, fake provider) and the Ajustes › IA card are the base Phase 5 reuses.
- **Phase 5 planning (2026-12-26).** The seven Phase 5 topics were closed by the owner through the Secreatário (entry point and selection, deterministic preview with the optional `✦ Sintetizar abertura`, the three link modes with copy and revoke, the frozen snapshot and the public page protections, JSON / Markdown export, delete-all keeping the account, transparency and the Ajustes organization) and recorded in `.planning/phases/05-selective-sharing-privacy/05-CONTEXT.md` (D-01…D-07 plus the carried rules); Sketch 009, research, validation strategy, UI design contract, pattern map and the plans in parallel waves live in the same directory, on the branch `gsd/phase-05-selective-sharing-privacy` created from `main` — awaiting the owner's approval before `/gsd-execute-phase 5`.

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
| Raw transcript stored verbatim; the review sheet edits a light whitespace-only clean version (no LLM in Phase 2); `body` is the clean-version field for the Phase 4 organizer (Phase 2 D-01) | The patient's words are never altered silently; AI clean-up is a later, explicit step | ✓ Locked |
| Audio discarded by default after transcription and save; opt-in "Guardar áudio" stores AES-256-GCM files under `/data/audio/` with an HKDF-derived key from `DB_KEY` and deletes them with the note (Phase 2 D-02) | Voice is sensitive biometric-adjacent data (LGPD Art. 11); one secret in `.env` | ✓ Locked |
| 10 min / 20 MB per recording, runtime MIME detection, 3 s `IndexedDB` chunks, recovery queue, `ffmpeg` (Debian) as a piped FLAC fallback in the default image (Phase 2 D-03, D-04, D-05) | iOS kills the stream on lock and produces fMP4; the default path must stay light on the VPS | ✓ Locked |
| `STTProvider` by `STT_PROVIDER`: `groq` 1.7.0 (`whisper-large-v3-turbo`, default) and `openai` 3.58.0 (`whisper-1`) in the default image; `faster-whisper` 1.2.1 behind the optional extra `local-stt` and a Compose profile; `fake` provider for tests refused in production; ZDR and pricing confirmed by the owner before real keys (Phase 2 D-06, D-07, D-14) | Zero model load on 1 vCPU by default; self-hosters with hardware can go 100% offline; sub-processor transparency | ✓ Locked |
| `tags` + `note_tags` tables created in Phase 2 with suggested emotion/trigger chips and free tags in the review sheet (Phase 2 D-08) | Reusable by Phase 3 one-tap tags (AGD-05) without a migration | ✓ Locked |
| Real audio wave through an `AnalyserNode` fed only by `stream.clone()`, calm pulse fallback, mandatory real-iPhone test; provider badge and recovery banner (Phase 2 D-09, D-10) | The Web Audio silent-audio trap on iOS; transparency about who transcribes | ✓ Locked |
| Phase 3 panel: segmented `Pauta | Linha do tempo` inside Sessões; sessions numbered automatically (`Sessão #N`) with an optional editable next-appointment date; status changes only in Pós-Sessão and on the note sheet (Phase 3 D-01…D-03) | Keeps the agenda clean and avoids accidental taps | ✓ Locked |
| Note sheet (Sketch 003 A+C): title and clean `body` editable (`raw_transcript` immutable), one-tap capitalized tags, discreet `Excluir nota` with confirmation (`DELETE /api/notes/{id}` cascades the audio), `✦ Pergunta IA` disabled "em breve" (Phase 3 D-04); kept audio plays through an authenticated, never-cached route with `Apagar só o áudio` (D-05) | Reads before the session, edits without breaking provenance, privacy by default | ✓ Locked |
| Connections are manual, bidirectional and one tap (A ↔ B on both sheets, unlink in one tap, no reason field); search uses `notes_fts` (FTS5, diacritic-insensitive) in the `+ Conectar` drawer and as search + tag filter in Caderno and the timeline (Phase 3 D-06, D-07) | Reuses the encrypted index; the patient decides what connects | ✓ Locked |
| Post-session record in 3 skippable steps (Sketch 004 A): triage `✓ Citado` / `→ Rola` / `· Não rolar` with pending items rolling automatically, "O que ficou ressoando" with optional dictation + mood pills, "Combinados da semana" checklist on the next agenda; both editable later from the timeline (Phase 3 D-09) | 30–60 seconds after the session, never a form | ✓ Locked |
| Phase 3 planned with complete research, independent parallel waves and strict TDD (`RED → GREEN → REFACTOR`); new packages still stop at the D-11 gate (Phase 3 D-10, D-11) | Owner's standing rule for every phase | ✓ Locked |
| Phase 3 real-phone follow-up (Phase 3 D-13): the CSP carries `media-src 'self' blob:` so the sheet's kept-audio player really plays (every other directive and `no-store` unchanged; the player says `audioError` on any media failure instead of a silent element); the post-session flow never loses an answer — `‹ Voltar` goes back one step (closes on step 1), the stepper is three 44 px buttons that jump to any step, discreet `Fechar` leaves without saving, all disabled while saving | Owner's Android check: `GET /api/notes/{id}/audio` answered 200 but the browser refused `blob:` media under `default-src 'self'`; the owner asked to go back and forth between the steps | ✓ Locked |
| LLM provider abstraction: `LLM_PROVIDER` with **Groq as the default** (`openai/gpt-oss-120b`, ZDR enabled in Data Controls, `$0.33/$0.71` per 1M tokens), **OpenRouter** as the second adapter (`provider.zdr: true` + workspace "ZDR only"), **`ollama-local`** optional for self-hosting, **`fake`** for tests only; one interface through the installed `openai` 3.58.0 SDK (Phase 4 D-01) | Mirrors the `STTProvider` design; verified on 2026-12-24 (`04-RESEARCH.md` R-1…R-6); no new package | ✓ Locked |
| Contained AI without embeddings: connection suggestions (with a one-sentence reason), pattern synthesis and agenda themes are **on-demand LLM calls over a light local pre-filter** (FTS5 + shared tags + recency inside SQLCipher); no embeddings API, no vector store, zero extra key beyond the provider key (Phase 4 D-02) | Owner's choice after Phase 3: the local ranking already finds the candidates; the LLM only selects and explains | ✓ Locked |
| LGPD consent and guardrails: a specific, highlighted consent on the first AI tap recorded on the server and revocable in Ajustes (art. 11, I); three mandatory layers (restricted system prompt, deterministic output validator with one stricter retry, adversarial prompt suite); a crisis signal shows only a factual CVV 188 block (Phase 4 D-06, D-07) | Sensitive health data; AIS-04; the owner's rules after the Phase 3 check | ✓ Locked |
| Search approach for connections and the pattern radar: **hybrid** — Phase 3 ranks candidates 100 % locally (shared tags, then FTS5 `rank`) over `notes_fts` inside SQLCipher; Phase 4 adds the on-demand LLM over that pre-filter for similar meaning and explanations — **embeddings dropped** by the owner (Phase 3 D-08, updated by Phase 4 D-02) | FTS5 is already in the encrypted file at zero cost; the LLM selects and explains only when the patient asks | ✓ Locked |
| Phase 5 selective sharing (owner, 2026-12-26): the preview is **100 % deterministic by default** (selected notes + optional commitments + an optional editable opening note) with the on-demand `✦ Sintetizar abertura` (2–3 editable lines) through the Phase 4 AI layers; the three Sketch 005 modes (`Expira 24h`, `1 leitura`, `Só texto` without a server link); a **frozen snapshot** per share (high-entropy token, only its hash stored, no internal ids) served by a **public page without login whose `GET` answers neutral metadata and whose `POST` (`Abrir resumo`) reveals the snapshot** — the human-click gate applies to both link modes so link previews never scrape the content; `noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`; anonymous by default with an optional alias (Phase 5 D-01…D-04) | The owner wants to share only what they choose with a real protection against WhatsApp / Telegram / bot previews; a deterministic preview keeps "exactly what the therapist will see" honest and the AI optional | ✓ Locked |
| Phase 5 privacy controls (owner, 2026-12-26): `Exportar JSON` and `Exportar Markdown` as two separate buttons in Ajustes › Privacidade e dados (all notes with `raw_transcript` / `original_body`, tags, connections, sessions, commitments, consent metadata; no password hashes, no secrets, **no audio files** with a discreet notice); `Apagar todos os meus dados` keeps the account and passkeys, removes everything else (notes, originals, tags, connections, sessions, commitments, shares / snapshots, encrypted audio files, AI consent, IndexedDB drafts / cache) behind a dialog that requires typing `APAGAR`; one Privacidade e dados card with the active links (revoke), export, the transparency drawer of the three real processors and Apagar tudo, with the IA card separate right below (Phase 5 D-05…D-07) | LGPD Art. 18 (portability and elimination) with a one-way door that must be deliberate; the owner decides what is deleted and keeps the login | ✓ Locked |
| Consent flow wording and placement: **specific and highlighted consent on the first tap of any AI feature** (alertdialog with the three facts: what is sent, to whom, what never happens; LGPD art. 11 legal line), recorded on the server (`users.ai_consent_at`), revocable in Ajustes › IA with the provider transparency card; every `/api/ai/*` route answers 403 without it (Phase 4 D-06) | LGPD Art. 11, I requires "consentimento específico e destacado"; a first-run consent would be neither informed nor specific | ✓ Locked |
| Phase 4 polish (owner, after the 2026-12-24 phone check): `✦ Reescrever` is a separate ✦ button next to the untouched `✦ Organizar texto`; before the first accepted AI change on a typed note (`source="text"`) the server snapshots `body` once in `notes.original_body` (`PATCH /api/notes/{id}` with `preserve_original: true`, migration `0006_note_original_body`), shown in a `Texto original` drawer with `Restaurar original`; voice notes keep `raw_transcript` as their only original | The owner wants help when the idea is unclear without losing the first version of a typed thought; the organizer stays a literal cleanup and the transcript model already proved the value of an immutable original | ✓ Locked |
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
*Last updated: 2026-12-26 after Phase 5 planning (Phase 1 D-01…D-11, Phase 2 D-01…D-10, Phase 3, Phase 4 and Phase 5 D-01…D-07 locked)*
