---
phase: 05-selective-sharing-privacy
plan: 06
wave: 2
depends_on: [05-03]
requirements: [SHR-01, SHR-02, SHR-03, SHR-04]
autonomous: true
subsystem: ui
tags: [react, typescript, vite, vitest, testing-library, a11y, dialog, focus-trap, radiogroup, clipboard, contained-ai, lgpd-consent, pt-BR, pwa]

requires:
  - phase: 05-selective-sharing-privacy/05-03
    provides: "features/share/api.ts (previewShare, createShare with the two link modes only, revokeShare, synthesizeOpening through runAi), shareText.ts (copyToClipboard and its execCommand fallback), i18n/pt-BR/share.ts (every string of the 05-UI-SPEC Copywriting Contract), features/ai/api.ts postFeature"
  - phase: 05-selective-sharing-privacy/05-01
    provides: "POST /api/shares/preview (the document, nothing written), POST /api/shares (201 with the absolute url), DELETE /api/shares/{id}; the 40-note cap of SharePayload; document.subtitle as the public page's eyebrow"
  - phase: 05-selective-sharing-privacy/05-02
    provides: "POST /api/ai/share/opening behind the Phase 4 consent door — {opening} of 2–3 lines or {crisis: true}; the fake provider's canned opening"
provides:
  - "features/share/ShareSheet.tsx: ShareSheet({ onClose }) — the full-screen two-step modal dialog (note-sheet shell, useFocusTrap, ‹ Voltar = one step back, Escape = Voltar), reads getAgenda() itself, searches the Caderno through searchNotes() after a 250 ms debounce, owns the selection (tap order, capped at 40), the commitments flag, the draft (alias + opening note) and the memoized SharePayload, renders the step-1 footer (what never enters + Ver prévia)"
  - "features/share/ShareSelection.tsx: ShareSelection({ agenda, selected, onToggle, search, onSearch, hits, searchFailed?, includeCommitments, onIncludeCommitments }) and SelectionRow — the agenda on top with nothing checked, the search rows, `já na pauta` mirroring the agenda row, the optional commitments block; MAX_SHARE_NOTES = 40"
  - "features/share/SharePreview.tsx: SharePreview({ payload, onEditSelection(draft) }) — fetches previewShare on entry and on every payload change, renders ShareDocumentCard (eyebrow = document.subtitle, byline De {alias|Anônimo} · {n} notas, the editable opening note ≤ 600, ✦ Sintetizar abertura through useAiAction + ConsentGate + AiActionStatus, the notes, the commitments), the mode radiogroup (hours24 | single_use | text, useRadioGroupKeys), the alias field (≤ 40), and the CTA by mode: create (aria-busy, Criando link…), ShareLinkBox, revoked + Criar novo link, or Só texto (re-preview with the live label/intro → copyToClipboard(document.text), never createShare)"
  - "features/share/ShareLinkBox.tsx: ShareLinkBox({ created, onRevoked, copied, onCopied }) — role=region `Link temporário`, expiry line (expira em {date} / expira após 1 leitura), <code> url + Copiar (✓ Copiado while `copied`), the status line, and `Revogar link` on its own row outside the region behind an inline role=alertdialog (Cancelar focused, Escape = Cancelar, focus back) calling revokeShare(id); failures stay calm (status.copyError / status.revokeError)"
  - "features/share/share.css: .share-entry, .sh__* (stepper, selection, footer, preview, doc__*, modes, field, cta, revoke row) and .linkbox* rules of Sketch 009 over tokens"
  - "features/sessions/AgendaView.tsx: the required `onShare` prop and the `.share-entry` row (secondary button + hint) under the session card; features/sessions/SessionsPage.tsx: `shareOpen` state mounting <ShareSheet onClose>"
affects: [05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-08]
actuals:
  tokens: 33082   # chars/4 over the realized diff: 9 new files (122 926 chars) + 8 892 added / 510 removed chars in the 4 modified files
  tasks: 3
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1)
tech-stack:
  added: []
  patterns:
    - "Controlled step component + owning sheet: ShareSheet owns the agenda read, the debounced search, the selection and the payload; ShareSelection/SharePreview report taps through props and never fetch what the sheet owns (except SharePreview's own previewShare, keyed on the payload identity)"
    - "A search answer is tagged with its query (`{ query, notes, failed }`): rows show only once they describe what was typed, a failed search keeps the previous rows, and no setState happens synchronously inside an effect"
    - "A hit that is already on the agenda is the same selection as its agenda row (`já na pauta`): one id, two mirrors, never a second checkbox state"
    - "What leaves the sheet is what the user sees: createShare and the Só texto re-preview both receive `{ ...payload, label, intro }` with the live alias and opening note (D-04, T-05-18)"
    - "Inline alertdialog confirm inside a modal: the sheet's Escape handler yields to any nested [role=alertdialog] (the revoke confirm and the ConsentGate handle their own), like NoteSheet"
    - "One transient-flag timer per surface owner: SharePreview instantiates useTransientFlag twice (link copy, Só texto) and resets both when the mode changes"
