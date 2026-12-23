---
phase: 01-foundation-text-capture
plan: 05
subsystem: testing
tags: [playwright, cdp-webauthn, axe, offline, docker-compose, wrong-key, integration]

requires:
  - phase: 01-foundation-text-capture/01-02
    provides: "access flow, passkey e2e fixtures, logout"
  - phase: 01-foundation-text-capture/01-03
    provides: "offline capture, PWA checks, goOffline/goOnline helpers"
  - phase: 01-foundation-text-capture/01-04
    provides: "production package and config tests (Tasks 1–2; deploy halted at D-10)"
provides:
  - "frontend/e2e/full.spec.ts: setup → passkey (virtual authenticator) → logout → passkey login → online note → two offline notes → hard reload served by the SW → sync → reload keeps the session → stranger 401 → Cache Storage holds only the Workbox precache"
  - "frontend/scripts/check-wrong-key.mjs (`npm run test:wrongkey`): opens a COPY of the stack's database with a wrong DB_KEY through the backend and asserts 503 db=error"
  - "Resilient outbox retry: flush on `online`, on `focus`, on `visibilitychange` (visible) and every 20 s while items are pending — iOS PWAs do not always deliver `online`"
  - "`npm test` = unit → build → 12 e2e → 5 a11y → wrong-key check, green on this host"
affects: [02-voice-capture, 03-sessions-panel]

actuals:
  tokens: 6000
  tasks: 1
  commits: 1

tech-stack:
  added: []
  patterns: ["goOnline() nudges the app with visibilitychange like a phone resume; the app itself retries on online/focus/visibility/interval", "Wrong-key check runs on a copy of the database file, never on the live one"]

key-files:
  created:
    - frontend/e2e/full.spec.ts
    - frontend/scripts/check-wrong-key.mjs
  modified:
    - frontend/e2e/offline.ts
    - frontend/package.json
    - frontend/src/features/inbox/queue.ts
    - frontend/src/features/inbox/NoteComposer.tsx

key-decisions:
  - "Executed now, with 01-04 halted at D-10, because the owner explicitly asked for the local integration wave; the combined flow does not depend on the VPS deploy"
  - "Synced notes are not visible after an offline reload: API responses are never cached (D-08), so only the outbox cards and the calm banner show until the connection returns"
  - "The wrong-key check copies the DB (with -wal/-shm) to a temp dir before opening it with the wrong key"

patterns-established:
  - "Every e2e spec resets or creates its own stack state (resetStack / loggedInPage); no spec depends on another"
  - "npm test is the one command: Vitest 58, build, Playwright 12, axe 5, wrong-key 503"

requirements-completed: [CAP-02, PLT-01, ACC-01, PRV-03]

coverage:
  - id: D1
    description: "Both suites green on the local stack: backend 72 tests + ruff + mypy; frontend npm test (58 unit, build, 12 e2e, 5 a11y, wrong-key 503)"
    requirement: CAP-02
    verification:
      - kind: unit
        ref: "cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app (72 passed)"
        status: pass
      - kind: e2e
        ref: "cd frontend && npm test (exit 0)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Single continuous flow: setup → passkey → logout → passkey login → online note → two offline notes → reload → sync with client dates → still logged in → stranger 401 → no /api in cache"
    requirement: ACC-01
    verification:
      - kind: e2e
        ref: "frontend/e2e/full.spec.ts (1 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Wrong key never serves data: /api/health answers 503 db=error"
    requirement: PRV-03
    verification:
      - kind: other
        ref: "npm run test:wrongkey → `503 {'status': 'error', 'db': 'error'}` on a copy of the stack DB; backend/tests/test_health.py and test_production_config.py cover the same path"
        status: pass
    human_judgment: false
  - id: D4
    description: "Owner verification on a real phone: install, Face ID passkey, offline → sync, session persistence, calm look"
    requirement: PLT-01
    verification: []
    human_judgment: true
    rationale: "D-12 blocking-human gate (Task 2): platform authenticator UX, standalone mode and real cellular reconnection cannot be simulated; also needs the app reachable from the phone (VPS deploy pending at D-10 or local network)."

duration: 30min
completed: 2026-12-23
status: halted
---

# Phase 1: Foundation & Text Capture — Plan 01-05 Summary

