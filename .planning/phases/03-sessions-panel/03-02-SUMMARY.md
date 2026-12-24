---
phase: 03-sessions-panel
plan: 02
subsystem: ui
tags: [react, typescript, zod, vitest, testing-library, a11y, bottom-sheet, audio, blob-url, pwa]

# Dependency graph
requires:
  - phase: 02-voice-capture-transcription
    provides: "TagEditor + tagRules (capitalized, case-insensitive, 10-tag tags), useFocusTrap, the vs-root/vs-backdrop/vs-sheet bottom-sheet classes, the Phase 2 note zod schema (status literal) and the api wrapper with ApiError/UNAUTHORIZED_EVENT"
  - phase: 03-sessions-panel (plan 03-01, in parallel)
    provides: "PATCH /api/notes/{id}, GET/POST/DELETE /api/notes/{id}/connections[/candidates], GET/DELETE /api/notes/{id}/audio, DELETE /api/notes/{id} — consumed here against the written contracts with every call mocked"
provides:
  - "frontend/src/features/notes/api.ts — noteSchema (inbox shape extended with the 4-value status and appointment_id), connectionSchema, candidateSchema, STATUS_ORDER, getNote, updateNote (PATCH), deleteNote, listConnections, link, unlink, candidates, fetchAudio (Blob through the session cookie, abortable), eraseAudio"
  - "frontend/src/features/notes/useNote.ts — useNote(id) and useConnections(id) hooks (id-keyed state, stale answers dropped)"
  - "frontend/src/features/notes/NoteSheet.tsx — the Folha da Nota dialog (Sketch 003 A+C): status pill + menu, edit mode, tags, kept-audio player, inline connections, deletion with confirmation, bottom bar with the disabled Pergunta IA, raw and connect drawers"
  - "frontend/src/features/notes/{StatusMenu,AudioPlayer,ConnectionsBlock,ConnectDrawer,RawDrawer,ConfirmBlock,DrawerShell}.tsx, useDebouncedValue.ts, notes.css (tokens only), test-helpers.ts"
  - "frontend/src/i18n/pt-BR/notes.ts — every note-sheet string of the Copywriting Contract (+3 documented additions), registered as `notes` in pt-BR.ts"
affects: [03-sessions-panel, 04-pattern-radar, sessions-panel, note-sheet, caderno-search]

# Actuals (#2632) — pairs with the plan's `estimate` to calibrate future estimates.
# Same estimateTokens scale (chars/4 over the realized diff), never a harness token count.
actuals:
  tokens: 29800
  tasks: 4
  commits: 0

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Id-keyed hook state: useNote/useConnections tag their state with the note id and drop answers of a note no longer on screen instead of trusting stale closures"
    - "Nested surfaces inside one focus trap: DrawerShell/StatusMenu/ConfirmBlock handle Escape and Tab-wrap themselves and stop the key before `document`, so a single useFocusTrap serves the sheet and everything stacked on it"
    - "Stable callbacks behind plain refs written from effects (onCloseRef/busyRef/drawerRef) — useFocusTrap resets focus whenever onEscape changes identity"
    - "One request, one outcome: `run()` turns a rejected request into the PT-BR copy instead of throwing; ConfirmBlock carries the error copy next to the action"

key-files:
  created:
    - frontend/src/features/notes/NoteSheet.tsx
    - frontend/src/features/notes/api.ts
    - frontend/src/features/notes/useNote.ts
    - frontend/src/features/notes/AudioPlayer.tsx
    - frontend/src/features/notes/ConnectDrawer.tsx
    - frontend/src/features/notes/DrawerShell.tsx
    - frontend/src/features/notes/notes.css
    - frontend/src/i18n/pt-BR/notes.ts
  modified:
    - frontend/src/i18n/pt-BR.ts

