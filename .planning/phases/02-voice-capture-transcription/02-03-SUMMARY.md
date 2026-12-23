---
phase: 02-voice-capture-transcription
plan: 03
subsystem: ui
tags: [react, bottom-sheet, sketch-002-a, focus-trap, tag-editor, keep-audio, recovery-banner, outbox, testing-library, a11y]

requires:
  - phase: 02-voice-capture-transcription/02-02
    provides: "useRecorder/useRecovery hooks, pickMimeType, transcribeRecording, recording store, MAX_DURATION_MS, TranscriptionResponse"
  - phase: 02-voice-capture-transcription/02-01
    provides: "POST /api/transcriptions, GET /api/transcriptions/config, POST /api/notes voice fields, POST /api/notes/{id}/audio, GET /api/tags"
provides:
  - "VoiceSheet (Sketch 002 A): role=dialog focus-trapped bottom sheet with recording → transcribing → review; auto-transcribe on the 10-minute limit or an OS stop; network/timeout/generic transcribe errors with Tentar de novo and confirmed Descartar; empty transcript → Regravar; closing in review keeps the recording ready"
  - "RecordingPanel (live dot, serif prompt, real Wave with calm/paused states, mm:ss timer, safe pill announcing 1 and every 5th part, Pausar/Retomar, Concluir e transcrever, confirmed Descartar), ProviderBadge from the server-reported provider"
  - "ReviewPanel (editable serif clean text, Ver texto bruto toggle over the verbatim mono transcript, TagEditor, keep-audio switch default off with device preference, Regravar confirmed / Salvar na pauta) and TagEditor (seeded emotion/trigger chips + owner tags by use + free input, ≤ 10 × 40, aria-pressed, Remover {tag})"
  - "RecoveryBanner (role=status; interrupted/queued rows with duration and date, Recuperar e transcrever, confirmed Descartar, progress and network copy)"
  - "InboxPage wiring: live VoiceButton, sheet mount, banner, provider config + owner tags, saveVoiceNote through the outbox with the recording's client id/date; kept audio attaches to the synced server note before the chunks are deleted (online or after an offline sync); otherwise chunks deleted right away; NoteCard shows the voz chip and tags"
  - "Strings: src/i18n/pt-BR/voice.ts (every voice string incl. 8 emotion + 6 trigger seeds); lib/format.ts (interpolate, mm:ss, durations); .sr-only utility"
affects: [02-voice-capture-transcription/02-05, 03-sessions-panel, 05-privacy-controls]

actuals:
  tokens: 22000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns: ["Sheet state machine (recording → transcribing → review/empty/error) lives in VoiceSheet; the engine (plan 02-02) owns the microphone and the stores", "Keep-audio: the recording row is flagged `keepAudio` and an InboxPage effect attaches it to the synced note (serverId) before deleting the chunks; offline saves attach after the outbox syncs", "Non-component exports live in sibling modules (tagRules.ts, providerLabel.ts, keepAudioPreference.ts) to keep Fast Refresh lint clean", "Recorder tests drive the fake MediaRecorder explicitly (wait for the instance, emit, wait for the enabled button); the engine is partially mocked with real stores"]

