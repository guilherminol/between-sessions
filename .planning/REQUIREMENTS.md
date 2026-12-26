# Requirements: Between Sessions

**Defined:** 2026-12-23
**Core Value:** The patient can discharge a thought in seconds — by voice or text — and trust it becomes a dated, organized note that feeds the next session, with everything private by default and the raw transcript always preserved.

## v1 Requirements

Requirements for the initial release (personal MVP on the owner's VPS, designed as a self-hostable open-source project). Each maps to exactly one roadmap phase. Unless noted, "patient" means the single user of the instance.

### Capture

- [ ] **CAP-01**: Patient can record audio in the PWA and get it back as a dated note transcribed by the configured `STTProvider`, with the raw transcript preserved verbatim
- [ ] **CAP-02**: Patient can write a text note directly from the inbox with no form friction and have it saved as a dated note
- [ ] **CAP-03**: A recording survives screen lock or app switching on iOS without data loss (chunks persisted to IndexedDB every 2–5 s)
- [ ] **CAP-04**: Recording works on both iOS WebKit (`audio/mp4`) and Android Chrome (`audio/webm;codecs=opus`), with the container detected at runtime via `MediaRecorder.isTypeSupported`
- [ ] **CAP-05**: After transcription and confirmation, the raw audio is deleted by default; the patient can opt in to keeping it
- [ ] **CAP-06**: Before saving, the patient can review the cleaned note, toggle the raw transcript and edit tags in the review bottom sheet (sketch 002 A)

### Speech-to-Text Provider

- [ ] **STT-01**: Transcription goes through a pluggable `STTProvider` selected by environment variable — `groq` (`whisper-large-v3-turbo`) by default, with `openai` and `faster-whisper-local` adapters available
- [ ] **STT-02**: The backend accepts both `audio/webm` (opus) and `audio/mp4` (fMP4) uploads and transcribes them, with a fallback conversion when a provider rejects the container

### Agenda & Organization

- [ ] **AGD-01**: Every saved note enters the agenda as `para levar` (to bring to the next session)
- [ ] **AGD-02**: Patient can triage each agenda item as `Citado` (discussed), `Rola` (rolls to the next session) or `Não rolar` (closed without rolling); items still pending when a session is recorded roll to the next session automatically
- [ ] **AGD-03**: Patient can view a dated timeline of notes and sessions showing what happened since the last appointment
- [ ] **AGD-04**: Patient can manually link notes as connections and see the connections on the note sheet (sketch 003 A+C)
- [ ] **AGD-05**: Patient can tag emotions and triggers on a note in one tap (optional; never required to save)
- [ ] **AGD-06**: Patient can see recurring themes across weeks in a pattern radar on the note sheet

### Post-Session

- [ ] **PST-01**: Right after a session, the patient can record a post-session entry in a 3-step skippable guided flow — agenda triage, "what resonated" (with optional dictation) and weekly commitments (sketch 004 A)

### Contained AI

- [ ] **AIS-01**: On demand, the AI produces a cleaned version of a dictated note while the original text stays untouched
- [ ] **AIS-02**: On demand, the AI suggests tags, connections between notes and agenda grouping by theme
- [ ] **AIS-03**: On demand, the AI offers 1–2 short optional reflective questions on a note (sketch 003 A+C, `✦ Pergunta IA`)
- [ ] **AIS-04**: The AI never produces output without an explicit patient action and never gives advice, diagnoses or coaching; these limits are enforced in the system prompt and in output validation

### Selective Sharing

- [ ] **SHR-01**: Nothing is shared unless the patient explicitly selects notes; raw transcripts, unmarked drafts and private reflections never enter a share (sketch 005 A)
- [ ] **SHR-02**: Patient can preview exactly what the therapist will see (the clean ~1-minute card) before creating a link
- [ ] **SHR-03**: Patient can create a temporary, read-only link with a validity selector (`Expira 24h`, `1 leitura`, `Só texto`) that the therapist opens without any login
- [ ] **SHR-04**: Patient can copy the link in one tap (with visual confirmation `✓ Link copiado!`) and revoke it at any time, with revoke visually separated from copy

### Privacy & Data

- [ ] **PRV-01**: Patient can export the entire history (JSON and Markdown) in one click
- [ ] **PRV-02**: Patient can permanently delete all data in one click, with a confirmation step
- [ ] **PRV-03**: Note bodies and transcripts are encrypted at rest and all traffic uses TLS
- [ ] **PRV-04**: Settings clearly show whether transcription and organization are sent to an external API or run locally, and which provider is active
- [ ] **PRV-05**: Before any AI feature processes sensitive data, the app collects specific and highlighted consent (LGPD Art. 11, I) and lets the patient withdraw it

### Access

- [ ] **ACC-01**: Only the owner can read or write notes — the app is single-user and protected from public access (mechanism to be decided in Phase 1)
- [ ] **ACC-02**: Share links are the only unauthenticated route; they are read-only and scoped to the selected notes

### Platform

- [ ] **PLT-01**: The app is installable as a PWA on iOS and Android (manifest, icons, service worker) and opens full-screen from the home screen
- [ ] **PLT-02**: All interface strings live in a single PT-BR resource file so another language can be added without touching components
- [ ] **PLT-03**: The UI follows the approved design direction (Variant D: Editorial notes + Clean Agenda, warm paper palette, Castanho `#8E5238`) using the tokens from `.planning/sketches/themes/default.css`
- [ ] **PLT-04**: The whole stack runs self-hosted through Docker Compose behind HTTPS on a 1 vCPU / 4 GB VPS without GPU

## v2 Requirements

Deferred to a future release. Tracked but not in the current roadmap.

### Therapist Space (pending CFP review)

- **THRP-01**: Patient can link their account to a therapist's account (continuous patient + therapist space)
- **THRP-02**: Patient decides per note what is `só meu` vs `visível para o terapeuta`
- **THRP-03**: Therapist can record commitments, questions or tasks between sessions (light two-way, never a formal clinical record)

### Capture & AI

- **CAP-V2-01**: Voice-first post-session — the patient talks for a minute and the AI pre-fills the triage for review (sketch 004 variant B)

### Platform

- **PLT-V2-01**: Additional interface languages (starting with English)
- **PLT-V2-02**: Documented `local-privacy` Docker Compose profile (faster-whisper + local LLM via Ollama) for zero external traffic — confirm in Phase 1 whether this belongs in v1

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| AI acting as a therapist, diagnosing or giving generic "AI coach" advice | Explicit product limit; the AI organizes and asks, never treats |
| Unprompted AI messages or interruptions during a vent | AI fatigue is the main complaint about competitors; output only after an explicit patient action |
| Native iOS/Android apps | PWA is the approved delivery model |
| Any role as a clinical record (prontuário) | v1 is a patient tool; CFP rules on digital records apply only if v2 adds therapist login |
| Local Whisper as the default on the owner's VPS | 1 vCPU with ~2 GiB free cannot run `large-v3` comfortably; the `faster-whisper-local` adapter exists for self-hosters with more hardware |
| Multi-user SaaS, monetization, team features | Personal MVP plus self-hosted open source |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| CAP-02 | Phase 1 | Pending |
| PLT-01 | Phase 1 | Pending |
| PLT-02 | Phase 1 | Pending |
| PLT-03 | Phase 1 | Pending |
| PLT-04 | Phase 1 | Pending |
| ACC-01 | Phase 1 | Pending |
| PRV-03 | Phase 1 | Pending |
| CAP-01 | Phase 2 | Pending |
| CAP-03 | Phase 2 | Pending |
| CAP-04 | Phase 2 | Pending |
| CAP-05 | Phase 2 | Pending |
| CAP-06 | Phase 2 | Pending |
| STT-01 | Phase 2 | Pending |
| STT-02 | Phase 2 | Pending |
| AGD-01 | Phase 3 | Pending |
| AGD-02 | Phase 3 | Pending |
| AGD-03 | Phase 3 | Pending |
| AGD-04 | Phase 3 | Pending |
| AGD-05 | Phase 3 | Pending |
| PST-01 | Phase 3 | Pending |
| AIS-01 | Phase 4 | Pending |
| AIS-02 | Phase 4 | Pending |
| AIS-03 | Phase 4 | Pending |
| AIS-04 | Phase 4 | Pending |
| AGD-06 | Phase 4 | Pending |
| SHR-01 | Phase 5 | Pending |
| SHR-02 | Phase 5 | Pending |
| SHR-03 | Phase 5 | Pending |
| SHR-04 | Phase 5 | Pending |
| ACC-02 | Phase 5 | Pending |
| PRV-01 | Phase 5 | Pending |
| PRV-02 | Phase 5 | Pending |
| PRV-04 | Phase 4 (card) / Phase 5 (full screen) | Pending |
| PRV-05 | Phase 4 | Pending |

**Coverage:**
- v1 requirements: 34 total
- Mapped to phases: 34
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-23*
*Last updated: 2026-12-26 after the Phase 5 planning (SHR-01…04, ACC-02, PRV-01/02 and the PRV-04 transparency panel planned in Phase 5)*
