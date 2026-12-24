---
phase: 03-sessions-panel
plan: 04
subsystem: ui
tags: [react, typescript, vitest, testing-library, debounce, search, fts5, pwa, a11y, i18n]

# Dependency graph
requires:
  - phase: 03-sessions-panel
    provides: "Plan 03-01 contract: GET /api/notes?q=&tag=&status= (FTS5, diacritic-insensitive, ranked) and GET /api/tags most-used-first; mocked on this side while the backend is written in parallel"
  - phase: 02-voice-capture-transcription
    provides: "normalizeTag/displayTag (tagRules), TagWithCount shape of GET /api/tags, the outbox queue and idb stores the Caderno already merges"
provides:
  - "features/inbox/api.ts: listNotes({q, tag}) building ?q=&tag= (URLSearchParams, server limits mirrored), listTags(), noteSchema widened to the Phase 3 status vocabulary"
  - "features/inbox/useDebouncedValue.ts: useDebouncedValue(value, ms, isEqual?) — fake-timer friendly, nothing delayed on mount"
  - "features/inbox/useNotes.ts: useNotes({q, tag}) — 250 ms debounced server search, searching/filtered flags, matchesFilter() and mergeNotes() keeping queued (offline) cards findable"
  - "features/inbox/NoteFilterBar.tsx: C6 search landmark + tag chips (max 12, aria-pressed, Limpar) with its own test"
  - "NoteList filtered/searching props with the 'no results' empty state; inbox.css .search/.chips/.chip rules (tokens only); the six inbox.ts strings of the Copywriting Contract"
affects: [03-sessions-panel, 03-05, note-sheet, sessions, timeline, caderno-search]

# Actuals (#2632) — pairs with the plan's `estimate` to calibrate future estimates.
# Same estimateTokens scale (chars/4 over the realized diff), never a harness token count.
actuals:
  tokens: 14279
  tasks: 2
  commits: 0

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Derived request state: `searching` is computed from 'params of the last settled request' instead of being set inside an effect body (react-hooks/set-state-in-effect is an error in this repo)"
    - "Refs are written only from effects (react-hooks/refs): `refresh` reads the latest filter through a ref updated in an effect, so it keeps a stable identity and the outbox mirror subscribes once"
    - "Debounce with value equality: multi-field values pass an `isEqual` so a filter typed and erased inside the window is not a change"
    - "Fake timers for the debounce only: `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })` so React's scheduler and fake-indexeddb (setImmediate) keep working"
    - "Chips: role=group labelled 'Filtrar por tag' only when chips exist; a 44 px vertical hit area via ::after without changing the sketch's 30 px chip"

key-files:
  created:
    - frontend/src/features/inbox/useDebouncedValue.ts
    - frontend/src/features/inbox/useDebouncedValue.test.ts
    - frontend/src/features/inbox/NoteFilterBar.tsx
    - frontend/src/features/inbox/NoteFilterBar.test.tsx
    - frontend/src/features/inbox/api.test.ts
    - frontend/src/features/inbox/InboxPage.search.test.tsx
  modified:
    - frontend/src/features/inbox/api.ts
    - frontend/src/features/inbox/useNotes.ts
    - frontend/src/features/inbox/useNotes.test.ts
    - frontend/src/features/inbox/NoteList.tsx
    - frontend/src/features/inbox/NoteList.test.tsx
    - frontend/src/features/inbox/InboxPage.tsx
    - frontend/src/features/inbox/inbox.css
    - frontend/src/i18n/pt-BR/inbox.ts

key-decisions:
  - "The whole {q, tag} pair is debounced as one value (250 ms) with value equality: identical params never refetch, and a query typed and erased inside the window never reaches the server"
  - "searching is derived (settled params !== current params), never set from an effect; the first load keeps meaning loading (settled === null), so Phase 1 behaviour is unchanged"
  - "Queued (offline) cards are matched locally the moment the debounced filter changes — while the server search is still running — with a diacritic-folded, case-insensitive, AND-of-tokens substring match; it is a superset of the server's FTS5 prefix match, so an offline note is never hidden by the server search (D-07 adjacency)"
  - "The merged list stays in date order (Phase 1 semantics) even when the server answers by FTS5 rank: the Caderno is a dated journal, relevance ordering belongs to the Connect drawer"
  - "refresh() keeps the active filter and discards answers for a filter the patient already left; it has a stable identity so the outbox mirror does not re-subscribe on every keystroke"
  - "One GET /api/tags per mount: InboxPage now reads tags from the inbox api module for both the filter chips and the voice sheet's existingTags (the voice api import of listTags is dropped from the page)"
  - "Search bar is always rendered; the chips row appears when the owner has at least one tag or a filter is active (then it carries Limpar alone, without a 'Filtrar por tag' group)"
  - "Limpar shows only while a query or a tag is active and resets both"
  - "Stale cards stay on screen with aria-busy while a search is in flight (calm: no blank list); the 'no results' copy only appears when the settled filter has an active query/tag (AGD-03 boundary)"
  - "listNotes mirrors the server limits (q ≤ 200, tag ≤ 40 code points) and treats blank values as absent, so a long paste never becomes a 422"
  - "Chips are sorted by usage_count client-side and cut to 12 (most used first), labelled through displayTag (capital first letter, D-16)"