key-decisions:
  - "Status code is `para_levar` (mid-run correction by the orchestrator, commit bd65b8a): notes.ts, noteStatusSchema and every fixture use it; noteSchema extends the inbox noteSchema instead of mirroring it"
  - "PATCH lives in notes/api.ts as a local patchJson with the same contract as lib/api.ts (that file has no patch and is outside this plan's files); GET/POST/DELETE go through api.*, the audio bytes through a raw fetch with credentials: 'include' and an AbortSignal"
  - "The audio mime comes from the streaming response (res.blob().type); AudioPlayer's `mime` prop is only a fallback because NoteRead carries has_audio alone"
  - "Drawers nest inside the sheet's focus trap instead of adding a second one (two document-level traps double-advance Tab; toggling the sheet's trap bounces focus to the opener)"
  - "Voltar is disabled and Escape ignored while a save or a deletion is in flight; its title says it discards unsaved edits while editing"
  - "Three strings added to notes.ts beyond the contract: playLabel (Ouvir áudio, named by the plan), backDiscardsTitle (UI spec §UI 4), unlinkFrom (accessible name of each Desvincular); load states reuse common.*"

patterns-established:
  - "Feature-local test-helpers.ts with the ./api mock factory, a note() fixture, a PATCH applier and Blob-URL stubs (same shape as voice/ui/test-helpers.ts)"
  - "CSS contract tested: a unit test asserts white-space: pre-wrap on .ns__text and no hex/rgb literal in notes.css"

requirements-completed: [AGD-02, AGD-04, AGD-05]

# Coverage metadata (#2632) — one entry per shipped deliverable.
coverage:
  - id: D1
    description: "Every note-sheet string lives in src/i18n/pt-BR/notes.ts and the module is registered as `notes`; check:i18n passes with no JSX literal"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/api.test.ts#notes strings › carry the Copywriting Contract of the note sheet"
        status: pass
      - kind: unit
        ref: "src/i18n/i18n.test.ts#has unique keys by construction and no empty values"
        status: pass
      - kind: other
        ref: "npm run check:i18n → check-i18n: ok"
        status: pass
    human_judgment: false
  - id: D2
    description: "Typed, tested client for the Phase 3 note contracts: PATCH (never raw_transcript), connections link/unlink/list, local candidates, audio Blob fetch and audio-only erase"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/notes/api.test.ts (18 tests: note, connections, kept audio, errors, strings)"
        status: pass
    human_judgment: false
  - id: D3
    description: "NoteSheet is an aria-modal dialog named Nota that traps focus, closes on Voltar/Escape (never mid-request) and returns focus to the opener"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#is a modal bottom sheet named Nota with the title, the verbatim body and the meta line"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#Voltar and Escape close the sheet, and focus returns to the opener"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#wraps Tab inside the sheet"
        status: pass
    human_judgment: false
  - id: D4
    description: "Status pill (aria-haspopup=menu) with four menuitemradio options applied at once through updateNote; Escape closes the menu and keeps focus on the pill"
    requirement: AGD-02
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#opens the status menu from the pill with the four statuses and applies Rola at once"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#Escape closes only the menu and keeps focus on the pill"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#arrow keys move through the menu and Enter applies the focused status"
        status: pass
    human_judgment: false
  - id: D5
    description: "Edit mode: two serif textareas (title ≤ 80, body ≤ 20 000, auto-grow), Salvar alterações / Cancelar, Salvando… while pending, a rejected save shows saveError and keeps the edits; the raw transcript is never editable"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#Editar shows two labeled textareas with the current values and the limits; the raw stays out"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#Salvar alterações sends title and body, shows Salvando… while pending and ignores Escape"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#a rejected save shows the alert and keeps the edits"
        status: pass
    human_judgment: false
  - id: D6
    description: "One-tap capitalized tags through the reused TagEditor, each change saved at once through updateNote(id, {tags})"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#a tag chip saves at once, capitalized, through updateNote"
        status: pass
      - kind: unit
        ref: "src/features/voice/ui/TagEditor.test.tsx (10-tag limit, unchanged reuse)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Kept audio: fetched on mount only when has_audio, played through native controls fed by a Blob URL that is revoked on unmount/note change, with an inline alertdialog to erase only the audio (the text stays)"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/notes/AudioPlayer.test.tsx (9 tests: Blob URL with the stored mime, revoke on unmount and on change, dropped late load, audioError, erase confirm/cancel/failure)"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#kept audio (C12) (2 tests)"
        status: pass
    human_judgment: false
  - id: D8
    description: "Excluir nota asks first through an alertdialog that names the kept audio when present; confirm calls deleteNote then onDeleted; cancel and a failure keep everything"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#deletion (C14) (4 tests)"
        status: pass
    human_judgment: false
  - id: D9
    description: "Connections: inline list (↔ title, date, aparece nas duas folhas, one-tap Desvincular) and the ConnectDrawer with a debounced labeled search, local candidates with their reason, Conectar in one tap and Desvincular on linked notes; both lists refresh after every change"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "src/features/notes/ConnectDrawer.test.tsx (13 tests)"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#connections and the bottom bar (C13, C15–C17) (11 tests)"
        status: pass
    human_judgment: false
  - id: D10
    description: "Bottom bar (role=toolbar) with Texto bruto (RawDrawer, mono verbatim or rawNone), Conectar and Pergunta IA disabled with the visible em breve and title Em breve (Fase 4)"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#has a toolbar with Texto bruto, Conectar and a disabled Pergunta IA with the visible em breve"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#Texto bruto opens a drawer named Transcrição bruta with the verbatim mono text; Escape closes only the drawer"
        status: pass
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#the raw drawer explains a typed note has no raw text"
        status: pass
    human_judgment: false
  - id: D11
    description: "notes.css lays out the sheet through design tokens only (0 hex/rgb literals) and keeps the body verbatim with white-space: pre-wrap; the bottom-sheet classes are imported from voice.css, not redeclared"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#notes.css (2 tests)"
        status: pass
      - kind: other
        ref: "grep -cE \"#[0-9A-Fa-f]{3,6}\\b|rgba?\\(\" src/features/notes/notes.css → 0"
        status: pass
    human_judgment: false
  - id: D12
    description: "The Folha da Nota and its drawers match Sketch 007 visually and pass axe in both themes (Claro and Cacau)"
    requirement: AGD-05
    verification:
      - kind: unit
        ref: "src/features/notes/NoteSheet.test.tsx#notes.css › keeps the body verbatim with pre-wrap and uses design tokens only"
        status: pass
    human_judgment: true
    rationale: "jsdom does not render CSS and axe/e2e run on the integrated app; the feature is not mounted anywhere until plan 03-05, so visual fidelity in both themes must be signed off there (03-05 e2e + a11y runs)."

