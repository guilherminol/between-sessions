# Spike Manifest

## Ideas

### therapy-companion-pwa
A privacy-first, self-hostable PWA (Between Sessions / Entre Sessões) for therapy patients to capture thoughts between sessions by voice or text, keep a living agenda for the next appointment, record post-session notes, connect episodes and share a selective, temporary summary with the therapist — without a therapist account. Born as a personal MVP on the owner's VPS (1 vCPU, 3.8 GiB RAM, no GPU) and designed as an open-source (AGPL-3.0) AI-engineering portfolio project with pluggable STT providers. React + Vite PWA frontend, FastAPI backend, UI in PT-BR.

**Requirements:**
Non-negotiable design decisions from the technical spike (2026-12-22) and the owner's approved choices. Updated as spikes progress.

- Must detect the recording MIME at runtime with `MediaRecorder.isTypeSupported` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`); never hardcode `audio/webm`.
- Must persist audio chunks to IndexedDB every 2–5 s while recording, so a locked screen or app switch on iOS never loses the recording.
- Must keep a lightweight backend fallback (ffmpeg or a provider-accepted container) for iOS `audio/mp4` (fMP4) recordings.
- Must route transcription through a pluggable `STTProvider` selected by environment variable (`groq` | `openai` | `faster-whisper-local`); Groq `whisper-large-v3-turbo` is the default on the 1 vCPU VPS.
- Must enforce TLS in transit and encrypt note bodies and transcripts at rest.
- Must discard raw audio after transcription by default; keeping it is an explicit opt-in toggle. The raw transcript text is never discarded.
- Must offer one-click export (JSON/Markdown) and one-click permanent deletion of all data.
- Must use high-entropy, read-only, short-lived share tokens with manual revocation; the therapist never needs a login in v1.
- Must show in settings whether transcription and organization go to an external API or run locally.
- Must not rely on Web Audio API (`AudioContext` / `AnalyserNode`) for waveform visualizations without testing on a real iPhone (risk of silent audio on iOS).

## Spikes

| # | Idea | Name | Type | Validates | Verdict | Tags |
|---|------|------|------|-----------|---------|------|
| 001 | therapy-companion-pwa | [vps-stt-audio-pwa-lgpd](001-vps-stt-audio-pwa-lgpd/README.md) | research | Given the owner's 1 vCPU VPS and the iOS/Android PWA constraints, when choosing the STT option, the audio recording strategy and the privacy/LGPD posture, then a default architecture (Groq API behind a pluggable `STTProvider` + IndexedDB chunks + privacy-by-design) is viable for v1 | VALIDATED | stt, whisper, groq, faster-whisper, pwa, ios, mediarecorder, indexeddb, lgpd, privacy, vps |