patterns-established:
  - "Local twin of a server search: matchesFilter(card, q, tag) is pure and unit-tested; the merge lives in one mergeNotes(server, outbox, syncing, filter) function"
  - "Page-level debounce tests mount with real timers, then switch to fake setTimeout only for the debounce window and drive input with fireEvent (Testing Library's asyncWrapper hangs under vitest fake timers for awaited user-event calls)"

requirements-completed: [AGD-03, AGD-04]

# Coverage metadata (#1602) — one entry per shipped deliverable.
coverage:
  - id: D1
    description: "listNotes({q, tag}) builds GET /api/notes?q=&tag= (URL-encoded, blank = absent, server limits mirrored) and listTags() reads GET /api/tags with usage counts; the note schema accepts the four Phase 3 statuses"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/inbox/api.test.ts#listNotes (GET /api/notes?q=&tag=, plan 03-01 contract) — 8 tests against a stubbed fetch"
        status: pass
      - kind: unit
        ref: "src/features/inbox/api.test.ts#listTags (GET /api/tags, feeds the filter chips) — 2 tests"
        status: pass
    human_judgment: false
  - id: D2
    description: "useNotes({q, tag}) debounces the search 250 ms, calls listNotes with the params, exposes searching/filtered, never refetches for unchanged params, keeps queued offline cards findable through matchesFilter/mergeNotes, and refresh keeps the active filter"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/inbox/useNotes.test.ts#useNotes search (Phase 3, D-07: server-side FTS5 debounced, queued cards matched locally) — 9 hook tests with fake timers and a seeded outbox"
        status: pass
      - kind: unit
        ref: "src/features/inbox/useNotes.test.ts#matchesFilter (3) and #mergeNotes (2)"
        status: pass
      - kind: unit
        ref: "src/features/inbox/useDebouncedValue.test.ts — 9 tests (initial value at once, delay, intermediate values dropped, cancel, isEqual, unmount)"
        status: pass
    human_judgment: false
  - id: D3
    description: "InboxPage renders, between the composer and the list, the role=search bar (Buscar nas notas, input type=search) and the tag chips (Filtrar por tag, max 12, aria-pressed, Limpar) fed by listTags; typing calls listNotes({q}) only after 250 ms, a chip press adds the tag, Limpar resets both, the list is aria-busy while searching; the query lives in component state only"
    requirement: AGD-03
    verification:
      - kind: unit
        ref: "src/features/inbox/InboxPage.search.test.tsx#InboxPage search bar and tag chips (C6, D-07) — 7 page tests with a fake server that filters like plan 03-01"
        status: pass
      - kind: unit
        ref: "src/features/inbox/NoteFilterBar.test.tsx#NoteFilterBar (C6: search bar + tag chips) — 9 component tests (real user-event clicks)"
        status: pass
    human_judgment: false
  - id: D4
    description: "NoteList shows noResultsTitle/noResultsBody when the merged list is empty while a query or tag filter is active; the Phase 1 empty state stays when nothing is filtered; cards stay on screen (aria-busy) while a search is in flight"
    requirement: AGD-03
    verification:
      - kind: unit
        ref: "src/features/inbox/NoteList.test.tsx#NoteList with a search filter (Phase 3, D-07) — 5 tests, incl. the AGD-03 boundary"
        status: pass
    human_judgment: false
  - id: D5
    description: "inbox.css gains .search/.chips/.chip/.chip--on (copied from Sketch 007, tokens only, zero hex/rgb literals) and inbox.ts the six strings of the Copywriting Contract; check:i18n, eslint, prettier and the build pass"
    requirement: AGD-03
    verification:
      - kind: unit
        ref: "grep -cE \"#[0-9A-Fa-f]{3,6}\\b|rgba?\\(\" src/features/inbox/inbox.css → 0; npm run check:i18n → ok; npx eslint src/features/inbox → 0; npx prettier --check src/features/inbox → clean; npm run build → built in 3.22s"
        status: pass
    human_judgment: false