key-files:
  created:
    - frontend/src/features/share/ShareSheet.tsx
    - frontend/src/features/share/ShareSheet.test.tsx
    - frontend/src/features/share/ShareSelection.tsx
    - frontend/src/features/share/ShareSelection.test.tsx
    - frontend/src/features/share/SharePreview.tsx
    - frontend/src/features/share/SharePreview.test.tsx
    - frontend/src/features/share/ShareLinkBox.tsx
    - frontend/src/features/share/ShareLinkBox.test.tsx
    - frontend/src/features/share/share.css
  modified:
    - frontend/src/features/sessions/AgendaView.tsx
    - frontend/src/features/sessions/AgendaView.test.tsx
    - frontend/src/features/sessions/SessionsPage.tsx
    - frontend/src/features/sessions/SessionsPage.test.tsx
files_modified:
  - frontend/src/features/share/ShareSheet.tsx
  - frontend/src/features/share/ShareSheet.test.tsx
  - frontend/src/features/share/ShareSelection.tsx
  - frontend/src/features/share/ShareSelection.test.tsx
  - frontend/src/features/share/SharePreview.tsx
  - frontend/src/features/share/SharePreview.test.tsx
  - frontend/src/features/share/ShareLinkBox.tsx
  - frontend/src/features/share/ShareLinkBox.test.tsx
  - frontend/src/features/share/share.css
  - frontend/src/features/sessions/AgendaView.tsx
  - frontend/src/features/sessions/AgendaView.test.tsx
  - frontend/src/features/sessions/SessionsPage.tsx
  - frontend/src/features/sessions/SessionsPage.test.tsx
  - .planning/phases/05-selective-sharing-privacy/05-06-SUMMARY.md
key-decisions:
  - "The step-1 footer (what never enters + Ver prévia) is rendered by ShareSheet, outside the scroll body, following the plan's artifacts_produced (the footer is listed under ShareSheet and the ShareSelection props carry no onPreview) and Sketch 009's structure"
  - "The stepper list is named by composing the two step strings (`1 Selecionar · 2 Prévia e link`): the literal `Etapas` of the UI spec is not in share.ts (05-03's file, outside this boundary) and check:i18n forbids JSX attribute literals"
  - "The preview's eyebrow is `document.subtitle` — the frozen snapshot's own line, what the public page (05-04) renders — not a client-clock date, so the preview never differs from what the therapist reads"
  - "`Editar seleção` hands the live alias and opening note back to the sheet (`onEditSelection({ label, intro })`) and the next payload carries them: going back to add a note never costs the user their words"
  - "useTransientFlag is a private hook of SharePreview.tsx, instantiated for the link copy and for Só texto; ShareLinkBox receives the link's flag (`copied` / `onCopied`) — react-hooks' only-export-components rule (an error here) forbids exporting a hook from a component file and a new file is outside the boundary"
  - "A link made under one validity is dropped from the sheet when the mode changes (the sketch's behaviour); it stays active on the server until expiry or a revoke from Ajustes (05-07)"
  - "The url lives in memory for the sheet session only; Ajustes lists validity, never urls (the token is not recoverable from its hash — 05-01)"
  - "The cap of SharePayload (40 notes) is enforced in the selection: the agenda block shows the first 40, the 41st check is refused with status.tooMany, unchecking makes room again"
patterns-established:
  - "A share surface is the note-sheet shell: section.vs-sheet.ns role=dialog aria-modal + useFocusTrap with a ref-backed onEscape, focus on ‹ Voltar after every step change, focus back on the opener"
  - "Every ✦ action outside features/ai is useAiAction + ConsentGate mounted where the button lives + AiActionStatus; the outcomes are never reimplemented"
  - "Copied states are transient flags that revert after 2 200 ms and reset when the mode changes"