# Metrics
duration: 39min
completed: 2026-12-24
status: complete
---

# Phase 03 · Plan 02: Note Sheet (Sketch 003 A+C) Summary

**A self-contained `features/notes` frontend feature: the Folha da Nota dialog with a four-state status menu, explicit title/body editing, one-tap capitalized tags, kept-audio playback through a revoked-after-use Blob URL and audio-only erase, bidirectional connections with the local-suggestion drawer, the raw-transcript drawer, deletion with confirmation and the visibly disabled `Pergunta IA` — all against the plan 03-01 contracts with every call mocked, 76 unit tests written first.**

## Performance

- **Duration:** 39 min
- **Started:** 2026-12-24T00:22:10Z
- **Completed:** 2026-12-24T01:01:04Z
- **Tasks:** 4 completed
- **Files modified:** 20 (19 new, 1 edited by two lines)

## Accomplishments

- `features/notes/api.ts` wraps every Phase 3 note/connection/audio contract with zod and typed errors; `updateNote` can never send `raw_transcript` (tested by key set), the audio bytes go through `credentials: 'include'` into a Blob and never near a cache.
- `NoteSheet` (C8–C15) is a full-height `aria-modal` bottom sheet reusing the voice classes and `useFocusTrap`: status applied at once, edit mode with `Salvando…` and kept edits on failure, tags through `TagEditor`, audio player with erase confirm, deletion confirm that names the kept audio, bottom bar with the disabled IA button.
- `ConnectDrawer` (C17) suggests locally with a 250 ms debounced search and shows the reason (`1 tag em comum` / `{n} tags em comum` / `trecho parecido`); link and unlink are one tap each and refresh both lists (inline block and drawer).
- `RawDrawer` (C16) shows the verbatim mono transcript or explains a typed note has none.
- 76 tests under `src/features/notes` + the 4 i18n tests pass; `check:i18n`, `tsc`, `eslint`, `prettier` are clean and `npm run build` succeeds with the components tree-shaken out (not mounted yet).

## Task Commits

None — the orchestrator commits per plan after the wave (no git-writing command was run during execution).

