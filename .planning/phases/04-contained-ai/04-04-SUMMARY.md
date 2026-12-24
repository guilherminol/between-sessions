---
phase: 04-contained-ai
plan: 04
subsystem: ui
tags: [react, typescript, vite, vitest, testing-library, zod, useSyncExternalStore, radiogroup, roving-tabindex, a11y, tokens, agenda, themes, contained-ai, lgpd-consent]

requires:
  - phase: 03-sessions-panel/03-03
    provides: "AgendaView (the Pauta: header, commitments, the chronological item list through AgendaItemCard, EmptyState/LoadError), SessionsPage's `Pauta | Linha do tempo` radiogroup pattern (useRadioGroupKeys + radioTabIndex, .view-seg styles), the i18n/pt-BR/sessions.ts resource and check:i18n"
  - phase: 04-contained-ai/04-01
    provides: "POST /api/ai/agenda/themes answering {groups: [{title ≤ 40, note_ids}]} that partitions every current agenda item exactly once (or [] on an empty agenda), HTTP 200 {crisis: true}, 422 ai_output_refused, 503 ai_unavailable, 403 ai_consent_required"
  - phase: 04-contained-ai/04-02
    provides: "features/ai/api.ts (groupAgendaThemes() → AiOutcome<ThemesResult>, ThemesResult {groups: [{title, note_ids}]}), useAiConsent() (given, ensure()), <ConsentGate /> mounted once with no props, <CrisisBlock />, strings.ai.status.{refused,error,consentRequired}"
provides:
  - "features/sessions/themes.ts: isPartition(groups, ids) (pure: every id exactly once, nothing foreign; AIS-04) and themeCount(n) (`{n} nota` / `{n} notas`), ThemeGroup"
  - "features/sessions/ThemeGroups.tsx: <ThemeGroups groups items rolledFrom onOpenNote /> — one section[aria-label={tema}] per group with the serif h4 title + count and the same AgendaItemCard buttons as the chronological list; renders nothing for a partition that misses or duplicates an item"
  - "AgendaView (C11): the `Ordem cronológica | Por tema` segmented radiogroup (role=radiogroup, aria-label `Ordem da pauta`, roving tabindex, arrows/Home/End through useRadioGroupKeys; `Por tema` disabled until there is something to show), `✦ Agrupar por tema` (secondary button, aria-describedby hint `Só visual: nenhuma nota é alterada.`, disabled + role=alert `status.consentRequired` when given === false, disabled on an empty agenda), the flow ensure() → groupAgendaThemes() → Por tema view (aria-busy + `Agrupando…` with a constant button size), CrisisBlock in place of the groups on crisis, status.refused / status.error / themesEmpty in role=alert with the list kept, <ConsentGate /> mounted in the Pauta"
  - "sessions.css: .agenda-order (reuses .view-seg), .agenda-themes*, .theme-group* in tokens only (0 hex/rgb literals), 44 px targets on the ✦ button and the radio segments"
  - "i18n/pt-BR/sessions.ts: orderLabel, orderChrono, orderTheme, groupByTheme, grouping, groupByThemeHint, themesHint, themeCountOne, themeCountOther, themesEmpty — verbatim from the 04-UI-SPEC Copywriting Contract"
  - "Tests: ThemeGroups.test.tsx (8: 6 component + 2 isPartition) and 17 new AgendaView.test.tsx cases (consent given / missing / unknown + gate, busy, back and forth without a request, arrows, crisis, refused, error, consent on the 403 path, bad partitions, a stale grouping after a refetch, onOpenNote from the groups); frontend `npx vitest run src/features/sessions` → 101 passed (76 before), `src/features/sessions src/features/ai` → 185 passed (160 before)"
affects: [04-contained-ai/04-05]

actuals:
  tokens: 45000
  tasks: 1
  commits: 0

tech-stack:
  added: []
  patterns:
    - "Consent before the call at the feature: `const { given, ensure } = useAiConsent()`; the ✦ button is disabled with status.consentRequired when `given === false`; the tap does `if (!(await ensure())) return;` and only then the request (runAi's 403 path stays as the safety net inside api.ts)"
    - "Client-side truth check at the boundary: `isPartition(outcome.value.groups, ids)` runs when the answer arrives (a bad answer → `themesEmpty` in role=alert, the list stays) AND as derived state at render (`themed` is null when the agenda refetched into something the groups no longer describe → back to the chronological order, no effect, no setState in render)"
    - "Outcome switch per AI feature: ok → the result view; crisis → CrisisBlock in place of the result; refused/error → strings.ai.status.* in role=alert; consent → nothing more"
    - "Derived view order: `shownOrder = order === 'theme' && !themeReady ? 'chrono' : order` — the stored order is never forced back with an effect; the segmented control renders the derived value"
    - "Constant-size busy button: both labels (idle and `<verbo>…`) share one grid cell of the button, the inactive one `aria-hidden` + `visibility: hidden`, so `aria-busy` never changes the layout"
    - "Roving radiogroup with a disabled option (useRadioGroupKeys + radioTabIndex): onSelect ignores a disabled target, so the arrows never check what cannot be shown"