# Metrics
duration: 22min
completed: 2026-12-24
status: complete
---

# Phase 03 (Sessões): Plan 04 — Caderno search and tag filter Summary

**Server-side FTS5 search (`GET /api/notes?q=&tag=`) in the Caderno, debounced 250 ms, with offline outbox cards still matched locally, a "no results" empty state and the C6 search bar + tag chips (tokens only)**

## Performance

- **Duration:** 22 min (00:25 → 00:48 UTC, 2026-12-24; the box was shared with the parallel plans of wave 1)
- **Started:** 2026-12-24T00:25:40Z
- **Completed:** 2026-12-24T00:48:08Z
- **Tasks:** 2
- **Files modified:** 8 modified, 6 created (all inside the plan's `files_modified`)

## Accomplishments
- `listNotes({q, tag})` / `listTags()` against mocked fetch, mirroring plan 03-01's limits; the note schema now accepts every Phase 3 status
- `useNotes({q, tag})`: one 250 ms debounce for the pair (value equality), `searching` derived from settled params, `refresh` stable and filter-aware, queued cards matched locally by a pure `matchesFilter` inside one `mergeNotes`
- `NoteFilterBar` (C6) + `NoteList` "no results" state wired in `InboxPage`, strings in `inbox.ts`, sketch CSS in `inbox.css`
- Every Phase 1–2 inbox test (capture, offline queue, voice flow, draft, idb) still green: 12 files / 90 tests

## TDD evidence

Baseline before any change (Task 1 RED): `npx vitest run src/features/inbox` → **8 files, 36 passed**.

### Task 1 — listNotes params + listTags + debounced useNotes({q, tag}) with local outbox matching

**RED** (`npx vitest run src/features/inbox/useNotes.test.ts src/features/inbox/api.test.ts src/features/inbox/useDebouncedValue.test.ts`, 00:29 UTC), after the test helpers themselves were fixed (a fixture that carried the planning docs' `para_lever` typo instead of the canonical `para_levar`, and an idb `addAll` that does not exist) so that every failure is the missing feature:

```
❯ src/features/inbox/useNotes.test.ts (17 tests | 13 failed)
❯ src/features/inbox/api.test.ts (10 tests | 7 failed)
❯ src/features/inbox/useDebouncedValue.test.ts (0 test)
Error: Failed to resolve import "./useDebouncedValue" from "src/features/inbox/useDebouncedValue.test.ts". Does the file exist?
⎯⎯⎯ Failed Tests 20 ⎯⎯⎯
AssertionError: expected '/api/notes' to be '/api/notes?q=certeza'
TypeError: listTags is not a function
AssertionError: expected { notes: [], loading: false, …(3) } to match object { searching: false, …(2) }
"message": "Invalid input: expected \"para_levar\""        ← noteSchema refusing citado/rola/nao_rolar
```

**GREEN** (same command): `Test Files 3 passed (3) · Tests 36 passed (36)` (plan gate ≥ 20).

**REFACTOR:** `matchesFilter` pure and exported, the merge in one `mergeNotes`, `searching`/`loading` derived from `settledFor`, stable `refresh` through an effect-written ref. A second small RED→GREEN inside the refactor: the "typed and erased inside the window" assertion failed (`expected "vi.fn()" to be called 3 times, but got 4 times`) because the memoized `{q, tag}` object changes identity when `q` passes through another value; RED for `isEqual` (`expected 1 to be +0`), then `useDebouncedValue(value, ms, isEqual?)` → `Tests 36 passed`.

**Verify:** `npx vitest run src/features/inbox` → **10 files, 69 passed**; `npx eslint src/features/inbox` → 0; `npx prettier --check src/features/inbox` → clean; `npx tsc --noEmit` → 0 errors in `features/inbox` (whole-project exit 2 came from the parallel `features/sessions` / `features/notes` tests, see Issues).

### Task 2 — Search bar + tag chips in InboxPage, "no results" empty state in NoteList, strings

**RED** (`npx vitest run src/features/inbox/InboxPage.search.test.tsx src/features/inbox/NoteList.test.tsx src/features/inbox/NoteFilterBar.test.tsx`, 00:37 UTC):

```
❯ src/features/inbox/InboxPage.search.test.tsx (7 tests | 7 failed)
❯ src/features/inbox/NoteList.test.tsx (12 tests | 4 failed)
❯ src/features/inbox/NoteFilterBar.test.tsx (0 test)
Error: Failed to resolve import "./NoteFilterBar" from "src/features/inbox/NoteFilterBar.test.tsx". Does the file exist?
⎯⎯⎯ Failed Tests 11 ⎯⎯⎯
TestingLibraryElementError: Unable to find role="searchbox"
Error: It looks like undefined was passed instead of a matcher.   ← strings.inbox.noResultsTitle did not exist yet
```

**GREEN** (same command): `Test Files 3 passed (3) · Tests 28 passed (28)`.

**REFACTOR:** the bar lives in `NoteFilterBar.tsx` (its test was written at RED time); the conditional `role`/`aria-label` spread became an explicit branch; `fireEvent.click` replaced an awaited `user-event` click that hangs under vitest fake timers (see Deviations 4).

**Verify:** `npx vitest run src/features/inbox` → **12 files, 90 passed** (gate ≥ 45); `npm run check:i18n` → `check-i18n: ok`; `npx eslint src/features/inbox` → 0; `npx prettier --check src/features/inbox` → "All matched files use Prettier code style!"; `grep -cE "#[0-9A-Fa-f]{3,6}\b|rgba?\(" src/features/inbox/inbox.css` → **0**; `npm run build` → "✓ built in 3.22s"; `npx tsc --noEmit` → 0 errors in `features/inbox`.

## Task Commits

None — per the wave-1 instruction the orchestrator commits each plan after the wave. No git write command was run by this executor.

## Files Created/Modified
- `frontend/src/features/inbox/api.ts` — `ListNotesParams`, `notesQuery()` (URLSearchParams, limits), `listNotes(params)`, `tagWithCountSchema`, `listTags()`, `noteStatusSchema` widening `noteSchema.status`
- `frontend/src/features/inbox/api.test.ts` — new: 10 tests against a stubbed `fetch`
- `frontend/src/features/inbox/useDebouncedValue.ts` — new: `useDebouncedValue(value, ms, isEqual?)`
- `frontend/src/features/inbox/useDebouncedValue.test.ts` — new: 9 fake-timer tests
- `frontend/src/features/inbox/useNotes.ts` — `UseNotesParams`, `NoteFilter`, `toListParams`, `hasFilter`, `matchesFilter`, `mergeNotes`, `SEARCH_DEBOUNCE_MS`; `useNotes({q, tag})` with `searching`/`filtered`; `NoteView.status: NoteStatus`
- `frontend/src/features/inbox/useNotes.test.ts` — hooks hoisted to the file level; +14 search/filter tests, 3 `matchesFilter`, 2 `mergeNotes`
- `frontend/src/features/inbox/NoteFilterBar.tsx` — new: C6 search landmark + chips + Limpar
- `frontend/src/features/inbox/NoteFilterBar.test.tsx` — new: 9 tests
- `frontend/src/features/inbox/NoteList.tsx` — optional `filtered` / `searching` props
- `frontend/src/features/inbox/NoteList.test.tsx` — +5 tests
- `frontend/src/features/inbox/InboxPage.tsx` — `query`/`tag` state, `useNotes({q, tag})`, `<NoteFilterBar>` between the recovery banner and the list, tags from the inbox `listTags`
- `frontend/src/features/inbox/InboxPage.search.test.tsx` — new: 7 page tests with a fake server
- `frontend/src/features/inbox/inbox.css` — `.note-filter`, `.search`, `.chips`, `.chip`, `.chip--on`, `.chips__clear` (tokens only)
- `frontend/src/i18n/pt-BR/inbox.ts` — `searchLabel`, `searchPlaceholder`, `filterLabel`, `clearFilter`, `noResultsTitle`, `noResultsBody`

## Decisions Made
- See `key-decisions` in the frontmatter. The two that shape the UX most: the merged list keeps date order (not FTS5 rank) and the chips row hides entirely when the owner has no tag and nothing is typed — the search bar itself is always there.

## Deviations from Plan

### Auto-fixed Issues

**1. [Contract correctness — blocking] `noteSchema.status` widened to the Phase 3 vocabulary**
- **Found during:** Task 1 (GREEN), while writing the mocked-fetch tests
- **Issue:** `noteSchema.status` was still the Phase 1 literal `z.literal('para_levar')` while plan 03-01's contract returns `citado`/`rola`/`nao_rolar` once a session is closed; the list (and therefore the search built on it) would throw a ZodError on the first triaged note
- **Fix:** `noteStatusSchema = z.enum(['para_levar','citado','rola','nao_rolar'])`, `NoteView.status: NoteStatus`; RED first (`Invalid input: expected "para_levar"` on `citado`/`rola`/`nao_rolar`), then GREEN
- **Files modified:** `frontend/src/features/inbox/api.ts`, `frontend/src/features/inbox/api.test.ts`, `frontend/src/features/inbox/useNotes.ts`
- **Verification:** `api.test.ts#parses the Phase 3 status vocabulary…` passes
- **Committed in:** (orchestrator's plan commit)

**2. [Signature — additive] `useDebouncedValue(value, ms, isEqual?)`**
- **Found during:** Task 1 (REFACTOR)
- **Issue:** with identity comparison, a query typed and erased inside the 250 ms window refetched the unfiltered list (the memoized `{q, tag}` object gets a fresh identity when `q` passes through another value), violating "does not refetch when the params are unchanged"
- **Fix:** optional third parameter `isEqual` (default `Object.is`); `useNotes` passes `sameFilter`
- **Files modified:** `frontend/src/features/inbox/useDebouncedValue.ts`, `useDebouncedValue.test.ts`, `useNotes.ts`
- **Verification:** `useDebouncedValue.test.ts#with isEqual…` and `useNotes.test.ts#does not refetch when the params are unchanged…` pass

**3. [Sequencing] `NoteFilterBar` written in GREEN with its test at RED**
- **Found during:** Task 2
- **Issue:** the plan introduces `NoteFilterBar.tsx` in its REFACTOR step; its test was written at RED time together with the page test, so the extraction was covered from the start instead of being built inline first
- **Fix:** none needed — same end state, one less throwaway inline implementation
- **Files modified:** `NoteFilterBar.tsx`, `NoteFilterBar.test.tsx`
- **Verification:** 9 component tests + 7 page tests pass

**4. [Test technique] `fireEvent.click` for the chips in the page test**
- **Found during:** Task 2 (GREEN): the chip test timed out (`TestTimeoutError: Test timed out in 5000ms`)
- **Issue:** Testing Library's `asyncWrapper` awaits a `setTimeout(0)` after every awaited `user-event` call and only advances it when *jest* fake timers are detected — under vitest's faked `setTimeout` it never resolves
- **Fix:** the page test drives chips with synchronous `fireEvent.click`; real `user-event` pointer clicks (with real timers) are covered in `NoteFilterBar.test.tsx`
- **Files modified:** `InboxPage.search.test.tsx`
- **Verification:** 28/28 in the three Task 2 files

**5. [Documentation typo] The planning docs' `para_lever` is `para_levar` in code**
- **Found during:** Task 1 RED — the docs' spelling had leaked into one test fixture and one code comment of mine; the canonical code (`api.ts`, `useNotes.ts`, the backend) is `para_levar`, per the correction received mid-run
- **Fix:** fixtures and comments use `para_levar`; the status literal and the display strings are unchanged (0 occurrences of the typo spelling under `features/inbox/`)

---

**Total deviations:** 5 (1 blocking contract fix, 1 additive signature, 1 sequencing, 1 test technique, 1 typo cleanup)
**Impact on plan:** No scope creep; the schema widening is required for the search to work against the backend plan 03-01 is shipping in the same wave.

## Issues Encountered
- **Whole-project `npx tsc --noEmit` exits 2** at the end of this run — only `src/features/sessions/PostSessionFlow.test.tsx` and `src/features/sessions/SessionsPage.test.tsx` (plan 03-03, still being edited in parallel). Zero errors in `features/inbox` or `pt-BR/inbox.ts`; `npm run build` passes regardless (esbuild does not type-check). The project-wide gate should be re-run after the wave.
- **`InboxPage.voice.test.tsx` flaked by timeout under parallel load** in one full run (2 tests: a 4 s `waitFor` on `attachAudio`, a 1 s `findByText` on the recovery banner). Re-run alone: 4/4; the final two full runs: 90/90 and 90/90. Not a regression.
- **`InboxPage.voice.test.tsx` still mocks `voiceApi.listTags`**, which the page no longer calls (it reads tags from the inbox api). Harmless — the mock is simply unused, and the voice-api mock spreads the real module. Plan 03-05 owns that file and may prune the mock.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 03-05 can wire the note sheet on the Caderno cards; `NoteList`/`InboxPage` gained only optional props (`filtered`, `searching`) and the `NoteFilterBar` slot, so the card→button change does not collide with this plan
- Visual verification in both themes (axe, Claro and Cacau) of the new `.search`/`.chips`/`.chip` surfaces belongs to the 03-05 e2e pass, as planned
- The timeline (`03-03`) mirrors the same `.search`/`.chips`/`.chip` class names from Sketch 007 in `sessions.css`; the two copies are intentional (features never import each other's CSS)

---
*Phase: 03-sessions-panel*
*Completed: 2026-12-24*