## Files Created/Modified

- `frontend/src/i18n/pt-BR/notes.ts` — every note-sheet string (Copywriting Contract + 3 documented additions)
- `frontend/src/i18n/pt-BR.ts` — the two-line `notes` registration (import + key)
- `frontend/src/features/notes/api.ts` — schemas (`noteSchema` extends the inbox note, `connectionSchema`, `candidateSchema`), `STATUS_ORDER`, `getNote`, `updateNote`, `deleteNote`, `listConnections`, `link`, `unlink`, `candidates`, `fetchAudio`, `eraseAudio`, local `patchJson`
- `frontend/src/features/notes/useNote.ts` — `useNote(id)` and `useConnections(id)` (id-keyed state, stale answers dropped)
- `frontend/src/features/notes/NoteSheet.tsx` — the dialog, `EditNoteForm`, bottom bar, drawers, stable Escape/close callbacks
- `frontend/src/features/notes/StatusMenu.tsx` — pill + `role="menu"` with `menuitemradio` (arrows/Home/End/Enter/Escape/Tab, blur closes)
- `frontend/src/features/notes/AudioPlayer.tsx` — Blob URL lifecycle, native `<audio controls aria-label="Ouvir áudio">`, erase confirmation
- `frontend/src/features/notes/ConnectionsBlock.tsx` — inline list with one-tap `Desvincular`
- `frontend/src/features/notes/ConnectDrawer.tsx` — search + candidates + link/unlink
- `frontend/src/features/notes/RawDrawer.tsx` — verbatim mono transcript / `rawNone`
- `frontend/src/features/notes/DrawerShell.tsx` — shared bottom-sheet wrapper for the two drawers (focus in/out, Tab wrap, Escape, backdrop)
- `frontend/src/features/notes/ConfirmBlock.tsx` — shared inline `role="alertdialog"` (safe action focused, Escape cancels, busy, error copy)
- `frontend/src/features/notes/useDebouncedValue.ts` — 250 ms debounce
- `frontend/src/features/notes/notes.css` — the inner layout (tokens only)
- `frontend/src/features/notes/test-helpers.ts` — `note()` fixture, `applyPatch`, `verbatim`, `mockNotesApi`, Blob-URL stubs
- `frontend/src/features/notes/{api,NoteSheet,AudioPlayer,ConnectDrawer}.test.tsx` — 76 tests

## Decisions Made

- `para_levar` is the status code everywhere (correction applied mid-run, see Deviations).
- The sheet's `onEscape`/`requestClose` are stable callbacks reading `onCloseRef`/`busyRef`/`drawerRef` (refs written from effects), because `useFocusTrap` re-runs its effect — and resets focus — whenever `onEscape` changes identity; a plain `useRef` is used (not a `useLatest` hook) because the React Compiler lint only recognises refs returned directly by `useRef`.
- Drawers nest inside the sheet's trap instead of stacking a second `useFocusTrap` (see Deviations).
- `candidates()` omits `q` when the search is blank, so the backend never sees an empty query.
- `useNote` exposes `merge(local)` for the audio-only erase (204 → `has_audio: false` without a refetch); load states reuse `common.loading` / `common.errors.generic` / `common.retry`.
- Glyphs (`‹`, `▾`, `↔`, `≡`, `＋`, `✦`) are `aria-hidden`, so accessible names stay exactly the contract strings (`Voltar`, `Para levar`, `Desvincular {title}`, `Texto bruto`…).

## Deviations from Plan

### Auto-fixed Issues

**1. [Correction from the orchestrator] Status code `para_levar`, not `para_lever`**
- **Found during:** Task 1 (after the first GREEN), then applied across Tasks 2–4
- **Issue:** The plan and the UI spec spelled `para_lever`; the shipped DB default, `backend/app/schemas.py`, the `0001_initial` migration, the inbox zod literal and Sketch 007 use `para_levar` (commit `bd65b8a` moved HEAD during this run: 28 occurrences of `para_levar` in code vs. 5 of `para_lever`, which were only this plan's first draft and the parallel sessions agent's files).
- **Fix:** `notes.ts` → `status: { para_levar: 'Para levar', … }`; `noteStatusSchema = z.enum(['para_levar', 'citado', 'rola', 'nao_rolar'])`; `STATUS_ORDER`; every fixture. Per the correction, `noteSchema` now `.extend()`s the inbox `noteSchema` (`{ status: noteStatusSchema, appointment_id: z.number().nullable() }`) instead of mirroring it. Display strings unchanged.
- **Files modified:** `src/i18n/pt-BR/notes.ts`, `src/features/notes/api.ts`, `src/features/notes/api.test.ts`, fixtures in the three component tests
- **Verification:** `npx vitest run src/features/notes src/i18n` → 80 passed; `grep -rn para_lever src/features/notes src/i18n/pt-BR/notes.ts` → 0