key-files:
  created:
    - frontend/src/features/sessions/ThemeGroups.tsx
    - frontend/src/features/sessions/ThemeGroups.test.tsx
    - frontend/src/features/sessions/themes.ts
  modified:
    - frontend/src/features/sessions/AgendaView.tsx
    - frontend/src/features/sessions/AgendaView.test.tsx
    - frontend/src/features/sessions/sessions.css
    - frontend/src/i18n/pt-BR/sessions.ts

key-decisions:
  - "The order segmented control is always visible (as in Sketch 008) with `Por tema` disabled until themes or a crisis block exist: the layout does not jump when the themes arrive, and the arrows never land on the disabled option"
  - "A crisis answer switches to the `Por tema` view and shows CrisisBlock in place of the groups (C9 only, no themesHint); the chronological order is still one tap away and coming back makes no new request"
  - "The partition check lives in two places with one helper: at the response boundary (bad answer → themesEmpty, AIS-04) and as derived render state (a grouping that no longer describes a refetched agenda is dropped back to the chronological order); ThemeGroups keeps the same check as its own guard and renders nothing on a bad partition"
  - "`Por tema` is a view over the agenda items in the chronological order they already have (para_levar first); the groups only say which item goes under which title"
  - "Group titles are the model's and need not be unique: the React key is `index:title`"
  - "`aria-hidden` (not only CSS) hides the inactive label of the busy button, so the accessible name is exactly `Agrupando…` while busy and `✦ Agrupar por tema` otherwise"

patterns-established:
  - "Every AI feature on a list surface: `useAiConsent()` + `ensure()` before the request, switch on `outcome.reason`, and validate the answer's shape against the client's own data before showing it (isPartition for the agenda)"
  - "Segmented order controls reuse `.view-seg` + useRadioGroupKeys + radioTabIndex (a disabled option is skipped by the arrows)"
  - "AI status sentences in role=alert under the triggering button; the chronological content always stays on the page"

requirements-completed: [AIS-02, AIS-04]

coverage:
  - id: D1
    description: "ThemeGroups: one region per theme with the serif title and the count, the same agenda item buttons (card = button, content = name, onOpenNote(id)), every agenda id exactly once; isPartition as a pure helper"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "frontend/src/features/sessions/ThemeGroups.test.tsx (8 tests: regions named by the theme with `3 notas` / `1 nota`, every id once in the groups' order, card-as-button + onOpenNote + `Rolou da #6`, three bad partitions render nothing; isPartition true/false over 9 cases in 2 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "AgendaView C11: chronological by default, ✦ Agrupar por tema with hint, disabled without consent (consentRequired in role=alert) and on an empty agenda, ensure() → groupAgendaThemes(), busy (aria-busy + Agrupando…), Por tema view, Ordem cronológica back with no request, arrows, CrisisBlock on crisis, status.refused/error with the list kept, themesEmpty on a bad partition, ConsentGate mounted"
    requirement: AIS-02
    verification:
      - kind: unit
        ref: "frontend/src/features/sessions/AgendaView.test.tsx#AgendaView · ✦ Agrupar por tema (Phase 4, C11) (17 tests; the 12 Phase 3 cases unchanged and green)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Tokens-only CSS (.agenda-order, .agenda-themes*, .theme-group*; 44 px targets), the sessions.ts strings and the gates (eslint, prettier, check:i18n, tsc)"
    requirement: AIS-04
    verification:
      - kind: command
        ref: "cd frontend && npx eslint src/features/sessions && npx prettier --check src/features/sessions src/i18n && npm run check:i18n; grep -cE \"#[0-9A-Fa-f]{3,6}\\b|rgba?\\(\" src/features/sessions/sessions.css → 0"
        status: pass
    human_judgment: false
  - id: D4
    description: "Both themes and the ARIA contract of the new surfaces hold on a real device (axe in Claro and Cacau, TalkBack/VoiceOver on the radiogroup, the busy button and the groups)"
    requirement: AIS-04
    verification: []
    human_judgment: true
    rationale: "Tokens-only CSS and unit-level ARIA assertions are in place; the axe run on both themes and the real-phone check belong to plan 04-05 (e2e/a11y)"

