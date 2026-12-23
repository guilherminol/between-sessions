---
phase: 01-foundation-text-capture
plan: 03
subsystem: ui
tags: [react19, vite-pwa, workbox, indexeddb, idb, offline-first, sketch-001-variant-d, axe, playwright]

requires:
  - phase: 01-foundation-text-capture/01-01
    provides: "basic Inbox, shell, draft/queue/idb modules, sessions/settings placeholders, i18n module"
  - phase: 01-foundation-text-capture/01-02
    provides: "RequireAuth guard, SettingsAuthPanel, clearLocalData, e2e fixtures (loggedInPage, resetStack)"
provides:
  - "Shell per Sketch 001 Variant D: serif header with pt-BR date, bottom tabs Caderno/Sessões/Ajustes with aria-current, ErrorBanner with Tentar de novo"
  - "Final Inbox: composer with Salvar nota / Salvando… / Escrever, disabled voice button, dated cards with Para levar chip or sync chip, 3-line clamp that expands, empty/loading (aria-busy)/error states"
  - "Offline-first capture: 400 ms draft autosave (whitespace drafts discarded, restored on reopen), FIFO outbox with a single in-flight request and idempotent client_id, optimistic cards, per-card no celular / sincronizando… chips, client date kept end to end"
  - "Sessões preview with the agenda count from GET /api/notes?status=para_levar&count_only=1 (static copy on failure)"
  - "Ajustes layout around the access panel + privacy placeholder"
  - "E2E: pwa.spec.ts (manifest, icons, iOS meta, SW controlling the page, precache only, /api never from the SW), capture.spec.ts (online + offline → reload served by SW → FIFO sync), a11y-shell.spec.ts (axe on /, /sessions, /settings + no horizontal scroll)"
affects: [01-05, 02-voice-capture, 03-sessions-panel]

actuals:
  tokens: 14000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns: ["NoteView view model merges server notes and outbox items by client_id in date order", "Queue emits { pending, syncing } snapshots; useNotes mirrors IndexedDB and refreshes when the outbox drains", "SaveOutcome { synced, queued } from useNotes.addNote; the page shows the calm network banner when queued", "RequireAuth renders optimistically when the status call fails offline (API still gates every read)"]

key-files:
  created:
    - frontend/src/features/shell/ErrorBanner.tsx
    - frontend/src/features/inbox/SyncIndicator.tsx
    - frontend/src/features/inbox/draft.test.ts
    - frontend/src/features/inbox/queue.test.ts
    - frontend/src/features/inbox/NoteList.test.tsx
    - frontend/src/features/inbox/SyncIndicator.test.tsx
    - frontend/src/features/shell/ErrorBanner.test.tsx
    - frontend/src/features/shell/TabBar.test.tsx
    - frontend/src/features/shell/AppHeader.test.tsx
    - frontend/src/features/sessions/SessionsPage.test.tsx
    - frontend/e2e/offline.ts
    - frontend/e2e/pwa.spec.ts
    - frontend/e2e/capture.spec.ts
    - frontend/e2e/a11y-shell.spec.ts
    - backend/tests/test_notes_idempotency.py
  modified:
    - frontend/src/features/shell/shell.css
    - frontend/src/features/inbox/NoteComposer.tsx
    - frontend/src/features/inbox/NoteList.tsx
    - frontend/src/features/inbox/NoteCard.tsx
    - frontend/src/features/inbox/useNotes.ts
    - frontend/src/features/inbox/queue.ts
    - frontend/src/features/inbox/idb.ts
    - frontend/src/features/inbox/api.ts
    - frontend/src/features/inbox/inbox.css
    - frontend/src/features/sessions/SessionsPage.tsx
    - frontend/src/features/settings/SettingsPage.tsx
    - frontend/src/i18n/pt-BR/common.ts
    - frontend/src/i18n/pt-BR/shell.ts
    - frontend/src/i18n/pt-BR/inbox.ts
    - frontend/src/i18n/pt-BR/sessions.ts
    - backend/app/notes/router.py
    - backend/app/notes/service.py