**2. [Blocking] `lib/api.ts` has no `patch`, `apiFetch`, `API_BASE` or `apiUrl`**
- **Found during:** Task 1
- **Issue:** The plan assumed those helpers; the module exports `api.get/post/delete/postForm`, `ApiError` and `UNAUTHORIZED_EVENT`, and it is outside this plan's `files_modified`.
- **Fix:** GET/POST/DELETE go through `api.*`; PATCH is a local `patchJson` in `notes/api.ts` with the same contract (cookie, `Content-Type: application/json`, 401 → `UNAUTHORIZED_EVENT`, non-OK → `ApiError(status, text)`, transport → `ApiError(0)`); the audio bytes use a raw `fetch` with `credentials: 'include'` and the same non-OK handling, as planned. A follow-up may lift `patch` into `lib/api.ts`.
- **Files modified:** `src/features/notes/api.ts`
- **Verification:** `src/features/notes/api.test.ts` (PATCH method/body/credentials, 404, 401 event on both paths, network error)

**3. [Rule: plan shape vs. contracts] `AudioPlayer`'s `mime` is optional and `fetchAudio` is abortable**
- **Found during:** Task 3
- **Issue:** `NoteRead` carries `has_audio` only — no mime — so the sheet cannot supply one; a load that resolves after unmount would create a Blob URL nobody revokes.
- **Fix:** The Blob type is the response's `Content-Type` (`res.blob().type`), the stored mime the server sends; `mime?: string` is a fallback. `fetchAudio(noteId, signal?)` takes an `AbortSignal`; the player aborts on cleanup and ignores a late answer.
- **Files modified:** `src/features/notes/api.ts`, `src/features/notes/AudioPlayer.tsx`
- **Verification:** `AudioPlayer.test.tsx#fetches the bytes on mount and plays them through a Blob URL with the stored mime`, `#uses the mime prop when the response carries no type`, `#drops a load that resolves after unmount (no leaked URL)`

**4. [Rule: no circular import] `ConfirmBlock` has its own file**
- **Found during:** Task 3 (REFACTOR)
- **Issue:** The plan asked for `ConfirmBlock` inside `NoteSheet.tsx`; `AudioPlayer` needs it too and importing from `NoteSheet` would create a cycle (`NoteSheet` → `AudioPlayer` → `NoteSheet`).
- **Fix:** `src/features/notes/ConfirmBlock.tsx`, used by the sheet (deletion) and the player (erase) with the same props (`title`, `body`, `confirmLabel`, `cancelLabel`, `busy`, `error`).
- **Files modified:** `src/features/notes/ConfirmBlock.tsx`
- **Verification:** the deletion and erase tests (focus on the safe action, Escape cancels, busy, error copy)