key-files:
  created:
    - frontend/src/i18n/pt-BR/voice.ts
    - frontend/src/lib/format.ts
    - frontend/src/features/voice/api.ts
    - frontend/src/features/voice/ui/VoiceSheet.tsx
    - frontend/src/features/voice/ui/RecordingPanel.tsx
    - frontend/src/features/voice/ui/Wave.tsx
    - frontend/src/features/voice/ui/ProviderBadge.tsx
    - frontend/src/features/voice/ui/ReviewPanel.tsx
    - frontend/src/features/voice/ui/TagEditor.tsx
    - frontend/src/features/voice/ui/tagRules.ts
    - frontend/src/features/voice/ui/keepAudioPreference.ts
    - frontend/src/features/voice/ui/providerLabel.ts
    - frontend/src/features/voice/ui/useFocusTrap.ts
    - frontend/src/features/voice/ui/RecoveryBanner.tsx
    - frontend/src/features/voice/ui/voice.css
    - frontend/src/features/voice/ui/test-helpers.ts
    - frontend/src/features/voice/ui/*.test.tsx
    - frontend/src/features/voice/api.test.ts
    - frontend/src/features/inbox/InboxPage.voice.test.tsx
    - frontend/src/features/inbox/useNotes.test.ts
  modified:
    - frontend/src/i18n/pt-BR.ts
    - frontend/src/i18n/pt-BR/inbox.ts
    - frontend/src/i18n/i18n.test.ts
    - frontend/src/features/inbox/VoiceButton.tsx
    - frontend/src/features/inbox/NoteComposer.tsx
    - frontend/src/features/inbox/NoteComposer.test.tsx
    - frontend/src/features/inbox/InboxPage.tsx
    - frontend/src/features/inbox/NoteCard.tsx
    - frontend/src/features/inbox/NoteList.test.tsx
    - frontend/src/features/inbox/inbox.css
    - frontend/src/features/inbox/api.ts
    - frontend/src/features/inbox/queue.ts
    - frontend/src/features/inbox/queue.test.ts
    - frontend/src/features/inbox/useNotes.ts
    - frontend/src/features/inbox/idb.ts
    - frontend/src/features/voice/lib/index.ts
    - frontend/src/styles/base.css

key-decisions:
  - "The safe pill announces only 1 and every 5th part (derived from the chunk count during render) so a polite live region does not chatter every 3 seconds; the timer is aria-live=off"
  - "Closing the sheet in review (Escape or Fechar) patches the recording back to ready so the recovery banner offers it later; Escape is ignored while recording or uploading"
  - "Keep-audio is a two-step flow: the note saves first through the outbox, then the audio attaches to the server note (POST /api/notes/{id}/audio) and only then the chunks are deleted; a 5xx attach failure retries on the next pass, a 4xx deletes the recording to avoid an endless loop"
  - "The keep-audio switch remembers its last position on the device (localStorage), default off; the review tests clear it between runs"
  - "The recovery banner hides recordings that merely wait for their synced note (keepAudio + clientId already on the server) so they are not offered for transcription again"
  - "buildVoiceNotePayload maps the outbox's rawTranscript to the API's raw_transcript (a test caught the camelCase key leaking to the wire)"

patterns-established:
  - "Voice components never carry literals: strings.voice.* and the changed strings.inbox.*; check-i18n in every test run"
  - "Partial engine mocks keep the stores real (fake-indexeddb) and spy on deleteRecording/patchRecording so assertions see both calls and rows"
  - "Inline two-button confirmations (Descartar / Continuar gravando) instead of window.confirm (D-02 spirit)"

requirements-completed: [CAP-01, CAP-03, CAP-05, CAP-06, STT-01]

coverage:
  - id: D1
    description: "Recording sheet per Sketch 002 A with the real wave, safe pill, pause/finish and the limit copy; errors for denied/unsupported microphones"
    requirement: CAP-03
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/ui/RecordingPanel.test.tsx (7), VoiceSheet.test.tsx (11)"
        status: pass
  - id: D2
    description: "Review: editable clean text, raw toggle, suggested/free tags, keep-audio switch; save through the outbox with tags and raw transcript"
    requirement: CAP-06
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/ui/ReviewPanel.test.tsx (5), TagEditor.test.tsx (5), VoiceSheet.test.tsx#saves the reviewed note"
        status: pass
  - id: D3
    description: "Audio discarded by default after save; kept audio attaches to the server note before the chunks are deleted (online and after an offline sync)"
    requirement: CAP-05
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/InboxPage.voice.test.tsx (4 tests)"
        status: pass
  - id: D4
    description: "Provider badge from /api/transcriptions/config; live voice button; voice note card with the voz chip and tags"
    requirement: STT-01
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/ui/VoiceSheet.test.tsx (Teste badge), src/features/inbox/NoteComposer.test.tsx, NoteList.test.tsx (voice cards)"
        status: pass
  - id: D5
    description: "Recovery banner for interrupted or queued recordings; recovery opens the review sheet"
    requirement: CAP-03
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/ui/RecoveryBanner.test.tsx (6), InboxPage.voice.test.tsx#offers an interrupted recording"
        status: pass
  - id: D6
    description: "Visual fidelity to Sketch 002 A and the real wave on a phone"
    requirement: CAP-06
    verification: []
    human_judgment: true
    rationale: "jsdom cannot judge aesthetics or audio levels; e2e with the fake microphone runs in plan 02-05 and the real iPhone/Android check is D-12."

duration: 55min
completed: 2026-12-23
status: complete
---

# Phase 2: Voice Capture & Transcription — Plan 02-03 Summary

**The approved voice experience on top of the engine: `Falar nota` opens the calm Sketch 002 A sheet, records with the live wave and the safe pill, transcribes with the provider badge, reviews the clean text next to the verbatim transcript, picks tags, decides about the audio and saves a dated note — interrupted recordings come back through the banner, every voice string is PT-BR from the resource module, 53 new unit tests**

## Performance

- **Duration:** 55 min
- **Started:** 2026-12-23T16:05Z
- **Completed:** 2026-12-23T17:00Z
- **Tasks:** 3
- **Files modified:** 25 (19 new)

## Accomplishments

- 171 unit tests green (58 Phase 1 + 60 engine + 53 UI), typecheck/lint/format/check-i18n clean, build ok.
- Sheet semantics: `role="dialog"`, `aria-modal`, labelled heading, focus trapped and restored, Escape only outside recording/uploading.
- Save flow proven in four InboxPage tests: online save deletes the recording; keep-audio attaches then deletes; offline keep-audio keeps the row and attaches after the sync; an interrupted recording recovers into the review sheet.

## Task Commits

1. **Task 1: Strings + recording sheet + voice button** — `456e4e5` (feat)
2. **Task 2: Review panel + tag editor + API client + outbox/schema fields** — `133bca4` (feat)
3. **Task 3: Recovery banner + Inbox wiring + save flow** — `2777259` (feat)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] React Compiler lint on effects and refs**
- **Issue:** `setState` synchronously inside effects and `ref.current` read during render are rejected by `react-hooks` 7.
- **Fix:** opening/transcribing effects ride on promises; the safe-pill announcement is derived from the chunk count during render; non-component exports moved to sibling modules for the Fast Refresh rule.

**2. [Rule 1 - Bug] `buildVoiceNotePayload` leaked the camelCase outbox key to the wire**
- **Issue:** spreading the outbox extras sent `rawTranscript` instead of `raw_transcript`.
- **Fix:** explicit mapping; caught by `voice/api.test.ts`.

**3. [Rule 1 - Bug] Online keep-audio deleted the recording before the attach could run**
- **Issue:** the first save flow returned `deleteRecording: true` whenever the note synced.
- **Fix:** kept audio always keeps the row (`ready`, flagged `keepAudio`) and the InboxPage attach effect uploads it to the synced note before deleting (works offline too, after the outbox syncs).

**4. [Rule 1 - Bug] Engine stop with `lastFinished` not yet set**
- **Issue:** the effect fired on `lastStopReason` before the finished record arrived.
- **Fix:** the effect waits for `lastFinished` as well.

**5. [Sequencing] ReviewPanel/TagEditor landed with Task 1's commit**
- **Issue:** VoiceSheet imports them; committing the sheet alone would not typecheck. Task 2's commit carries their tests, the API client and the outbox/schema changes.

---

**Total deviations:** 5 auto-fixed (1 blocking, 3 bugs, 1 sequencing)
**Impact on plan:** No scope creep.

## Issues Encountered

- None open. Visual fidelity and real audio levels wait for the e2e (plan 02-05) and the real devices (D-12).

## User Setup Required

None.

## Next Phase Readiness

- Plan 02-05 drives `Falar nota` → sheet → review → save in Playwright with the fake microphone on the `fake` provider; `RecordingRecord.keepAudio` and `NoteView.serverId` are the two fields the e2e can observe.

---
*Phase: 02-voice-capture-transcription*
*Completed: 2026-12-23*
