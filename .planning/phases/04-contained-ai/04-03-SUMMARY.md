---
phase: 04-contained-ai
plan: 03
subsystem: ui
tags: [react, typescript, vite, vitest, testing-library, zod, focus-trap, role-alertdialog, role-region, tokens, contained-ai]

requires:
  - phase: 04-contained-ai/04-02
    provides: "features/ai/api.ts (organizeText, suggestTags, suggestConnections, localPatterns, synthesizePattern, askQuestions, runAi, providerName), useAiConsent() (given, ensure, status), <ConsentGate /> (store-driven), <CrisisBlock />, strings.ai.status"
  - phase: 04-contained-ai/04-01
    provides: "POST /api/ai/notes/{id}/{organize,tags,connections,patterns,questions}, GET /api/ai/notes/{id}/patterns, the crisis shape, NoteRead.ai_questions/ai_questions_at"
  - phase: 03-sessions-panel/03-02
    provides: "NoteSheet, ConnectDrawer, DrawerShell, useNote/useConnections, TagEditor + tagRules, notes.css/notes.ts, the Phase 3 PATCH /api/notes/{id} as the only writer of body/tags"
provides:
  - "features/notes/useAiAction.ts: useAiAction<T>() → {state, run(request), reset}; run = consent door (ensure) → request → outcome state idle|busy|done|crisis|refused|error (a `consent` answer → idle); NeedsConsent {given: boolean | null}; generation counter drops stale answers"
  - "features/notes/AiActionStatus.tsx: <AiActionStatus state children> (crisis → CrisisBlock, refused/error → role=alert copy, done → children) and <ConsentRequiredHint given> (role=alert hint when given === false)"
  - "features/notes/AiActions.tsx (C3): the ✦ row under the text — ✦ Organizar texto and ✦ Sugerir tags, disabled with the hint once consent was declined, aria-busy + Organizando…/Sugerindo… while busy (the button keeps its width), aiTooLong over 6 000 chars without a call, crisis/refused/error states"
  - "features/notes/OrganizePreview.tsx (C4): role=region 'Texto organizado' with the badge, the editable serif textarea, the raw-never-changes hint, Descartar/Aceitar (Aceitar → the sheet's update({body}) only; a failure keeps the draft with saveError; actions disabled while saving)"
  - "features/notes/TagSuggestions.tsx (C5): ghost chips (vs-chip--ghost) with aria-label 'Adicionar tag {tag}' for each suggestion not on the note, capitalized via displayTag and de-duplicated via normalizeTag, Dispensar, aiTagsNone when all exist"
  - "features/notes/ConnectDrawer.tsx (C7): ✦ Sugerir conexões above the search → Sugestões da IA list (title, italic reason, Conectar through the existing link()), suggestions already linked are filtered, aiSuggestionsNone, consent/busy/crisis/refused/error states; new prop given"
  - "features/notes/QuestionsDrawer.tsx (C8): DrawerShell 'Pergunta IA', empty state + askContext, ✦ Gerar perguntas / Gerar novas perguntas, <ol aria-label='Perguntas reflexivas'> of serif questions, role=status 'Salvas em {date} · geradas por {provider}', no chat input, crisis replaces everything, focus restored after the busy state"
  - "features/notes/PatternRadar.tsx (C6): section 'Padrões' between the tags and the connections; local recurrences on open through GET /patterns (no consent, no provider) with `ver`/title links opening the note, radarNothing when empty or on a failed read, ✦ Sintetizar padrão → the serif synthesis + Notas relacionadas links (session only)"
  - "NoteSheet wiring: AiActions + OrganizePreview + notice under the text, TagSuggestions after the tags, PatternRadar before the connections, the bar ✦ Pergunta IA enabled (disabled once declined) opening QuestionsDrawer, <ConsentGate /> mounted; the per-note AI state is one {id, preview, tagSuggestions, notice} draft so another note starts clean; barAskTitle/barAskSoon removed"
  - "notes/api.ts: Note gains ai_questions (string[] | null) and ai_questions_at (string | null); features/ai/api.ts: localPatternSchema.notes and synthesisSchema.related (NoteRef {id, title}); components/ui/Button accepts ref (React 19)"
  - "Backend (contract amendment, see 04-01-SUMMARY): LocalRecurrence.notes and PatternsResponse.related carry {id, title} for the radar links"
  - "Tests: AiActions (8), OrganizePreview (5), TagSuggestions (4), ConnectDrawer +6, QuestionsDrawer (8), PatternRadar (8), NoteSheet +5, notes/api +1 assertion block; frontend suite 616 passed (547 before)"