requirements-completed: [SHR-01, SHR-02, SHR-03, SHR-04]
coverage:
  - id: D1
    description: "C1–C3: the Pauta entry, the full-screen two-step sheet and step 1 (agenda on top with nothing checked, debounced Caderno search, já na pauta mirror, optional commitments, what never enters, Ver prévia disabled until one note, the 40-note cap)"
    requirement: SHR-01
    verification:
      - kind: unit
        ref: "frontend/src/features/sessions/AgendaView.test.tsx (AgendaView · Compartilhar seleção: 2 tests) and frontend/src/features/sessions/SessionsPage.test.tsx (Compartilhar seleção → the share sheet: 5 tests — modal dialog, pill, stepper, Voltar/Escape/Tab, focus return)"
        status: pass
      - kind: unit
        ref: "frontend/src/features/share/ShareSelection.test.tsx (8 tests) and frontend/src/features/share/ShareSheet.test.tsx (10 tests — own agenda read, load error + retry, debounce one request per burst with {q, tag: null}, já na pauta through the sheet, failed search, footer, cap 40 + tooMany, the two steps and focus)"
        status: pass
    human_judgment: false
  - id: D2
    description: "C4–C6: the preview is the document (fetched on entry and after Editar seleção), the editable opening note, ✦ Sintetizar abertura behind the consent door with the five outcomes, the mode radiogroup, the alias field and the anonymous-by-default byline"
    requirement: SHR-02
    verification:
      - kind: unit
        ref: "frontend/src/features/share/SharePreview.test.tsx (SharePreview (step 2): 17 tests — document, loading, commitments toggle, intro textarea, alias byline, ✦ busy/done/crisis/refused/error/consent, consent declined, the gate accept/decline, loadError + retry, Editar seleção draft round trip, mode radiogroup ×2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "C7–C9: the CTA by mode — Criar link temporário (aria-busy, live payload), ShareLinkBox with one-tap copy (✓ Copiado, ✓ Link copiado!, 2.2 s), the separated and confirmed revoke (Cancelar first, revokeShare, revoked + Criar novo link), and Só texto re-previewing with the live alias/intro and never calling createShare"
    requirement: SHR-03
    verification:
      - kind: unit
        ref: "frontend/src/features/share/ShareLinkBox.test.tsx (7 tests — region anatomy, 1 leitura line, copy + copied flag, failed copy, confirm focus/Escape/Cancelar, double tap one call + onRevoked, failed revoke twice then success)"
        status: pass
      - kind: unit
        ref: "frontend/src/features/share/SharePreview.test.tsx (modes → create → copy → revoke, `Só texto`: 10 tests — create/busy/link box, createError, single_use, revoke round trip, mode switch drops the box, Só texto fresh document + never createShare, clipboard-missing fallback, copy/load errors, live snapshot payload, text-copied revert, link-copied revert)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The same tests cover SHR-04 (one-tap copy with confirmation and the revoke apart, behind a confirm, calm on repeated or failed revokes) and D-04 (anonymous by default, optional alias, the frozen snapshot carries the typed opening)"
    requirement: SHR-04
    verification:
      - kind: unit
        ref: "frontend/src/features/share/ShareLinkBox.test.tsx (confirm outside the region, Cancelar focused, failed revoke twice keeps one role=alert and the box) and frontend/src/features/share/SharePreview.test.tsx (createShare body carries label 'Gui' and intro 'Hoje acordei mais leve.')"
        status: pass
    human_judgment: false
duration: 46min
completed: 2026-12-27
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-06 (the share sheet) Summary

**The two-step share flow of Sketch 009 on the plan 05-03 client: `Compartilhar seleção` on the Pauta opens a full-screen focus-trapped dialog — step 1 selects from the agenda with nothing pre-checked, a debounced Caderno search and optional commitments; step 2 is the therapist's document fetched from the server, with the editable opening note and `✦ Sintetizar abertura` behind the Phase 4 consent door, the three modes, the alias, `Criar link temporário` → a link box with one-tap copy and a separated, confirmed revoke, and `Só texto` that re-previews with what is on screen and never creates a link.**

## Performance

- **Duration:** 46 min (≈ 8 min of it in `tsc` SIGTERM retries, see Deviations)
- **Started:** 2026-12-26T23:15:47Z
- **Completed:** 2026-12-27T00:01:56Z
- **Tasks:** 3
- **Files modified:** 13 in `frontend/` (9 created, 4 modified) + this SUMMARY

## Accomplishments