**Phase 1 proven as a whole on the local stack: 72 backend tests, `npm test` green (58 unit, build, 12 e2e incl. a11y, wrong-key 503) and one continuous Playwright flow from access creation to offline sync and stranger refusal — halted at the D-12 real-phone check**

## Performance

- **Duration:** 30 min
- **Started:** 2026-12-23T14:35:00Z
- **Completed:** 2026-12-23T15:05:00Z (halted at Task 2)
- **Tasks:** 1 of 2 (Task 2 = blocking-human D-12)
- **Files modified:** 6

## Accomplishments

- `full.spec.ts` passes: the owner creates access, registers a passkey with the virtual authenticator, logs out and back in with it, writes one note online and two offline, reloads offline (shell from the service worker, cards from IndexedDB), reconnects and sees all three notes synced with their client ids, stays logged in after a reload; a stranger gets 401; Cache Storage holds only `workbox-precache-v2-*`.
- `npm run test:wrongkey` prints `503 {'status': 'error', 'db': 'error'}` opening a copy of the stack database with a wrong key.
- Outbox retry hardened for real phones: `online`, `focus`, `visibilitychange` and a 20 s retry while items are pending.

## Task Commits

1. **Task 1: Full suites + combined flow + wrong-key check** — `2f4c72c` (test)

## Files Created/Modified

- `frontend/e2e/full.spec.ts` — combined flow
- `frontend/scripts/check-wrong-key.mjs` — wrong-key check on a DB copy
- `frontend/e2e/offline.ts` — `goOnline` nudges a resume
- `frontend/src/features/inbox/queue.ts` — resilient retry
- `frontend/src/features/inbox/NoteComposer.tsx` — no unhandled rejection on an unexpected save failure
- `frontend/package.json` — `test:wrongkey`, `test` chain

## Decisions Made

- Ran the local integration with 01-04 halted at D-10 (owner's explicit request); nothing depends on the deploy.
- Offline reload shows only outbox cards (API responses are never cached, D-08).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing] Outbox did not retry without an `online` event**
- **Found during:** Task 1 (full flow after a passkey ceremony)
- **Issue:** with a CDP session attached to the page (virtual authenticator) Chromium did not dispatch `online` after `setOffline(false)`; iOS PWAs are known to miss it too.
- **Fix:** the queue also flushes on `focus`, on `visibilitychange` (visible) and every 20 s while items are pending; `goOnline` nudges with a `visibilitychange` like a phone resume.
- **Verification:** full.spec.ts and capture.spec.ts green
- **Committed in:** 2f4c72c

**2. [Rule 1 - Bug] Wrong-key check ran against the live DB and lost its WAL files**
- **Issue:** opening the stack's database with a wrong key removed `-wal`/`-shm`.
- **Fix:** the script copies the DB (with `-wal`/`-shm`) to a temp directory first.
- **Committed in:** 2f4c72c

**3. [Rule 3 - Blocking] Docker not available**
- **Fix:** `docker compose run --rm -e DB_KEY=ffff… app python -c …` replaced by the same backend command run by `scripts/check-wrong-key.mjs` on the host.
- **Committed in:** 2f4c72c

---

**Total deviations:** 3 auto-fixed (1 missing critical, 1 bug, 1 blocking)
**Impact on plan:** No scope creep.

## Issues Encountered

- `npm test` stops at the first failing stage; the Playwright summary appears at the end of the run.

## User Setup Required

Yes — the D-12 checklist (Task 2) needs the owner and a real phone:
1. iOS (Safari): open `https://<hostname>` (after the D-10 deploy, or over the local network) → Add to Home Screen → open from the home screen (full-screen) → create access → register a passkey with Face ID → log out and in with the passkey → close and reopen (still logged in).
2. Android (Chrome): install when prompted, repeat the login and session checks.
3. Offline: airplane mode → write a note → `no celular` → airplane mode off → the chip disappears and the note stays after a reload.
4. Look: Inbox, Sessões and Ajustes match Sketch 001 Variant D with no horizontal scroll.
5. Wrong password once → `Senha incorreta.`; five wrong attempts in a minute → the calm rate-limit copy.

## Next Phase Readiness

- All automated suites are green; the phase closes after the owner's real-phone check (D-12) and the VPS deploy (D-10, plan 01-04 Tasks 3–4).

---
*Phase: 01-foundation-text-capture*
*Halted at: 2026-12-23 (D-12 checkpoint, Task 2)*