affects: [04-contained-ai/04-05]

actuals:
  tokens: 55000
  tasks: 4
  commits: 1

tech-stack:
  added: []
  patterns:
    - "useAiAction: one hook per ✦ feature — consent door (getAiConsentState().ensure()), the request, and a discriminated state; AiActionStatus renders the three non-result outcomes identically everywhere"
    - "NeedsConsent {given}: a ✦ control is disabled only once consent is known to be missing (given === false); unknown (null) stays enabled and the first tap resolves it through the gate"
    - "Per-note sheet state as one {id, …} draft (the useNote pattern): no effect resets, another note in the same sheet reads as null"
    - "Consent gate mounted once per surface inside the sheet (next to the drawers) so the sheet's Escape defers to it and both focus traps nest"
    - "Focus restore after a transient disabled state: a focused button that turns disabled loses focus to <body>; QuestionsDrawer refocuses it when busy ends"

key-files:
  created:
    - frontend/src/features/notes/useAiAction.ts
    - frontend/src/features/notes/AiActionStatus.tsx
    - frontend/src/features/notes/AiActions.tsx
    - frontend/src/features/notes/AiActions.test.tsx
    - frontend/src/features/notes/OrganizePreview.tsx
    - frontend/src/features/notes/OrganizePreview.test.tsx
    - frontend/src/features/notes/TagSuggestions.tsx
    - frontend/src/features/notes/TagSuggestions.test.tsx
    - frontend/src/features/notes/QuestionsDrawer.tsx
    - frontend/src/features/notes/QuestionsDrawer.test.tsx
    - frontend/src/features/notes/PatternRadar.tsx
    - frontend/src/features/notes/PatternRadar.test.tsx
    - frontend/src/features/notes/useAutoGrow.ts
  modified:
    - frontend/src/features/notes/NoteSheet.tsx
    - frontend/src/features/notes/NoteSheet.test.tsx
    - frontend/src/features/notes/ConnectDrawer.tsx
    - frontend/src/features/notes/ConnectDrawer.test.tsx
    - frontend/src/features/notes/api.ts
    - frontend/src/features/notes/api.test.ts
    - frontend/src/features/notes/test-helpers.ts
    - frontend/src/features/notes/notes.css
    - frontend/src/i18n/pt-BR/notes.ts
    - frontend/src/features/ai/api.ts
    - frontend/src/features/ai/api.test.ts
    - frontend/src/components/ui/Button.tsx
    - backend/app/ai/schemas.py
    - backend/app/ai/service.py
    - backend/tests/test_ai_features.py
    - .planning/phases/04-contained-ai/04-01-SUMMARY.md

key-decisions:
  - "The radar needed the titles of the notes it links to; the plan's contract carried only note_ids. Extended the backend (LocalRecurrence.notes, PatternsResponse.related as {id, title}) rather than N+1 GETs from the sheet — recorded in 04-01-SUMMARY"
  - "`ver` on a tag line opens the first note of the recurrence (as in Sketch 008); the `linked` line lists the linked note titles as buttons"
  - "The local radar reads on open (GET /patterns, no consent, no provider): the plan's 'nothing AI on open' holds — only SQL is read; the ✦ actions and the drawer call nothing before a tap"
  - "A failed local read shows radarNothing quietly (the radar is free, never an error state); the synthesis button still works"
  - "Busy buttons use disabled + aria-busy and keep their width through a min-width on [aria-busy]; QuestionsDrawer restores focus to its button when busy ends"
  - "useAiAction/AiActionStatus split in two files (react-refresh/only-export-components), like 03-03's useRadioGroupKeys.ts"

patterns-established:
  - "Every ✦ feature: const ai = useAiAction<T>(); await ai.run(() => featureCall(noteId)); render <AiActionStatus state={ai.state}>{result}</AiActionStatus>; disabled={given === false || busy}"
  - "Only `update()` writes after an explicit tap: organize preview → update({body}), ghost chip → update({tags: [...tags, tag]}), AI connection → the existing link(); nothing is stored on dismiss"

requirements-completed: [AIS-01, AIS-02, AIS-03, AIS-04, AGD-06]