duration: 20min
completed: 2026-12-24
status: complete
---

# Phase 4: Contained AI — Plan 04-04 (Pauta: ✦ Agrupar por tema) Summary

The Pauta can now be read by short themes on demand: `✦ Agrupar por tema` goes through the consent gate, asks the backend once over the current agenda and the `Ordem cronológica | Por tema` control switches between the date order and the groups — every item appears in exactly one group or the grouping is never shown, a crisis answer shows only the CVV block, and no note, agenda or session is ever written by it (D-04, AIS-02, AIS-04).

## Performance

- **Duration:** 20 min (subagent; 2026-12-24T20:55Z → 2026-12-24T21:15Z, machine shared with the parallel 04-03 agent)
- **Tasks:** 1 (strict TDD: RED → GREEN → REFACTOR)
- **Files:** 7 (3 created, 4 modified)

## Accomplishments

- `AgendaView` (C11): the `Ordem cronológica | Por tema` segmented radiogroup (same `useRadioGroupKeys` + `radioTabIndex` pattern as `Pauta | Linha do tempo`, `Por tema` disabled until there is something to show), the `✦ Agrupar por tema` button with its hint, the view state for the groups, the crisis block, the status sentences and `<ConsentGate />` mounted where the ✦ button lives. The chronological list stays the default and is never more than one tap away; coming back makes no request and touches no note.
- `ThemeGroups`: one `section aria-label="{tema}"` per group with the serif title and `{n} nota` / `{n} notas`, reusing `AgendaItemCard` so the items are the same buttons as the chronological list (card = button, content = accessible name, `onOpenNote(id)`, `Rolou da #N` chip kept).
- `isPartition(groups, ids)` in `themes.ts`: the client-side AIS-04 check — an item left out, shown twice or foreign to the agenda makes the grouping fall back to the chronological list with `themesEmpty`; it also drops a grouping that no longer describes a refetched agenda (a note deleted in the sheet).
- Strings: the ten `sessions.ts` additions of the 04-UI-SPEC Copywriting Contract, verbatim; `✦` lives inside the literal. CSS: `.agenda-order` (reuses `.view-seg`), `.agenda-themes*`, `.theme-group*` in tokens only, 44 px targets; the busy button keeps its size through a two-label grid cell.
- Gates: `npx vitest run src/features/sessions` → **Test Files 8 passed (8) · Tests 101 passed (101)**; `src/features/sessions src/features/ai` → 12 files, **185 passed** (160 before); `eslint src/features/sessions`, `prettier --check src/features/sessions src/i18n`, `check:i18n` clean; 0 hex/rgb literals in `sessions.css`; `tsc --noEmit` 0 errors in this plan's files (2 in `features/notes/*`, plan 04-03 in flight); `npm run build` ✓ built in 988 ms. **No new package** (D-11: `04-RESEARCH.md` § 3 lists none and none was installed).

## TDD evidence (RED → GREEN → REFACTOR)

**Task 1 — ThemeGroups + order segmented control in AgendaView.**

**RED** — `npx vitest run src/features/sessions/ThemeGroups.test.tsx src/features/sessions/AgendaView.test.tsx` (`/tmp/opencode/04-04-red-task1.log`), the tests written first and nothing implemented:

```
 FAIL  src/features/sessions/ThemeGroups.test.tsx [ src/features/sessions/ThemeGroups.test.tsx ]
Error: Failed to resolve import "./ThemeGroups" from "src/features/sessions/ThemeGroups.test.tsx". Does the file exist?
 FAIL  src/features/sessions/AgendaView.test.tsx > AgendaView > AgendaView · ✦ Agrupar por tema (Phase 4, C11) > keeps the chronological list by default: …
TestingLibraryElementError: Found multiple elements with the role "button"        (the ✦ button and the radiogroup do not exist yet)
 FAIL  … > keeps Ordem cronológica checked on the arrows while there is nothing to show by theme
TestingLibraryElementError: Unable to find an accessible element with the role "radio"
 Test Files  2 failed (2)
      Tests  17 failed | 12 passed (29)
```

**GREEN** — `npx vitest run src/features/sessions src/features/ai` after `themes.ts`, `ThemeGroups.tsx`, the `AgendaView` additions, the CSS and the strings:

```
 Test Files  12 passed (12)
      Tests  185 passed (185)      (+ AgendaView 17 · ThemeGroups 8)
```