**5. [Rule: accessibility] Drawers nest inside the sheet's focus trap instead of a second `useFocusTrap`**
- **Found during:** Task 4
- **Issue:** Two document-level traps fight each other (Tab double-advances inside the drawer; with the drawer outside the sheet's subtree Tab from its first item goes nowhere), and toggling the sheet's trap off while a drawer is open bounces focus to the opener outside the sheet, so closing the drawer would not return focus to `Conectar`/`Texto bruto`.
- **Fix:** `DrawerShell` renders inside the sheet's ref'd element (also the correct ARIA nesting: the drawer stays inside the `aria-modal` sheet, which matters for VoiceOver) and does the trap's remaining work itself: focus its first control on mount, restore the opener's focus on close, wrap Tab at its own ends with `stopPropagation()` before the key reaches `document`, and handle Escape/backdrop. The sheet's `useFocusTrap(sheetRef, true, onEscape)` stays otherwise identical to `VoiceSheet`; its `onEscape` closes an open drawer (covers a backdrop tap that left focus nowhere).
- **Files modified:** `src/features/notes/DrawerShell.tsx`, `src/features/notes/NoteSheet.tsx`
- **Verification:** `ConnectDrawer.test.tsx#moves focus in, traps Tab, and returns focus to the opener on close`, `#closes on Escape and on the backdrop; the key never reaches the document (the sheet behind)`; `NoteSheet.test.tsx#Tab stays inside the open drawer while the sheet behind is covered`, `#Texto bruto opens a drawer … Escape closes only the drawer`, `#Conectar opens the connect drawer over the sheet; Fechar returns to the bar`
- **Note:** because of this REFACTOR, `role="dialog"` and the focus handling live in `DrawerShell.tsx`, not in `ConnectDrawer.tsx` (the plan's acceptance grep for `useFocusTrap`/`role="dialog"` in `ConnectDrawer.tsx` is satisfied by `DrawerShell.tsx`: `grep -c "role=\"dialog\"\|useFocusTrap" → 1`).

**6. [Rule: lint] Stable Escape callback via plain refs, not a `useLatest` hook**
- **Found during:** Task 2
- **Issue:** `eslint-plugin-react-hooks` (`preserve-manual-memoization`) rejects reading `.current` of a ref returned by a custom hook inside a `useCallback` (the compiler only recognises refs returned directly by `useRef`).
- **Fix:** `onCloseRef`, `busyRef`, `drawerRef` are plain `useRef`s written from effects; `requestClose`/`onEscape` are `useCallback(…, [])`.
- **Files modified:** `src/features/notes/NoteSheet.tsx`
- **Verification:** `npx eslint src/features/notes` clean; the Escape tests (`Voltar and Escape close the sheet…`, `Salvando… while pending and ignores Escape`, `nothing closes the sheet while the deletion is in flight`)

**7. [Rule: Copywriting Contract] Three string keys added to `notes.ts` (none changed)**
- **Found during:** Tasks 2–4
- **Issue:** Components needed copy the contract does not list.
- **Fix:** `playLabel: 'Ouvir áudio'` (named by the plan's Task 3 action: the `<audio>` `aria-label`), `backDiscardsTitle: 'Voltar descarta as alterações não salvas.'` (UI spec §UI 4: "`Voltar`, which discards — say so in `title`"), `unlinkFrom: 'Desvincular {title}'` (accessible name of each `Desvincular`; the visible text stays `Desvincular`). The dialog name is a visually-hidden `<h2>` `Nota` (`aria-labelledby`, C8) and the note title is an `<h3>`.
- **Files modified:** `src/i18n/pt-BR/notes.ts`
- **Verification:** `npm run check:i18n` ok; `api.test.ts#notes strings`

**8. [Tooling] stylelint is not a project dependency and has no config**
- **Found during:** Task 2 verify
- **Issue:** `npx stylelint notes.css` exits 78 ("No configuration provided"); D-11 forbids installing anything, and the plan excludes stylelint from `fails_when`.
- **Fix:** none needed — the tokens-only gate is the grep (0) plus a unit test asserting no hex/rgb literal and `white-space: pre-wrap` on `.ns__text`.
- **Verification:** `grep -cE "#[0-9A-Fa-f]{3,6}\b|rgba?\(" src/features/notes/notes.css` → 0; `NoteSheet.test.tsx#notes.css`

---

**Total deviations:** 8 auto-fixed (1 orchestrator correction, 1 blocking, 3 contract/structure, 1 lint, 1 copy, 1 tooling)
**Impact on plan:** No scope creep — every deviation keeps the plan's contracts, files and tests; `lib/api.ts`, `i18n.test.ts`, the voice feature and the other plans' files were not touched.

## Issues Encountered

- Testing Library normalizes the node text but not a string matcher, so `getByText('a\nb')` never matches a verbatim body; a `verbatim()` function matcher (`el.textContent === content`) is used for the body and the raw transcript, and the CSS rule is asserted separately (`white-space: pre-wrap`).
- A `Response` body can be consumed once; fetch mocks that answer several calls use `mockImplementation(() => new Response(...))`.
- Vitest 5's `restoreMocks` restores `vi.spyOn` spies only, so `vi.fn()`s from `vi.mock` factories keep their history — tests reset them explicitly in `beforeEach`/`afterEach`; `URL.createObjectURL`/`revokeObjectURL` are defined per test and deleted afterwards (`test-helpers.ts`).
- Two real defects were caught by the RED tests and fixed in GREEN: `Voltar` closed the sheet while a save was in flight (now disabled and guarded), and `Voltar` was not disabled during a deletion.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 03-05 can mount `NoteSheet` from the Pauta item / Caderno card: mount it to open, unmount on `onClose`/`onDeleted`, pass `existingTags` from `GET /api/tags` (`TagWithCount[]` fits `ReviewTag[]`), and `onOpenNote` to switch `noteId` in place (the sheet resets its edit/confirm/drawer state and keeps focus).
- The backend contracts consumed here are those of plan 03-01 as written (`PATCH` answers `NoteRead` with `appointment_id`, `link` answers the list with 201/200, `candidates` omits `q` when blank, audio `Content-Type` = stored mime); the integration e2e in 03-05 is the first run against the real server.
- Visual sign-off in Claro and Cacau (axe, drawers, dialogs) belongs to the 03-05 a11y run (D12).

## TDD evidence

Commands run from `frontend/` after `source env.sh`. RED = the test file(s) written first and run before any implementation; GREEN = the minimum implementation; REFACTOR = cleanup with the tests green.

### Task 1 — Strings + API module

- **RED** — `npx vitest run src/features/notes` (api.test.ts only):
  `FAIL  src/features/notes/api.test.ts [ src/features/notes/api.test.ts ]` · `Error: Failed to resolve import "./api" from "src/features/notes/api.test.ts". Does the file exist?` · `Test Files  1 failed (1)` · `Tests  no tests`
- **GREEN** — first run after `notes.ts`, `pt-BR.ts` and `api.ts`: `Tests  3 failed | 19 passed (22)` (the three: query order `?q=…&limit=6`, `URLSearchParams` encoding spaces as `+`, one queued `Response` for two calls). After fixing `candidates()` (template string, `encodeURIComponent`, `q` first) and the mock: `npx vitest run src/features/notes/api.test.ts src/i18n` → `Test Files  2 passed (2)` · `Tests  22 passed (22)` (18 in `api.test.ts` + 4 in `i18n.test.ts`).
- **REFACTOR** — `notes.ts` formatted by prettier; `noteSchema` switched to `.extend()` over the inbox schema with the `para_levar` correction; `notes/i18n tsc errors: 0`, `check-i18n: ok`, eslint ok, prettier ok.

### Task 2 — NoteSheet container + StatusMenu + edit mode + tags

- **RED** — `npx vitest run src/features/notes/NoteSheet.test.tsx`:
  `FAIL  src/features/notes/NoteSheet.test.tsx [ src/features/notes/NoteSheet.test.tsx ]` · `Error: Failed to resolve import "./NoteSheet" from "src/features/notes/NoteSheet.test.tsx". Does the file exist?` · `Test Files  1 failed (1)` · `Tests  no tests`
- **GREEN** — first run after `useNote.ts`, `StatusMenu.tsx`, `NoteSheet.tsx`, `notes.css`: `Tests  4 failed | 15 passed (19)` — failing: `is a modal bottom sheet named Nota…` (dialog renders before the note loads → test awaited the heading), `Cancelar returns to view mode…` and `Salvar alterações…` (the tag input is a textbox too → tests query by name), `a tag chip saves at once…` (mock returned `tags` as strings), plus one real defect: `Salvar alterações … ignores Escape` failed because **Voltar closed the sheet while the save was in flight** → `requestClose` guard + `disabled={saving}`. Then `Tests  19 passed (19)`.
- **REFACTOR** — `useLatest` replaced by plain refs after `react-hooks/preserve-manual-memoization` (2 errors → 0); verify: `check-i18n: ok`, `notes/i18n tsc errors: 0`, eslint ok, prettier ok, stylelint "No configuration provided" (not a project tool), `hex/rgb literal count: 0`.

### Task 3 — AudioPlayer + delete note with confirmation

- **RED** — `npx vitest run src/features/notes`:
  `FAIL  src/features/notes/AudioPlayer.test.tsx [ src/features/notes/AudioPlayer.test.tsx ]` · `Error: Failed to resolve import "./AudioPlayer" from "src/features/notes/AudioPlayer.test.tsx". Does the file exist?` · `NoteSheet.test.tsx (25 tests | 6 failed)` (`Unable to find … Áudio guardado`, `Unable to find a label with the text of: Ouvir áudio`, `… role "button" and name "Excluir nota"`) · `Test Files  2 failed | 1 passed (3)` · `Tests  6 failed | 37 passed (43)`
- **GREEN** — after `ConfirmBlock.tsx`, `AudioPlayer.tsx`, the sheet's audio and delete blocks and CSS: `Tests  1 failed | 51 passed (52)` — failing `nothing closes the sheet while the deletion is in flight` (real defect: **Voltar not disabled during a deletion**) → `disabled={saving || deleting}`; then `Test Files  3 passed (3)` · `Tests  52 passed (52)`.
- **REFACTOR** — shared `ConfirmBlock` (own file), `test-helpers.ts` factored out of both test files; two `fetchAudio.mock` typings → `vi.mocked(fetchAudio)`; verify: `check-i18n: ok`, `notes/i18n tsc errors: 0`, eslint ok, prettier ok, `hex/rgb literal count: 0`.

### Task 4 — Connections + ConnectDrawer + RawDrawer + bottom bar

- **RED** — `npx vitest run src/features/notes`:
  `FAIL  src/features/notes/ConnectDrawer.test.tsx [ src/features/notes/ConnectDrawer.test.tsx ]` · `Error: Failed to resolve import "./ConnectDrawer" from "src/features/notes/ConnectDrawer.test.tsx". Does the file exist?` · `NoteSheet.test.tsx (35 tests | 10 failed)` (`Nenhuma conexão ainda…` not found, no `role="toolbar"`, no drawer named `Transcrição bruta`) · `Test Files  2 failed | 2 passed (4)` · `Tests  10 failed | 52 passed (62)`
- **GREEN** — after `DrawerShell.tsx`, `useDebouncedValue.ts`, `RawDrawer.tsx`, `ConnectionsBlock.tsx`, `ConnectDrawer.tsx`, `useConnections`, the toolbar and drawers in the sheet, CSS: `Tests  2 failed | 73 passed (75)` (both test-side: the "no markup" check matched the title's own `<b>`, and a sync `getByText` before the suggestions resolved) → `Test Files  4 passed (4)` · `Tests  75 passed (75)`; after wiring `onOpenNote={openNote}` and its test: `Tests  76 passed (76)`.
- **REFACTOR** — drawers share `DrawerShell`; verify: `check-i18n: ok`, `notes/i18n tsc errors: 0`, eslint ok, prettier ok, `hex/rgb literal count: 0`, `disabled` count in `NoteSheet.tsx`: 6.

### Final verification (all from `frontend/`)

- `npx vitest run src/features/notes src/i18n` → `Test Files  5 passed (5)` · `Tests  80 passed (80)` (76 + 4 i18n; per file: NoteSheet 36, ConnectDrawer 13, AudioPlayer 9, api 18)
- `npm run check:i18n` → `check-i18n: ok`
- `npx tsc --noEmit` → 0 errors in `src/features/notes` / `src/i18n` (and 0 in the whole project at the end of the run)
- `npx eslint src/features/notes src/i18n` → clean
- `npx prettier --check src/features/notes src/i18n` → `All matched files use Prettier code style!`
- `grep -cE "#[0-9A-Fa-f]{3,6}\b|rgba?\(" src/features/notes/notes.css` → `0`
- `npm run build` → `✓ built in 691ms` (pre-existing chunk-size warning only); the components are tree-shaken out (`ns__bar-btn`/`createObjectURL` absent from `dist/assets/*.js`), only the shared strings resource ships.
- `npx vitest run` (whole unit suite, to be sure nothing outside the scope broke) → `Test Files  52 passed (52)` · `Tests  422 passed (422)`

---
*Phase: 03-sessions-panel*
*Completed: 2026-12-24*
