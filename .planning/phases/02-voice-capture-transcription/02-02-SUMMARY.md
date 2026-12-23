---
phase: 02-voice-capture-transcription
plan: 02
subsystem: voice-engine
tags: [mediarecorder, indexeddb, idb, audio-context, analyser-node, mime-detection, multipart, recovery-queue, vitest]

requires:
  - phase: 01-foundation-text-capture/01-03
    provides: "idb schema v1 (draft, outbox), queue.ts mutex/listener/retry pattern, lib/api.ts JSON wrapper, Vitest + fake-indexeddb setup"
provides:
  - "IndexedDB v2: recordings and chunks stores (index byRecording) added with an additive version-aware upgrade; OutboxItem gains optional rawTranscript/source/tags; clearLocalData clears all four stores"
  - "recordingStore: createRecording, appendChunk (chunk + counters in one transaction), patchRecording, listInterrupted/listReady/listFailed, readChunks, getBlob, deleteRecording, subscribeRecordings"
  - "mime.ts pickMimeType() (webm;opus → webm → mp4, null when unsupported); recorder.ts RecorderController (getUserMedia → MediaRecorder 64 kbps start(3000), chunk writes chained before the next, pause/resume excluding paused time, auto-stop at 10 min with reason limit, OS-kill stop → ready/external, cancel deletes row + chunks, injectable clock/limit); analyser.ts attachAnalyser(stream.clone()) with 7 levels in [0,1] and null fallback"
  - "useRecorder() hook: idle/starting/recording/paused/stopping, error kinds permission/unsupported/generic, lastStopReason + lastFinished, cancel on unmount"
  - "lib/api.ts postForm(); transcribe.ts (ready → transcribing → kept/failed per status); recovery.ts (single in-flight, retry on online/focus/visibilitychange/20 s, discard); useRecovery() hook; index.ts contract barrel"
  - "Test infrastructure: resettable getUserMedia/MediaRecorder/AudioContext mocks (src/test/recorder-mocks.ts), Node Blob/FormData/File in the test setup"
affects: [02-voice-capture-transcription/02-03, 02-voice-capture-transcription/02-05, 03-sessions-panel]

actuals:
  tokens: 23000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns: ["Every dataavailable blob is written through a promise chain before the next one is processed (chunks on disk in order)", "Only stream.clone() reaches AudioContext; the analyser never connects to destination; failure → null → calm pulse", "Recording state machine recording → ready → transcribing → (deleted after save) | failed; a recording row with chunks after a reopen is an interrupted recording", "Recovery joins a single in-flight upload and retries with the same iOS-friendly triggers as the outbox", "Recorder tests inject a clock and a short limit instead of faking timers (fake-indexeddb stalls under fake timers)"]