- `AgendaView` gains the required `onShare` prop and the `.share-entry` row (secondary `Button` + `share.entryHint`) right under the session card, in both Pauta orders; `SessionsPage` owns `shareOpen` and mounts `<ShareSheet onClose>` like the note sheet.
- `ShareSheet`: `section.vs-sheet.ns` `role="dialog" aria-modal="true" aria-labelledby` with `useFocusTrap`; `‹ Voltar` = step 2 → step 1, step 1 → close; Escape = Voltar; focus lands on `‹ Voltar` after every step change and returns to `Compartilhar seleção` on close; the pill `Privado por padrão`; the stepper `<ol>` with `aria-current="step"`. It reads `getAgenda()` itself, searches through `searchNotes({ q, tag: null })` after a 250 ms debounce (one request per burst; a failed search keeps the previous rows and says so), owns the selection in tap order capped at 40 (the 41st check reads `status.tooMany`), the commitments flag, the draft and the memoized `SharePayload`; the footer names what never enters and holds `Ver prévia` (disabled until one note).
- `ShareSelection`: `SelectionRow` (a `<label>` wrapping a native checkbox — title, `9 de dez. · Sono, Saúde`) shared by the agenda and the search groups; `já na pauta` on a hit that is already on the agenda, mirroring that row's checkbox; `Incluir os combinados da última sessão ({n})` unchecked by default, listing them when checked; the counter `{n} selecionada(s) · o restante fica só com você` in `role="status"`.
- `SharePreview`: `previewShare(payload)` on entry and after every `Editar seleção` (which keeps the selection and the typed draft); `ShareDocumentCard` — eyebrow `document.subtitle`, serif `Resumo para a sessão`, `De Anônimo · 2 notas` / `De Gui · 2 notas`, the empty serif opening-note textarea (`maxlength=600`), the two note blocks in order with dates and tags, `Combinados da semana` only when included; `✦ Sintetizar abertura` via `useAiAction` (busy `Sintetizando…` with `aria-busy`, done → the 2–3 lines fill the textarea, editable; crisis → `CrisisBlock`; refused / error → the `role="alert"` sentence; consent `false` → disabled with `Autorize o uso de IA em Ajustes › IA`; consent unknown → `ConsentGate` once, then the request once); the `fieldset` + `role="radiogroup"` `Validade do link` with roving tabindex and the hint as `aria-describedby`; `Apelido ou título (opcional)` (`maxlength=40`, `autocomplete="off"`, described by `Fica anônimo se deixar vazio.`).
- The CTA by mode: `Criar link temporário` → `createShare({ ...payload, label, intro }, mode)` with `aria-busy` / `Criando link…` → `ShareLinkBox`; `Revogar link` on its own row outside the region → inline `role="alertdialog"` `Revogar este link?` (`Cancelar` focused, Escape = Cancelar, focus back) → `revokeShare(id)` → `Link revogado. …` + `Criar novo link`; `Só texto` → `Copiar texto do resumo` re-runs `previewShare` with the live alias and intro, copies that fresh `document.text` through `copyToClipboard`, reads `✓ Texto copiado! Nenhum link foi criado no servidor.`, and **never calls `createShare`**.
- `share.css`: the `.share-entry`, `.sh__*`, `.doc__*` and `.linkbox*` rules of Sketch 009 over tokens only (the `.ns*` shell and the `.section-label` / `.hint` classes are reused from `notes.css` / `sessions.css` by importing them).
- Gates: `npx vitest run` → **73 files, 746 passed**; `npm run build` exit 0; `check:i18n` ok; `eslint .` exit 0; `prettier --check .` clean; `tsc --noEmit` exit 0; `grep -rn "'text'" SharePreview.tsx | grep -i createShare` prints nothing.

## TDD evidence (RED → GREEN → REFACTOR)

No commit was made by this executor (hard override 1), so the RED → GREEN → REFACTOR record lives here. Every run's full output is under `/tmp/opencode/05-06/` (the names below are the log files). Excerpts are verbatim.

### Task 1 — Entry + sheet shell + step 1 selection

**RED, first run** (`task1-red-a.log`, `cd frontend && npx vitest run src/features/share src/features/sessions/AgendaView.test.tsx src/features/sessions/SessionsPage.test.tsx`, exit 1): `Tests 7 failed | 81 passed (88)` — the 7 target tests of the two modified files failed on their assertions, the two new test files failed at import resolution (`Error: Failed to resolve import "./ShareSelection"` / `"./ShareSheet"`), which is a load failure, not RED.

**RED, assertion-level run** (`task1-red-b.log`, same command after creating the two modules as empty `export {}` scaffolds — no production line), exit 1:

```
 ❯ src/features/sessions/AgendaView.test.tsx (31 tests | 2 failed) 1925ms
 ❯ src/features/sessions/SessionsPage.test.tsx (14 tests | 5 failed) 1043ms
 ❯ src/features/share/ShareSelection.test.tsx (9 tests | 9 failed) 67ms
 ❯ src/features/share/ShareSheet.test.tsx (7 tests | 7 failed) 182ms
 Test Files  4 failed | 2 passed (6)
      Tests  23 failed | 65 passed (88)
      7 TestingLibraryElementError: Unable to find an accessible element with the role "button" and name "Compartilhar seleção"
      3 Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined.
```

Semantic assessment: valid RED — all 23 target tests executed and failed inside the test on the planned behaviour (no entry button yet; the scaffold exports no component), no import, collection or fixture fault; the 65 passes are the pre-existing tests.

**GREEN**, first run after the implementation (`task1-green-a.log`): `Tests 3 failed | 86 passed (89)` — one real finding and two test slips:

```
AssertionError: expected "vi.fn()" to be called with arguments: []          (AgendaView: onClick={onShare} forwarded the React event)
TestingLibraryElementError: Found multiple elements with the role "listitem" (a test read getByRole('listitem') on a two-item stepper)
TestingLibraryElementError: Unable to find role="checkbox" and name `/Culpa no domingo/` (the 40-row fixture has no such note)
```