coverage:
  - id: D1
    description: "✦ Organizar texto opens an editable preview; Aceitar updates only body through the Phase 3 route; raw transcript never sent"
    requirement: AIS-01
    verification:
      - kind: unit
        ref: "frontend/src/features/notes/AiActions.test.tsx (8) and OrganizePreview.test.tsx (5)"
        status: pass
      - kind: unit
        ref: "frontend/src/features/notes/NoteSheet.test.tsx › '✦ Organizar texto opens the preview; Aceitar PATCHes only body…'"
        status: pass
    human_judgment: false
  - id: D2
    description: "✦ Sugerir tags ghost chips and ✦ Sugerir conexões in the drawer, accepted in one tap through the Phase 3 paths"
    requirement: AIS-02
    verification:
      - kind: unit
        ref: "frontend/src/features/notes/TagSuggestions.test.tsx (4) and ConnectDrawer.test.tsx › '✦ Sugerir conexões (C7)' (6)"
        status: pass
    human_judgment: false
  - id: D3
    description: "✦ Pergunta IA drawer: questions on demand, saved on the note, regenerate, no chat input, crisis block"
    requirement: AIS-03
    verification:
      - kind: unit
        ref: "frontend/src/features/notes/QuestionsDrawer.test.tsx (8) and NoteSheet.test.tsx › 'the bar ✦ Pergunta IA is enabled…'"
        status: pass
    human_judgment: false
  - id: D4
    description: "Hybrid pattern radar: local SQL lines with links on open, synthesis on demand"
    requirement: AGD-06
    verification:
      - kind: unit
        ref: "frontend/src/features/notes/PatternRadar.test.tsx (8) and NoteSheet.test.tsx › 'the pattern radar sits between the tags block and the connections…'"
        status: pass
    human_judgment: false
  - id: D5
    description: "Consent, crisis and refused states on every feature; nothing AI before a tap"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "the consent/crisis/refused/error cases of AiActions, ConnectDrawer, QuestionsDrawer and PatternRadar tests; NoteSheet › 'renders the ✦ action row… nothing AI-related before a tap'"
        status: pass
    human_judgment: false

duration: 110min
completed: 2026-12-24
status: complete
---

# Phase 4: Contained AI — Plan 04-03 (note sheet) Summary

The note sheet has the Contained AI of Sketch 008 surfaces 3–5: the `✦ Organizar texto` preview with Aceitar/Descartar, `✦ Sugerir tags`, the hybrid pattern radar, `✦ Sugerir conexões` in the `+ Conectar` drawer and the `✦ Pergunta IA` drawer with saved questions — every one on demand, behind the consent gate, with the crisis and refused states, writing nothing except through the Phase 3 routes after an explicit tap.

## Performance