key-files:
  created:
    - frontend/src/features/voice/lib/mime.ts
    - frontend/src/features/voice/lib/recordingStore.ts
    - frontend/src/features/voice/lib/recorder.ts
    - frontend/src/features/voice/lib/analyser.ts
    - frontend/src/features/voice/lib/useRecorder.ts
    - frontend/src/features/voice/lib/transcribe.ts
    - frontend/src/features/voice/lib/recovery.ts
    - frontend/src/features/voice/lib/useRecovery.ts
    - frontend/src/features/voice/lib/index.ts
    - frontend/src/features/voice/lib/*.test.ts
    - frontend/src/features/inbox/idb.test.ts
    - frontend/src/test/recorder-mocks.ts
  modified:
    - frontend/src/features/inbox/idb.ts
    - frontend/src/features/inbox/queue.test.ts
    - frontend/src/lib/api.ts
    - frontend/src/lib/api.test.ts
    - frontend/src/test/setup.ts
    - frontend/scripts/check-wrong-key.mjs

key-decisions:
  - "Chunk writes are chained (promise queue) so each blob is persisted before the next is processed; with 3 s slices a locked iPhone loses at most one slice"
  - "The controller finalizes as ready on any onstop (user, limit, OS kill); the hook exposes lastStopReason/lastFinished so the UI can react to limit/external stops without calling stop()"
  - "401 during transcription returns the row to ready (the session guard redirects; the recording survives re-login); only 413/415/422 mark it failed"
  - "AbortError on uploads maps to a network error (same recovery path as offline)"
  - "Test setup swaps jsdom Blob/FormData/File for Node's so fake-indexeddb round-trips chunks and multipart bodies work; drive-by lint fix in check-wrong-key.mjs (unused import left by Phase 1)"

patterns-established:
  - "Recorder tests never fake timers: a manual clock and a short maxDurationMs drive elapsed/limit behaviour; animation frames are queued and run explicitly"
  - "Engine modules never touch the microphone outside recorder.ts/analyser.ts (grep guard in the plan)"

requirements-completed: [CAP-03, CAP-04, STT-02]

coverage:
  - id: D1
    description: "IndexedDB v2 keeps Phase 1 data; chunks persisted in order; interrupted recordings listed"
    requirement: CAP-03
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/idb.test.ts (v1 → v2 upgrade), src/features/voice/lib/recordingStore.test.ts, recorder.test.ts"
        status: pass
  - id: D2
    description: "Runtime MIME detection and unsupported-browser handling"
    requirement: CAP-04
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/lib/mime.test.ts, useRecorder.test.ts (unsupported errors)"
        status: pass
  - id: D3
    description: "Cloned-stream analyser with null fallback (D-09) — real-iPhone confirmation pending (D-12)"
    requirement: CAP-03
    verification:
      - kind: unit
        ref: "frontend/src/features/voice/lib/analyser.test.ts"
        status: pass
    human_judgment: true
    rationale: "The Web Audio silent-audio trap only reproduces on real WebKit (plan 02-05 Task 2, D-12)."
  - id: D4
    description: "Multipart upload and transcription state machine; single-flight recovery with retry triggers"
    requirement: STT-02
    verification:
      - kind: unit
        ref: "frontend/src/lib/api.test.ts (postForm), src/features/voice/lib/transcribe.test.ts, recovery.test.ts, useRecovery.test.ts"
        status: pass

duration: 35min
completed: 2026-12-23
status: complete
---

# Phase 2: Voice Capture & Transcription — Plan 02-02 Summary

**Voice capture engine without screens: runtime MIME detection, a `MediaRecorder` that persists every 3-second chunk to `IndexedDB` before the next one is processed, a cloned-stream analyser with a calm-pulse fallback, the `IndexedDB` v2 stores, the multipart transcription client and a recovery queue that survives an iOS lock or a lost connection — 60 new unit tests on mocked browser APIs**

## Performance

- **Duration:** 35 min
- **Started:** 2026-12-23T15:11Z
- **Completed:** 2026-12-23T15:45Z
- **Tasks:** 3
- **Files modified:** 25 (14 new)

## Accomplishments

- `IndexedDB` v2 with an additive upgrade proven on a real v1 database (draft and outbox intact); logout clears recordings and chunks too.
- Recorder engine: 3 s slices at 64 kbps, chained chunk writes, paused time excluded, 10-minute auto-stop, OS-kill stop → `ready`, cancel deletes everything; analyser only on `stream.clone()`.
- Transcription client with the per-status state machine; recovery queue uploads one recording at a time and retries like the outbox.
- `npm run typecheck`, `lint`, `format:check`, `check-i18n`, `build` clean; 118 unit tests green (58 Phase 1 + 60 new).

## Task Commits

1. **Task 1: IndexedDB v2 + recording store** — `9f4053a` (feat)
2. **Task 2: Recorder engine + hook** — `bfdd8c6` (feat)
3. **Task 3: Upload + transcription + recovery + barrel** — `9d0f3ca` (feat)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] fake-indexeddb + fake timers stall**
- **Issue:** with `vi.useFakeTimers()` the IndexedDB fake never settles, so every persistence test hung.
- **Fix:** `RecorderControllerOptions` gained `now` and `maxDurationMs` injection points; tests drive time with a manual clock and a short limit instead of faking timers.
- **Verification:** `recorder.test.ts` (pause exclusion, limit stop).

**2. [Rule 3 - Blocking] jsdom Blob does not survive fake-indexeddb; jsdom FormData rejects Node Blobs**
- **Fix:** the test setup uses Node's `Blob`, `FormData` and `File` (fetch is always mocked in unit tests), so chunks round-trip and multipart bodies can be asserted.

**3. [Rule 2 - Missing] 401 handling for an in-flight transcription**
- **Issue:** the plan mapped only network and 4xx; a 401 mid-upload would have left the row `transcribing` forever.
- **Fix:** 401 returns the row to `ready` (the session guard redirects; the recording survives re-login).

**4. [Rule 1 - Bug] Recursive `requestAnimationFrame` mock**
- **Fix:** frames are queued and run explicitly by the tests; no synchronous recursion.

**5. [Drive-by] Pre-existing lint error** in `scripts/check-wrong-key.mjs` (unused `readFileSync` import from Phase 1) removed so `npm run lint` is clean.

---

**Total deviations:** 5 auto-fixed (2 blocking, 1 missing, 1 bug, 1 drive-by)
**Impact on plan:** No scope creep.

## Issues Encountered

- None open.

## User Setup Required

None.

## Next Phase Readiness

- Plan 02-03 imports the contract barrel: `useRecorder`, `useRecovery`, `pickMimeType`, `transcribeRecording`, `recover`, `MAX_DURATION_MS`, types `RecordingRecord`, `TranscriptionResponse`.

---
*Phase: 02-voice-capture-transcription*
*Completed: 2026-12-23*