Fixed: `onClick={() => onShare()}` in `AgendaView` (the page's callback receives no event, like `onOpenNote(id)`), and the two test queries. **GREEN** (`task1-green-b.log`, same command): `Test Files 6 passed (6)` · `Tests 89 passed (89)` (65 before). Gate 2 (`task1-gate2-a.log`): `check-i18n: ok`, then `tsc` found two type slips in my test harness (`TS2322 … Type 'undefined' is not assignable` — optional harness props destructured without defaults); fixed in the harness, and (`task1-gate2-b.log`): `check-i18n: ok`, `tsc` and `eslint` silent, `All matched files use Prettier code style!`, exit 0.

**REFACTOR:** `SelectionRow` is the one row shared by the agenda and the search groups (written so in GREEN; verified nothing to merge), prettier applied to the nine touched files; `task1-refactor.log` → `Test Files 6 passed (6)` · `Tests 89 passed (89)`.

### Task 2 — Step 2 preview + `✦ Sintetizar abertura`

**RED, first attempt — INVALID** (`task2-red.log`): every test failed in my `beforeEach` (`TypeError: getAiStatus(...).mockResolvedValue is not a function` — I had dropped the `vi.spyOn` on `getAiStatus`). A fixture fault does not authorise GREEN; fixed and RED re-run.

**RED** (`task2-red-b.log`, `cd frontend && npx vitest run src/features/share`, `SharePreview.tsx` an empty scaffold), exit 1:

```
 ❯ src/features/share/SharePreview.test.tsx (17 tests | 17 failed) 25ms
 Test Files  1 failed | 4 passed (5)
      Tests  17 failed | 44 passed (61)
Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined.
```

Semantic assessment: valid RED — the 17 target tests fail inside the test body (the scaffold exports no component); the 44 passes are pre-existing.

**GREEN**, first run (`task2-green-a.log`): `Tests 5 failed | 57 passed (62)`:

```
TestingLibraryElementError: Unable to find an accessible element with the role "textbox" and name "Apelido ou título (opcional)"   (×3: the <label> wrapped the hint too, so the hint polluted the name)
AssertionError: expected [ …(3) ] to deeply equal [ …(2) ]                 (getAllByRole('heading', {level: 4}) also counted the commitments heading)
AssertionError: expected [ '1 Selecionar', …(3) ] to deeply equal [ '1 Selecionar', '2 Prévia e link' ]  (the stepper read without its list once a commitments list exists)
```

Fixed: the alias field became an explicit `htmlFor` label with the hint outside it (as the UI spec writes it: label → field, `aria-describedby` → hint), and the two tests read the note blocks and the stepper list specifically. **GREEN** (`task2-green-b.log`): `Test Files 5 passed (5)` · `Tests 62 passed (62)`. Gate 2 (`task2-gate2.log`): `check-i18n: ok`, `tsc` found two type slips in my deferred-promise test (`TS2345 … MockedFunction … not assignable to AiOutcome`); fixed by typing the outcome from the real client function; (`task2-gate2-b.log`): `check-i18n: ok`, `tsc` and `eslint` silent, `All matched files use Prettier code style!`, exit 0.

**REFACTOR:** the document card extracted as the `ShareDocumentCard` sub-component (the alias byline and the opening note are its only mutable parts; `SharePreview` keeps the fetch, the modes and the alias); `task2-refactor.log` → `Test Files 5 passed (5)` · `Tests 62 passed (62)`.

### Task 3 — Modes → create → copy → revoke, `Só texto`

**RED** (`task3-red.log`, `cd frontend && npx vitest run src/features/share`, `ShareLinkBox.tsx` an empty scaffold and no CTA code), exit 1:

```
 ❯ src/features/share/SharePreview.test.tsx (27 tests | 10 failed) 7554ms
 ❯ src/features/share/ShareLinkBox.test.tsx (7 tests | 7 failed) 220ms
 Test Files  2 failed | 4 passed (6)
      Tests  17 failed | 62 passed (79)
      6 TestingLibraryElementError: Unable to find an accessible element with the role "button" and name "Criar link temporário"
      2 TestingLibraryElementError: Unable to find an accessible element with the role "button" and name "Copiar texto do resumo"
```

plus `Error: Element type is invalid … got: undefined` for the 7 `ShareLinkBox` tests. Two of the 17 were test faults rather than the planned behaviour and were corrected before GREEN: `AssertionError: expected EventTarget{ items: [], …(1) } to be undefined` (jsdom 31 defines `navigator.clipboard`, so "clipboard missing" is simulated by removing it) and `TestTimeoutError: Test timed out in 5000ms` (fake timers hang under React's scheduler here; the revert test now waits the real 2.2 s). The other 15 are valid RED on the missing CTA and link box.

**GREEN**, first run (`task3-green-b`'s predecessor `task3-green-a.log`): `Tests 5 failed | 74 passed (79)`:

```
AssertionError: expected "copyToClipboard" to be called with arguments: [ Array(1) ]      (- De Gui / + De Anônimo: the test's own default mock answered the stale document)
TestingLibraryElementError: Unable to find role="region" and name "Link temporário"     (REAL: Criar novo link after a revoke left `revoked` true, so the box never returned)
TestingLibraryElementError: Unable to find role="alert"                                 (the test asserted the revoke error before tapping the confirm)
AssertionError: expected 'function' not to be 'function'  ·  TestTimeoutError: Test timed out in 5000ms
```

Fixed the real bug in `SharePreview.create` (`setRevoked(false)` when a link is created) and the three test faults. **GREEN** (`task3-green-b.log`): `Test Files 6 passed (6)` · `Tests 79 passed (79)`.

**The binding command, four runs** (`npx vitest run src/features/share && npm run check:i18n && npx tsc --noEmit && npx eslint src/features/share src/features/sessions && npx prettier --check src/features/share src/features/sessions`):
1. `task3-verify.log` — vitest `79 passed`, `check-i18n: ok`, then `Terminated` (`tsc`, exit 143 — the box's reaper; override 4).
2. `task3-verify-retry1.log` (after 30 s) — `tsc` completed and found `ShareLinkBox.test.tsx(158,20): error TS2554: Expected 0 arguments, but got 1.` (my `confirm(dialog)` on a no-argument helper); fixed.
3. `task3-verify-retry2.log` — `tsc` clean, then **eslint, 1 error**: `48:17 error Fast refresh only works when a file only exports components. Use a new file to share constants or functions between components  react-refresh/only-export-components` — `useTransientFlag` exported from `ShareLinkBox.tsx`. Resolved without a new file and without silencing the rule (Deviations 1).
4. `task3-verify-retry3.log` — vitest `80 passed`, `check-i18n: ok`, `Terminated` (`tsc` again).
5. `task3-verify-retry4.log` (after 30 s) — **exit 0** (quoted verbatim below).

**REFACTOR:** the copied-state timer is one `useTransientFlag` instantiated twice in `SharePreview` (link copy and `Só texto`) and reset on every mode change; `ShareLinkBox` receives the link's flag. Tests: `80 passed (80)`.

## Final verify (Task 3, verbatim)

`cd frontend && npx vitest run src/features/share && npm run check:i18n && npx tsc --noEmit && npx eslint src/features/share src/features/sessions && npx prettier --check src/features/share src/features/sessions` (`task3-verify-retry4.log`, exit 0; `tsc` and `eslint` printed nothing):

```
 Test Files  6 passed (6)
      Tests  80 passed (80)
> between-sessions-frontend@0.1.0 check:i18n
> node scripts/check-i18n.mjs
check-i18n: ok
Checking formatting...
All matched files use Prettier code style!
```

## Plan-level verification

- `cd frontend && npx vitest run` → exit 0: `Test Files 73 passed (73)` · `Tests 746 passed (746)` (`plan-vitest.log`).
- `npm run build` → exit 0: `✓ built in 797ms`, `PWA v2.0.0`, `precache 17 entries (658.36 KiB)`, `dist/sw.js` generated (`plan-build.log`).
- `npm run check:i18n` → `check-i18n: ok`; `npx eslint .` → exit 0, no output; `npx prettier --check .` → `All matched files use Prettier code style!`.
- `npx tsc --noEmit` → **exit 0** on the third attempt (`plan-tsc-retry2.log`, no output); the first two were `Terminated` (exit 143) 30 s apart, per override 4.
- `grep -rn "'text'" frontend/src/features/share/SharePreview.tsx | grep -i "createShare"` → prints nothing (exit 1). `PreviewMode` includes `'text'`, but `create` narrows it away (`if (creating || mode === 'text') return;`) so `createShare(live, mode)` only ever receives a `ShareMode`.

## D-11 record (informational)

**Pinned package list: none new.** React 19.3.1, `@testing-library/*`, `vitest`, `zod` (through plan 05-03's client), the platform Clipboard / `execCommand` / `Intl` APIs and the project's own hooks (`useFocusTrap`, `useRadioGroupKeys`, `useDebouncedValue`, `useAiAction`, `useAiConsent`). No `npm install`, no `pip install`; `package.json` and the lockfile are untouched.

## Component contracts and UX decisions (for 05-07 and 05-08)

```ts
// features/share/ShareSheet.tsx
<ShareSheet onClose={() => setShareOpen(false)} />   // mounted by SessionsPage when shareOpen; the page does nothing else
// dialog name: step 1 → strings.share.sheetTitle, step 2 → strings.share.previewTitle
// stepper list name: `${steps.select} · ${steps.preview}` ("1 Selecionar · 2 Prévia e link"); items carry aria-current="step"

// features/share/ShareSelection.tsx
<ShareSelection agenda selected onToggle(id, checked) search onSearch(q) hits={SessionNote[] | null} searchFailed includeCommitments onIncludeCommitments />
export const MAX_SHARE_NOTES = 40;   // the SharePayload cap: the agenda block shows the first 40; the 41st check → status.tooMany

// features/share/SharePreview.tsx
<SharePreview payload={SharePayload} onEditSelection={(draft: { label, intro }) => …} />
export type PreviewMode = 'hours24' | 'single_use' | 'text';   // 'text' is UI-only and never reaches createShare
// payload identity drives the preview fetch (memoize it in the owner); label/intro in the payload are the initial draft

// features/share/ShareLinkBox.tsx
<ShareLinkBox created={ShareCreated} onRevoked copied={boolean} onCopied={() => …} />
```

- **The url lives in memory for the sheet session only**: `createShare` answers it once; the sheet never rebuilds it and Ajustes (05-07) lists validity, never urls (`GET /api/shares` answers `url: null`).
- **What leaves the sheet is what the user sees**: both `createShare` and the `Só texto` re-preview receive `{ ...payload, label, intro }` as typed at the moment of the tap; the frozen snapshot (D-04) therefore holds the typed opening, never the stale first preview.
- **Switching the mode after a link exists drops the link box** (the sketch's behaviour); that link stays active on the server until it expires or is revoked from Ajustes.
- **Focus**: the sheet lands on `‹ Voltar` (every step change), returns to `Compartilhar seleção` on close; the revoke confirm lands on `Cancelar`, returns to `Revogar link` on cancel, and to `Criar novo link` after a revoke; the `ConsentGate` returns to the ✦ button.
- **Escape**: step 2 → step 1, step 1 → close; inside the revoke confirm = `Cancelar`; inside the consent gate = `Agora não` (the sheet's handler yields to any nested `alertdialog`).
- **For the e2e (05-08)**: role/name hooks — `dialog` "Compartilhar com o terapeuta" → "Prévia e link"; `list` "1 Selecionar · 2 Prévia e link"; `searchbox` "Buscar no caderno"; `article` "Prévia do resumo"; `textbox` "Nota de abertura (opcional, editável)" and "Apelido ou título (opcional)"; `radiogroup` "Validade do link"; `region` "Link temporário"; `alertdialog` "Revogar este link?"; buttons by the `share.*` labels; the status lines `✓ Link copiado! Cole no WhatsApp ou no e-mail.` and `✓ Texto copiado! Nenhum link foi criado no servidor.` (2.2 s each). The fake provider's canned opening is two lines (`Essa semana pensei em … \nQuero levar isso para a sessão.`); `Só texto` must leave `GET /api/shares` empty and the fake provider's counter unmoved.

## Deviations from Plan

**1. [Rule 3 — blocking lint; a new file is outside the boundary] `ShareLinkBox` receives the copied flag instead of owning the shared hook.**
- **Found during:** Task 3, the binding command (run 3).
- **Issue:** `react-refresh/only-export-components` is an **error** in this config: exporting `useTransientFlag` from `ShareLinkBox.tsx` fails `npx eslint src/features/share` (`48:17 error Fast refresh only works when a file only exports components. Use a new file to share constants or functions between components`). The rule's remedy (a new `useTransientFlag.ts`) is outside `<files_boundary>` (override 2) and silencing the rule would weaken a binding gate (override 5).
- **Fix:** the hook lives privately in `SharePreview.tsx` and is instantiated twice (the link copy and `Só texto`); `ShareLinkBox({ created, onRevoked, copied, onCopied })` — the artifact list says `({ created, onRevoked })`. Behaviour is unchanged and fully tested; the 2.2 s revert of the link copy is asserted in `SharePreview.test.tsx` (where the timer now lives).
- **Files:** `ShareLinkBox.tsx`, `SharePreview.tsx`, `ShareLinkBox.test.tsx`, `SharePreview.test.tsx`.

**2. [Rule 3 — blocking string] The stepper is named `1 Selecionar · 2 Prévia e link`, not `Etapas`.**
- **Found during:** Task 1 GREEN.
- **Issue:** the UI spec (C2) and the plan's GREEN text say `<ol aria-label="Etapas">`, but `Etapas` exists in no `pt-BR` module and `share.ts` is plan 05-03's file (outside the boundary); `check:i18n` is a hard gate on JSX attribute literals.
- **Fix:** `aria-label={STEPS.join(' · ')}` — the list's name is composed from the two step strings the module already carries. Reported for the orchestrator in case an `stepsLabel` key is preferred later.

**3. [Decision — structure] The step-1 footer belongs to `ShareSheet`, not `ShareSelection`.**
- The plan's GREEN text lists "the footer with `Ver prévia`" under `ShareSelection`, while its `artifacts_produced` lists "the footer" under `ShareSheet` and gives `ShareSelection` no `onPreview`. Sketch 009 renders `.sh__foot` outside the scroll body. Followed the artifacts and the sketch; the footer test lives in `ShareSheet.test.tsx`.

**4. [Decision — data] The eyebrow is `document.subtitle`.**
- 05-01 flagged the server's UTC date for a possible client-clock rendering; the committed public page (05-04) renders the snapshot's `subtitle`, so the preview renders the same line: the preview never differs from what the therapist reads (SHR-02, T-05-18). The `share.ts` `eyebrow` key stays unused by this plan.

**5. [Decision — contract extension] `onEditSelection(draft)` and `ShareSelection.searchFailed`.**
- `Editar seleção` passes `{ label, intro }` so the sheet can hand the typed draft back in the next payload (the sketch keeps state across the edit); `ShareSelection` gained `searchFailed?: boolean` (a failed search says `status.loadError` and keeps the previous rows). Both additive.

**6. [Rule 1 — bug in my own GREEN, caught by the RED tests] Two fixes.**
- Task 1: `onClick={onShare}` forwarded the React event into the page's callback (`expected "vi.fn()" to be called with arguments: []`) → `onClick={() => onShare()}`.
- Task 3: `Criar novo link` after a revoke left `revoked` true, so the revoked branch kept precedence and the link box never came back (`Unable to find role="region" and name "Link temporário"`) → `create()` clears `revoked`.

**7. [Plan text vs. what a component test can reach] "a 403 → the gate opens once (mocked `ensure`) and the request runs once more".**
- With `useAiAction`, `ensure()` resolves the consent **before** the first request: an unknown consent opens the gate once and the request runs once after `Entendi e autorizo` (tested: `mounts the consent gate…`), a decline never runs it (tested). The literal 403-inside-`runAi` retry is `features/share/api.test.ts`'s (05-03, "the consent gate retry"); at the component level its outcome is the `consent` refusal, tested as "says nothing more…". `ensure` is not mockable here (`getAiConsentState()` mints a fresh object per call).

**8. [Acceptance wording — reported, not bent]**
- `SharePreview.tsx` "contains `CrisisBlock`": the block reaches the preview through Phase 4's `AiActionStatus` (its crisis state renders `CrisisBlock`), as on the note sheet; the file names it in its doc comment and the test asserts the block itself (`role="region"`, `Um apoio agora`, the `tel:188` link).
- "contains `maxlength`": the JSX prop is React's `maxLength`; the rendered attribute is `maxlength` (`600` / `40`, asserted by the tests).
- `ShareLinkBox.tsx` "contains `✓`": the glyph lives in the i18n literals (`share.copied`, `share.linkCopied`) per the project rule (glyphs inside string literals, never JSX text); the tests assert the rendered `✓ Copiado` and `✓ Link copiado!`.

**9. [Environment — override 4] `tsc` SIGTERM'd four times** (Task 3's command twice, the plan-level `tsc --noEmit` twice; exit 143, `Terminated`), each completed on a retry 30 s later. `check:i18n` always passed before the kill, so nothing was skipped.

**10. [Test-only]** The 2.2 s revert tests wait real time (`waitFor`, 3 s) because `vi.useFakeTimers()` hangs under React's scheduler in this environment (two timeouts at RED); jsdom 31 defines `navigator.clipboard`, so "clipboard missing" is simulated by removing the property on the instance and the legacy `execCommand` path is exercised through the real `copyToClipboard`.

**11. [Transient state between tasks]** After Task 1, step 2 held only the hidden dialog title; Task 2's `SharePreview` filled it. No stub remains.

---

**Total deviations:** 11 (2 blocking/boundary resolved without touching a gate or a foreign file, 3 contract/data decisions, 1 plan-text interpretation, 1 acceptance-wording note, 2 bugs in my own GREEN, 1 environmental, 2 test-only notes). **Impact on plan:** every deliverable of the plan exists and every binding command is green; the only contract change is `ShareLinkBox`'s two added props (Deviation 1).

## Issues Encountered

- The RED of the two new Task 1 modules needed two runs (absent modules → load failure; empty scaffolds → assertion-level failures), like 05-03; Task 2's first RED was a `beforeEach` fault and was re-run before any production line.
- `getByRole('heading', { level: 4 })` and `getByRole('listitem')` stopped being unique once the commitments list and the stepper coexisted with them — the tests now read the note blocks (`.doc__note-title`) and the stepper list by name.

## Known Stubs

None. `grep -rnE "TODO|FIXME|coming soon|not implemented" src/features/share src/features/sessions/{AgendaView,SessionsPage}.tsx` → only 05-03's comment about jsdom's `execCommand`.

## TDD Gate Compliance

No commit was made by this executor (hard override 1: the orchestrator commits each plan after the wave), so the `test(05-06)` → `feat(05-06)` → `refactor(05-06)` commit sequence is the orchestrator's to write; the RED → GREEN → REFACTOR evidence above is the durable record.

## Self-Check: PASSED

- Every file in `files_modified` exists on disk (`git status --short`: 9 `??` under `frontend/src/features/share/`, 4 ` M` under `features/sessions/`); no file outside `<files_boundary>` was touched; no git write command was run.
- Frontmatter: phase, plan 06, wave 2, `status: complete`, `requirements-completed` = the plan's four IDs, `actuals`, four coverage entries all `pass` / `human_judgment: false`.
- Gates on the final tree: `npx vitest run` 73 files / 746 passed; `npm run build` exit 0; `check:i18n` ok; `eslint .` exit 0; `prettier --check .` clean; `tsc --noEmit` exit 0; the `'text'` grep prints nothing.

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-27*