- **Duration:** 110 min (orchestrator's turn, TDD per task)
- **Completed:** 2026-12-24
- **Tasks:** 4
- **Files modified:** 29 (13 created, 16 modified; 4 of them backend for the radar titles)

## Accomplishments

- Five new components plus two shared modules (`useAiAction`, `AiActionStatus`) so every ✦ feature handles consent, busy, crisis, refused and error the same way.
- The Phase 3 placeholder `✦ Pergunta IA` ("em breve") is gone: the button opens the real drawer and goes off only once consent was declined.
- The backend contract grew `notes`/`related` titles so the radar can link to the notes without extra requests (amendment recorded in `04-01-SUMMARY.md`).
- Gates: `npx vitest run` → **616 passed** (547 before); `tsc --noEmit`, `eslint .`, `prettier --check .`, `check:i18n` clean; 0 hex/rgb literals in `notes.css`; backend 383 passed, ruff/mypy clean.

## TDD evidence (RED → GREEN → REFACTOR)

**Task 1 — AiActions + OrganizePreview (+ the row under the text).** RED (`/tmp/opencode/04-03-red-task1.log`): `Failed to resolve import "./AiActions"` — `Test Files 3 failed (3)`, `Tests 2 failed | 36 passed (38)`. GREEN: AiActions (8), OrganizePreview (5), NoteSheet row + preview tests pass. REFACTOR: the busy/refused/crisis handling of both buttons became `useAiAction()` + `<AiActionStatus>`; `useAutoGrow` moved to its own file.

**Task 2 — TagSuggestions + ✦ Sugerir conexões.** RED (`04-03-red-task2.log`): `Failed to resolve import "./TagSuggestions"` — `Test Files 2 failed (2)`, `Tests 6 failed | 13 passed (19)`. GREEN: TagSuggestions (4), ConnectDrawer +6 pass. REFACTOR: the suggestion item (title + italic reason + action) shares the `.sug*` classes with the radar's head.

**Task 3 — QuestionsDrawer + the enabled bar button.** RED (`04-03-red-task3.log`): `Failed to resolve import "./QuestionsDrawer"` — `Test Files 2 failed (2)`, `Tests 1 failed | 39 passed (40)`. GREEN: QuestionsDrawer (8), the bar test rewritten (enabled, opens the drawer, Escape closes with focus back), `barAskTitle`/`barAskSoon` removed with their assertions (`api.test.ts` now asserts they are gone). REFACTOR: the drawer reuses `DrawerShell`; focus is restored after the busy state (a focused button that turns `disabled` loses focus).

**Task 4 — PatternRadar (hybrid).** RED (`04-03-red-task4.log`): `Failed to resolve import "./PatternRadar"` — `Test Files 2 failed (2)`, `Tests 1 failed | 40 passed (41)`; backend RED for the titles: `13 failed` in `test_ai_features.py`/`test_ai_consent.py` after adding `notes`/`related` to the schemas. GREEN: PatternRadar (8), NoteSheet placement test, backend 26 passed in the two files (383 in the full suite). REFACTOR: `_tag_recurrence` builds the `{id, title}` refs once per line; the related-notes links reuse the radar link button.

## Files Created/Modified

- `useAiAction.ts`, `AiActionStatus.tsx` — the shared hook and the shared outcome rendering.
- `AiActions.tsx`, `OrganizePreview.tsx`, `TagSuggestions.tsx`, `QuestionsDrawer.tsx`, `PatternRadar.tsx` (+ tests) — the five surfaces.
- `useAutoGrow.ts` — the textarea auto-grow shared by the edit form and the preview.
- `NoteSheet.tsx` — wiring of everything above, the per-note AI draft, the `ask` drawer, `<ConsentGate />`.
- `ConnectDrawer.tsx` — the `given` prop and the AI suggestions section.
- `notes/api.ts` — `ai_questions`, `ai_questions_at`; `features/ai/api.ts` — `notes`, `related`.
- `components/ui/Button.tsx` — accepts `ref`.
- `notes.ts` — the `ai*`, `radar*`, `ask*` strings of the UI spec plus `aiActionsLabel`, `aiTagsNone`, `radarOpenNote`; `barAskSoon`/`barAskTitle` removed.
- `notes.css` — `.ai-actions`, `.ai-card*`, `.ai-sug`, `.vs-chip--ghost`, `.sug*`, `.q*`, `.radar*`.
- Backend: `app/ai/schemas.py` (`NoteRef`, `LocalRecurrence.notes`, `PatternsResponse.related`), `app/ai/service.py`, `tests/test_ai_features.py`.

## Decisions Made

- Backend amendment for the radar titles (`notes`/`related`) instead of N+1 requests from the sheet.
- A ✦ control is disabled only when consent is known to be missing (`given === false`); unknown stays enabled and the first tap resolves it through the gate — matches UI consideration 2 ("`Agora não` leaves every ✦ disabled").
- The local radar is allowed to read on open: it is SQL, not AI; the test asserts no status fetch and no provider call before a tap.

## Deviations from Plan

- `useAiAction` lives in `useAiAction.ts` with `AiActionStatus`/`ConsentRequiredHint` in `AiActionStatus.tsx` (the lint rule on fast refresh), not inside `AiActions.tsx` as the plan's REFACTOR suggested.
- `isPartition`-style client checks were not needed here (the backend validates); the radar trusts `local` and the drawer filters already-linked suggestions.
- Two strings beyond the UI spec: `aiActionsLabel` (the row's accessible name) and `aiTagsNone`; `radarOpenNote` names the links.

## Amended by plan 04-05 (2026-12-24, found by the e2e and axe)

- One consent hint per sheet: the radar keeps its button off but no longer repeats the `consentRequired` alert of the ✦ row.
- The remaining tag suggestions survive an add (the row used to clear everything on the first chip).
- Per-note keys: `AiActions` and `PatternRadar` reset with the note (`radar-${note.id}` for the radar — `key={note.id}` collided with the edit form's key in the same JSX array and remounted the form three times).
- `InboxPage` passes `onOpenNote` so the Caderno's radar links open the other note in the same sheet (only `SessionsPage` wired it before).
- `ver` is named `ver: {title}` (`radarSeeNote`) so its visible text stays inside the accessible name (axe `label-content-name-mismatch`); `ver` and the `tel:188` link are 44 px targets.
- The Phase 4 `NoteSheet` tests set their own Phase 3 mocks (the top-level describe had inherited them and was order-dependent).