key-decisions:
  - "`Escrever` expands/focuses the textarea (aria-expanded); the prompt stays over an always-visible borderless textarea, as the must-have truth states"
  - "`occurred_at` sanity window: not before 2000 and not more than one year ahead → 422; client date otherwise kept exactly"
  - "Offline reload: RequireAuth no longer redirects when the status call fails (network) — the shell renders from IndexedDB and the API keeps failing closed"
  - "Queue tests run offline by default (enqueue never auto-flushes) so FIFO/mutex behaviour is deterministic"
  - "Draft tests fake only setTimeout/clearTimeout/Date because fake-indexeddb schedules with setImmediate"

patterns-established:
  - "Cards: NoteView { key, clientId, title, body, occurredAt, status, sync } with sync = synced | local | syncing"
  - "Component CSS uses tokens only (grep for palette hex prints 0 on every feature stylesheet)"
  - "E2E helpers: goOffline/goOnline (context.setOffline + navigator.onLine), waitForSynced (no .tag-sync left)"
  - "Rate/status: 201 on first creation, 200 on a repeated client_id (fastapi constants status.HTTP_201_CREATED / HTTP_200_OK)"

requirements-completed: [CAP-02, PLT-01, PLT-02, PLT-03]

coverage:
  - id: D1
    description: "Shell, Inbox cards, Sessões preview and Ajustes layout per Sketch 001 Variant D with every string from the PT-BR module"
    requirement: PLT-03
    verification:
      - kind: unit
        ref: "frontend/src/features/shell/*.test.tsx, NoteList.test.tsx, SyncIndicator.test.tsx, SessionsPage.test.tsx, node scripts/check-i18n.mjs"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/a11y-shell.spec.ts (axe + no horizontal scroll on /, /sessions, /settings)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Composer states: Salvar nota disabled until non-whitespace, Salvando… in flight, text kept on failure, draft restored, whitespace draft discarded"
    requirement: CAP-02
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/NoteComposer.test.tsx (4 tests), draft.test.ts (4 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Offline capture → outbox → FIFO idempotent sync with client date kept; no celular / sincronizando… chips"
    requirement: CAP-02
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/queue.test.ts (6 tests), backend/tests/test_notes_idempotency.py (4 tests)"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/capture.spec.ts#offline capture (setOffline, reload served by SW, sync on online)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Installable PWA: manifest, icons, iOS meta, service worker controls the page, only Workbox precache in Cache Storage, /api never served by the SW"
    requirement: PLT-01
    verification:
      - kind: e2e
        ref: "frontend/e2e/pwa.spec.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Typed PT-BR resource with unique, non-empty keys; no user-facing literal in components"
    requirement: PLT-02
    verification:
      - kind: unit
        ref: "frontend/src/i18n/i18n.test.ts + scripts/check-i18n.mjs"
        status: pass
    human_judgment: false
  - id: D6
    description: "Install prompt, full-screen mode and real cellular reconnection on iOS/Android"
    requirement: PLT-01
    verification: []
    human_judgment: true
    rationale: "OS behavior (Pitfall 6) — end-of-phase real-phone check (D-12)."
  - id: D7
    description: "Visual fidelity to Sketch 001 Variant D on a real screen (warm paper, serif titles, Castanho buttons, calm spacing)"
    requirement: PLT-03
    verification: []
    human_judgment: true
    rationale: "jsdom/axe cannot judge aesthetics; a 390×844 screenshot matched the sketch, the owner confirms on the phone."

duration: 48min
completed: 2026-12-23
status: complete
---

# Phase 1: Foundation & Text Capture — Plan 01-03 Summary

**Shell of Sketch 001 Variant D with offline-first text capture: dated cards with sync chips, draft autosave and a FIFO idempotent outbox, Sessões preview with the agenda count, installable PWA whose service worker never touches /api — proven offline → reload → sync in Chromium**

## Performance

- **Duration:** 48 min
- **Started:** 2026-12-23T13:20:00Z
- **Completed:** 2026-12-23T14:08:00Z
- **Tasks:** 3
- **Files modified:** 40

## Accomplishments

- 58 unit tests green (24 new), `check:i18n` ok, lint/format/typecheck clean; 11 e2e green (6 new incl. 3 a11y); backend 57 tests (5 new).
- Offline flow proven end to end: two notes written with the network cut appear at once with `no celular`, survive a hard reload served by the service worker, and sync in order with their client dates when the connection returns.
- PWA proven: manifest (Entre Sessões, pt-BR, standalone, Castanho), every icon 200, `apple-mobile-web-app-capable`, SW controls the page, Cache Storage holds only the Workbox precache, `/api/health` and `/api/notes` never come from the SW.

## Task Commits

1. **Task 1: Shell, Inbox cards, Sessões preview, strings** — `276add0` (feat)
2. **Task 2: Offline-first capture + idempotency** — `501fa51` (feat)
3. **Task 3: PWA / offline / a11y e2e** — `f90026b` (test)

## Files Created/Modified

- `frontend/src/features/shell/ErrorBanner.tsx`, `error-banner.css`, `shell.css` (shared `.ed-type`) — calm alert + shell styles
- `frontend/src/features/inbox/NoteComposer.tsx`, `NoteList.tsx`, `NoteCard.tsx`, `SyncIndicator.tsx`, `useNotes.ts`, `queue.ts`, `idb.ts`, `api.ts`, `inbox.css` — final Inbox
- `frontend/src/features/sessions/SessionsPage.tsx`, `settings/SettingsPage.tsx` — tabs
- `frontend/src/i18n/pt-BR/common.ts`, `shell.ts`, `inbox.ts`, `sessions.ts` — copy from the Copywriting Contract
- `frontend/e2e/offline.ts`, `pwa.spec.ts`, `capture.spec.ts`, `a11y-shell.spec.ts` — specs
- `backend/app/notes/router.py` (`count_only`), `service.py` (occurred_at sanity window), `tests/test_notes_idempotency.py`

## Decisions Made

- `Escrever` expands and focuses the textarea; the prompt always sits over the field.
- A failed status call (offline) no longer redirects to /login: the shell renders from IndexedDB and the API keeps failing closed.
- Queue unit tests run with `navigator.onLine = false` so enqueue never auto-flushes.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Offline reload redirected to the login screen**
- **Found during:** Task 3 (capture e2e)
- **Issue:** RequireAuth redirected on any status failure, so a reload served by the service worker left the Inbox.
- **Fix:** redirect only when the status answers "not authenticated"; on a network failure render optimistically (unit test updated).
- **Committed in:** f90026b

**2. [Rule 2 - Missing] Calm banner while offline**
- **Issue:** with `navigator.onLine === false` nothing failed, so the UI-SPEC network banner never appeared.
- **Fix:** `useNotes.addNote` returns `{ synced, queued }`; the page shows the network banner when the note stays queued.
- **Committed in:** f90026b

**3. [Rule 1 - Bug] Test infrastructure**
- **Fix:** draft tests fake only `setTimeout/clearTimeout/Date` (fake-indexeddb needs `setImmediate`); `closeLocalDB()` and `resetQueueForTests()` isolate IndexedDB and the queue between tests; the `status` query param renamed to `status_filter` (it shadowed FastAPI's `status` module).
- **Committed in:** 276add0, 501fa51

**4. [Rule 3 - Blocking] Plan greps vs idiomatic code**
- **Issue:** the plan greps `status_code=201/200`; the code uses `status.HTTP_201_CREATED` / `status.HTTP_200_OK`.
- **Fix:** kept the idiomatic constants; behaviour proven by `test_notes_idempotency.py` (201 then 200).

---

**Total deviations:** 4 auto-fixed (2 bugs, 1 missing, 1 blocking)
**Impact on plan:** No scope creep.

## Issues Encountered

- `npm test` prints the unit summary first; the Playwright summary appears at the end of the run (11 passed).

## User Setup Required

None.

## Next Phase Readiness

- The Inbox, Sessões and Ajustes are the surfaces the owner will check on the phone (D-12); Phase 2 can enable the positioned voice button.

---
*Phase: 01-foundation-text-capture*
*Completed: 2026-12-23*
