# Between Sessions (Entre Sessões)

> A privacy-first, self-hostable PWA for therapy patients: capture thoughts between sessions by voice or text, keep a living agenda for the next appointment, record what happened after each session, and share a selective, temporary summary with your therapist — without asking them to create an account.

**Status:** Planning. The repository holds the GSD planning artifacts, the approved design sketches and the technical spike; no application code exists yet.

## Why

Notes for therapy end up scattered across chats and loose notes. Between sessions, three things are missing: a consistent dated timeline of what happened since the last appointment, control over the agenda cycle (what was discussed vs. what still needs to come back), and a record of the sessions themselves with connections between episodes.

## What it does (v1)

- **Zero-friction capture** — open on the phone and dump a thought by voice or text in seconds. The raw transcript is always preserved.
- **Living agenda** — every note starts as "to bring to session". After the session, triage each item as discussed, rolling to the next one, or closed.
- **Post-session record** — a short guided flow for what was talked about, what resonated and the week's commitments.
- **Connections, tags and pattern radar** — link related notes, mark emotions and triggers in one tap, and see recurring themes over the weeks.
- **Contained AI** — an organizer plus one or two optional reflective questions, only on demand. It never acts as a therapist, never coaches and never interrupts.
- **Selective sharing** — everything is private by default. Share only the notes you choose through a temporary, revocable, read-only link.

## Stack

- **Frontend:** React + Vite PWA (TypeScript), installable on iOS and Android. UI in Brazilian Portuguese, structured for future i18n.
- **Backend:** FastAPI (Python).
- **Speech to text:** pluggable `STTProvider` — Groq `whisper-large-v3-turbo` by default, with `openai` and `faster-whisper-local` adapters for self-hosters with more hardware.
- **Hosting:** self-hosted through Docker Compose, designed for a 1 vCPU / 4 GB VPS without GPU.

## Privacy

Private by default. One-click export and deletion. Encryption in transit and at rest. Raw audio is discarded after transcription unless you opt in. Designed with the LGPD (Art. 11, sensitive health data) in mind.

## Repository layout

- `.planning/` — GSD spec-driven planning: `PROJECT.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`, the technical spike (`.planning/spikes/`) and the approved design sketches (`.planning/sketches/`).
- Application code (React + Vite PWA frontend and FastAPI backend) is added in Phase 1.

## License

AGPL-3.0 — see [LICENSE](LICENSE).
