<!-- GSD:project-start source:PROJECT.md -->

## Project

**Between Sessions (`between-sessions`)**

Between Sessions (PT-BR interface name: **Entre Sessões**) is a privacy-first, self-hostable PWA for therapy patients. Between appointments, the patient captures thoughts by voice or text in seconds, keeps a living agenda for the next session, records what happened after each session, connects episodes and — only when they choose — shares a selective, temporary, read-only summary with their therapist, who never needs an account. It is born as a personal MVP on the owner's VPS (real dogfooding in their own therapy) and designed from day one as an open-source (AGPL-3.0), self-hostable AI-engineering portfolio project.

**Core Value:** The patient can discharge a thought in seconds — by voice or text — and trust it becomes a dated, organized note that feeds the next session, with everything private by default and the raw transcript always preserved.

### Constraints

- **Tech stack**: React + Vite PWA (TypeScript) on the frontend and FastAPI (Python) on the backend — approved by the owner.
- **Hardware**: Must run by default on 1 vCPU / 3.8 GiB RAM without GPU, shared with other services. Heavy models (local Whisper, local LLM) are optional plug-ins, never the default path.
- **STT architecture**: Transcription goes through a pluggable `STTProvider` interface selected by environment variable — `groq` (`whisper-large-v3-turbo`) by default, with `openai` and `faster-whisper-local` adapters.
- **Mobile audio**: MIME detected at runtime with `MediaRecorder.isTypeSupported` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`); chunks persisted to IndexedDB every 2–5 s against iOS lock/app switch; backend fallback for iOS fMP4 recordings; Web Audio API visualizations only after a real-iPhone test.
- **Privacy / LGPD**: Mental-health notes are sensitive data (Art. 11; AI inferences too, Art. 11 § 1º). Legal basis: specific and highlighted consent (Art. 11, I). Data-subject rights (Art. 18): access, correction, portability (export to JSON/Markdown) and definitive deletion. TLS in transit, encryption at rest for note bodies and transcripts, raw audio discarded by default after transcription, explicit sub-processor transparency, share tokens with high entropy, short expiry and manual revocation.
- **AI role**: Organizer (cleans dictated text preserving the original, suggests tags and connections, groups the agenda by theme, surfaces recurring patterns) plus 1–2 short optional reflective questions on demand. Never a therapist, never generic coaching, never interrupts a vent.
- **License**: AGPL-3.0 (`LICENSE` at the repository root).
- **Repository**: Single repository `between-sessions` with remote `guilherminol/between-sessions` (not yet created on GitHub — nothing is pushed until it exists and the owner approves). Planning docs are tracked in git.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->

## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.agents/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