First implementation pass: `Tests 2 failed | 99 passed (101)` in `src/features/sessions` — the bad-partition cases asserted `queryByRole('region')` against a page that legitimately has regions (`Pauta`, the items block); the assertion now names the two theme regions.

**REFACTOR:** the partition check is the pure `isPartition(groups, ids)` in `themes.ts` with its own `describe` (generic over any group shape carrying `note_ids`, so literals need no cast); the radiogroup is a local `OrderSegment` component; `themeCount` sits beside `isPartition`; the status copy is one `themesMessageText` helper.

## Files Created/Modified

- `frontend/src/features/sessions/ThemeGroups.tsx` (+ `ThemeGroups.test.tsx`) — the themed rendering of the agenda items and the partition guard.
- `frontend/src/features/sessions/themes.ts` — `isPartition`, `themeCount`, `ThemeGroup` (pure helpers; `.ts` because the react-refresh lint forbids non-component exports from `.tsx`).
- `frontend/src/features/sessions/AgendaView.tsx` (+ `.test.tsx`) — the order segmented control, `✦ Agrupar por tema`, the view state, the crisis/status messages, `<ConsentGate />`; 17 new tests under `AgendaView · ✦ Agrupar por tema (Phase 4, C11)`, the Phase 3 tests untouched.
- `frontend/src/features/sessions/sessions.css` — `.view-seg__option:disabled`, `.agenda-themes*`, `.agenda-themes-view`, `.theme-group*`.
- `frontend/src/i18n/pt-BR/sessions.ts` — `orderLabel`, `orderChrono`, `orderTheme`, `groupByTheme`, `grouping`, `groupByThemeHint`, `themesHint`, `themeCountOne`, `themeCountOther`, `themesEmpty`.

## Decisions Made

- The segmented control is always visible (as in Sketch 008) with `Por tema` disabled until there is something to show; the arrows skip the disabled option.
- A crisis answer switches to `Por tema` and shows `CrisisBlock` in place of the groups (no `themesHint`); going back and forth reuses it without a request.
- `isPartition` runs at the response boundary (bad answer → `themesEmpty`) and as derived render state (a stale grouping after a refetch → back to the chronological order, no effect). `ThemeGroups` keeps it as its own guard.
- The busy button keeps its size with both labels in one grid cell; `aria-hidden` selects the accessible name.

## Deviations from Plan

1. **[Rule 3 - missing file] `themes.ts` beside `ThemeGroups.tsx`.** Found during: REFACTOR | Issue: the plan asks for a pure `isPartition` helper but lists only `.tsx` files, and the repo's `react-refresh/only-export-components` lint forbids exporting non-components from a `.tsx` | Fix: `isPartition` and `themeCount` live in `features/sessions/themes.ts`; `ThemeGroups.tsx` imports and calls it (the acceptance criterion "contains `isPartition` or calls it") | Files modified: `themes.ts` (new) | Verification: tests + eslint green.
2. **The fallback is decided in `AgendaView`, not through an `onFallback()` prop.** The plan's RED sketch said "a bad partition → `onFallback()`" inside ThemeGroups. A render-time callback would need an effect-driven state sync; instead the check runs where the answer enters (`group()`) and as derived state, and `ThemeGroups` renders nothing for a bad partition on its own (tested). The behaviour the plan's must_haves describe — chronological list kept with `themesEmpty` in `role="alert"` — is tested in `AgendaView.test.tsx`.
3. **Crisis switches to the `Por tema` view** (CrisisBlock "in place of the groups", literally) rather than leaving the button row with the block under it; the chronological order stays one tap away.
4. **Two strings-free CSS helpers beyond the plan's class list**: `.agenda-themes-view`, `.agenda-themes__label`, `.agenda-themes__error`, `.view-seg__option:disabled` — all tokens only.
5. **`tsc --noEmit` is not whole-project green**: 2 errors in `features/notes/ConnectDrawer.test.tsx` and `QuestionsDrawer.test.tsx` (plan 04-03 in flight, out of this plan's scope); 0 in `features/sessions/*` and `i18n/pt-BR/sessions.ts`.

**Total deviations:** 1 auto-fixed (Rule 3), 4 recorded as design choices inside the plan's discretion. **Impact:** none on scope — no note, agenda or session is written, no file outside the plan's list except the helper module.

## Task Commits

None in this run: the orchestrator commits per plan after the wave (hard rule of this execution — no `git add`/`commit`, no push).

---

_Phase: 04-contained-ai — Plan 04-04_
_Completed: 2026-12-24_
