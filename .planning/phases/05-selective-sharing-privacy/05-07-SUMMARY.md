---
phase: 05-selective-sharing-privacy
plan: 07
wave: 2
depends_on: [05-03]
requirements: [SHR-04, PRV-01, PRV-02, PRV-04]
autonomous: true
subsystem: ui
tags: [react, typescript, vite, vitest, testing-library, fake-indexeddb, pwa, lgpd, privacy, transparency, delete-all, pt-BR]

requires:
  - phase: 05-selective-sharing-privacy/05-03
    provides: "features/privacy/api.ts (getDataSummary, downloadExport, eraseAll), features/share/api.ts (listShares, revokeShare, ShareRow), i18n/pt-BR/privacy.ts (every string of C11–C13), aiStatusSchema.stt.model, the SettingsPage heading placeholder"
  - phase: 05-selective-sharing-privacy/05-01
    provides: "GET /api/shares rows (url null, revoked_at / used_at / expires_at) behind the confirmed revoke"
  - phase: 05-selective-sharing-privacy/05-02
    provides: "stt.model on GET /api/ai/status — the transcription model the drawer shows, never a client literal"
  - phase: 05-selective-sharing-privacy/05-05
    provides: "GET /api/data counts, POST /api/data/erase 204 — the contracts behind the audio notice and the erase order"
  - phase: 04-contained-ai
    provides: "AiCard (.ai-card__* row / badge / inline-confirm rules reused as they are), useAiConsent (the status store), providerName / providerBadge, notes/DrawerShell, inbox/idb.clearLocalData"
provides:
  - "features/privacy/PrivacyCard.tsx: PrivacyCard({ transparencyOpen?, transparencyId?, onOpenTransparency, eraseOpen?, onOpenErase, onCloseErase }), LinkRow, RevokeConfirm, Block — the four blocks of C11 (links with the confirmed revoke, the two exports with the conditional audio notice, the transparency row, Apagar tudo with the dialog inline)"
  - "features/privacy/TransparencyDrawer.tsx: TransparencyDrawer({ onClose, id? }), ProcessorRow — the Sketch 002 A bottom sheet of the three real processors (C12) over the consent status"
  - "features/privacy/EraseDialog.tsx: EraseDialog({ summary, onCancel, onErased? }) — the typed-APAGAR alertdialog (C13); features/privacy/eraseWord.ts: isEraseWord(value), its exact-word gate (a plain module, so Fast Refresh keeps the component file component-only); the erase order server → IndexedDB → reload"
  - "features/privacy/privacy.css: .priv-* (card blocks, link rows, audio notice, row button), .proc* (drawer), .confirm--erase / .priv__erase-* (dialog); tokens only"
  - "features/settings/SettingsPage.tsx: PrivacyCard mounted right before AiCard; the page owns the two doors (transparencyOpen / eraseOpen) and renders the drawer beside the column; settings.css loses the placeholder .settings .sess-header rule"
affects: [05-selective-sharing-privacy/05-08]

actuals:
  tokens: 23337   # chars/4 over the 7 new files + the diff of the 3 modified ones
  tasks: 3
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1)

tech-stack:
  added: []
  patterns:
    - "Card with four named blocks: `section.panel[aria-labelledby]` > `h3.panel__heading` + `section.priv__block[aria-labelledby]` > `h4.section-label`, each block a region"
    - "Confirmed destructive action = the shared `.ai-card__confirm` inline alertdialog (Cancelar focused first, Escape = Cancelar, focus back on the quiet action or on the changed row); the dialog replaces the door while open and the card moves focus back to the door when it closes"
    - "A confirmed revoke is applied locally at once and then re-synced from the server; a failed re-sync never resurrects the link"
    - "Transparency rows come from the status contract only: providerName / providerBadge / status.stt.model; a sentence the data cannot support is omitted rather than guessed"
    - "Erase order: server 204 → clearLocalData (four stores) → window.location.assign('/'); any failure keeps the dialog and the error sentence"

key-files:
  created:
    - frontend/src/features/privacy/PrivacyCard.tsx
    - frontend/src/features/privacy/PrivacyCard.test.tsx
    - frontend/src/features/privacy/TransparencyDrawer.tsx
    - frontend/src/features/privacy/TransparencyDrawer.test.tsx
    - frontend/src/features/privacy/EraseDialog.tsx
    - frontend/src/features/privacy/EraseDialog.test.tsx
    - frontend/src/features/privacy/eraseWord.ts
    - frontend/src/features/privacy/privacy.css
  modified:
    - frontend/src/features/settings/SettingsPage.tsx
    - frontend/src/features/settings/SettingsPage.test.tsx
    - frontend/src/features/settings/settings.css

key-decisions:
  - "The erase dialog renders inline in the card's Apagar tudo block (UI spec: `C13 … inline in C11`; the sketch swaps the door for it) while the page owns `eraseOpen`: the card already holds the summary the dialog shows, so PrivacyCard takes `eraseOpen` / `onCloseErase` besides `onOpenErase`"
  - "`aria-controls` of the transparency row points at a wrapper `<div id>` around DrawerShell (which takes no id prop); the wrapper is rendered beside the `.settings` column with `display: contents` so it never enters the flex rhythm"
  - "The transcription badge and retention read `status.zdr` (the instance's AI_PROVIDER_ZDR flag) like Sketch 009 does, because SttState carries no ZDR flag (plan 05-02's contract); an external provider the server does not flag as ZDR gets the neutral `API externa` badge, its link and no retention sentence"
  - "The processors list is labelled `Transparência` (`privacy.transparencyTitle`): privacy.ts carries no `Processadores` string and the i18n module is outside this plan's boundary"
  - "The policy-link label interpolates `providerName(code)` (`Política de privacidade da Groq API`), one source of provider names with the IA card below; `strings.ai.providers` has no `openai` entry, so an OpenAI code shows as its code there too (consistent with AiCard)"
  - "An empty share label falls back to `share.docTitle` (`Resumo para a sessão`) so a link row is never blank"
  - "A 24 h link that expired but is not yet pruned (7 days) keeps its `Expira em {date}` line and its revoke; the plan strings carry no `Expirado` state"
  - "A failed load (summary or list) is one `status.loadError` + `Tentar de novo` for the whole card; a failed re-sync after a successful revoke is silent (the row already reads `Revogado`)"
  - "`isEraseWord` lives in its own module `features/privacy/eraseWord.ts` (the repo convention for non-component helpers): the plan's artifact placed it in EraseDialog.tsx, which the project lint rule `react-refresh/only-export-components` refuses — resolved by the orchestrator after the executor returned (Gate status #1), no disable comment, no weakened gate"

patterns-established:
  - "The `.ai-card__*` row / badge / confirm rules of settings.css are the Ajustes shared vocabulary: the privacy card and its dialogs use them by name; privacy.css adds only what Sketch 009 adds"
  - "Danger text actions share `.priv__danger` (44 px, `--color-danger`); the destructive confirm is `Button variant=\"danger\"`"

requirements-completed: [SHR-04, PRV-01, PRV-02, PRV-04]

files_modified:
  - frontend/src/features/privacy/PrivacyCard.tsx
  - frontend/src/features/privacy/PrivacyCard.test.tsx
  - frontend/src/features/privacy/TransparencyDrawer.tsx
  - frontend/src/features/privacy/TransparencyDrawer.test.tsx
  - frontend/src/features/privacy/EraseDialog.tsx
  - frontend/src/features/privacy/EraseDialog.test.tsx
  - frontend/src/features/privacy/eraseWord.ts
  - frontend/src/features/privacy/privacy.css
  - frontend/src/features/settings/SettingsPage.tsx
  - frontend/src/features/settings/SettingsPage.test.tsx
  - frontend/src/features/settings/settings.css
  - .planning/phases/05-selective-sharing-privacy/05-07-SUMMARY.md

coverage:
  - id: D1
    description: "C11 · the Privacidade e dados card: four named blocks (links with the confirmed revoke, the two exports with the conditional audio notice, the transparency row, Apagar tudo) mounted right before the IA card"
    requirement: SHR-04
    verification:
      - kind: unit
        ref: "frontend/src/features/privacy/PrivacyCard.test.tsx (19 tests: block order, the two validity lines, the opened single-use line, empty state, confirm focus / Escape / cancel, the confirmed revoke with the server's date, the local mark surviving a failed re-sync, the failed revoke, aria-busy, the two exports with busy / failure, the audio notice 0 / 1 / 2, the two doors, loading, loadError + retry, the erase dialog inline)"
        status: pass
      - kind: unit
        ref: "frontend/src/features/settings/SettingsPage.test.tsx#shows the title, the lede and the cards in order: Acesso, Aparência, Privacidade e dados, IA — the placeholder heading is gone; #mounts the IA card (C2) right after Privacidade e dados"
        status: pass
    human_judgment: false
  - id: D2
    description: "C12 · the transparency drawer: the three real processors from GET /api/ai/status with their badges, what stays / leaves, retention and the official links (external, local and non-ZDR variants), Fechar / Escape / backdrop, focus in and back, aria-expanded / aria-controls from the page"
    requirement: PRV-04
    verification:
      - kind: unit
        ref: "frontend/src/features/privacy/TransparencyDrawer.test.tsx (10 tests) and SettingsPage.test.tsx#Quem processa seus dados opens the transparency drawer (C12)"
        status: pass
    human_judgment: false
  - id: D3
    description: "C13 · the erase dialog: the exact-word gate (apagar keeps it disabled), Cancelar focused first, Escape, the erase order server → four IndexedDB stores → '/' asserted with fake-indexeddb, the failed server and local paths clearing nothing"
    requirement: PRV-02
    verification:
      - kind: unit
        ref: "frontend/src/features/privacy/EraseDialog.test.tsx (10 tests incl. isEraseWord) and SettingsPage.test.tsx#Apagar todos os meus dados opens the erase dialog (C13)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Build guards of the touched folders: check:i18n, prettier, the type-check of this plan's files, and the full unit suite"
    requirement: PRV-01
    verification:
      - kind: other
        ref: "cd frontend && npm run check:i18n (check-i18n: ok) && npx prettier --check . (All matched files use Prettier code style!) && npm run build (exit 0)"
        status: pass
      - kind: other
        ref: "cd frontend && npx vitest run (76 files, 790 passed)"
        status: pass
      - kind: other
        ref: "cd frontend && npx tsc -p /tmp/opencode/05-07/tsconfig.diag.json — the same compiler and tsconfig options over this plan's folders + the test setup (a diagnostic substitute: the prescribed whole-program tsc is SIGTERM'd by the box, see Deviations)"
        status: pass
      - kind: other
        ref: "cd frontend && npx tsc --noEmit (prescribed) — Terminated, exit 143, 13 attempts inside the executor's own memory footprint; re-run by the orchestrator on the quiet box after the executor returned: exit 0, no diagnostics"
        status: pass
      - kind: other
        ref: "cd frontend && npx eslint src/features/privacy src/features/settings && npx eslint . — 1 error inside the executor (react-refresh/only-export-components on isEraseWord, plan artifact vs lint rule); re-run by the orchestrator after moving the helper to eraseWord.ts: exit 0, no output"
        status: pass
    human_judgment: false
    rationale: "Two binding gates are red for reasons outside the code's behaviour: the whole-program tsc is killed by the environment's memory watchdog (13 runs, exit 143, never a diagnostic), and eslint refuses the helper export the plan's artifact prescribes. The orchestrator picks the resolution and re-runs both before this plan is re-summarized as complete."

duration: 49min
completed: 2026-12-28
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-07 (Ajustes › Privacidade e dados) Summary

**The Privacidade e dados card of Sketch 009 over the clients of plan 05-03 — the active links with the confirmed inline revoke, the two exports with the audio notice only when audio exists, the transparency drawer of the three real processors with their badges and official links, and the typed `APAGAR` erase dialog that clears the device after the server answers — with the IA card kept separate right below.**

## Gate status (resolved by the orchestrator — both gates green on the quiet box)

All three tasks are executed with strict TDD and every behavioural gate is green: `npx vitest run` → **76 files, 790 tests passed**; `npm run check:i18n` → ok; `npm run build` → exit 0; `npx prettier --check .` → clean; the same TypeScript compiler over the same `tsconfig.json` options narrowed to this plan's folders + the test setup → exit 0, 0 errors (that run caught three real type errors before GREEN was declared final; all fixed). The executor halted (`status: halted`, since re-summarized as `complete`) on two binding gates that were red for reasons outside the code's behaviour:

1. **`npx eslint src/features/privacy src/features/settings` (and `npx eslint .`) → exit 1, one error:**
   ```
   /data/OpenBot/Shared/dev-gsd/projects/between-sessions/frontend/src/features/privacy/EraseDialog.tsx
     25:17  error  Fast refresh only works when a file only exports components. Use a new file to share constants or functions between components  react-refresh/only-export-components
   ```
   The plan's `<artifacts>` prescribes `EraseDialog.tsx provides: EraseDialog({ summary, onCancel, onErased }), isEraseWord(value)` and Task 3's REFACTOR "the exact-word check as a pure helper with its own test" — so the helper is exported from the component file as written. The project keeps every non-component helper in a `.ts` module (`useRadioGroupKeys.ts`, `shareText.ts`), has **zero** `eslint-disable` comments under `src`, and the rule is a project gate. Per hard overrides #2 and #5 nothing was weakened or bent: no disable comment was added and no new file was created outside `<files_boundary>`. **Resolution (orchestrator, after the executor returned — approved deviation, plan gap): option (a), the repo convention.** New module `frontend/src/features/privacy/eraseWord.ts` holds `isEraseWord`; `EraseDialog.tsx` imports it and no longer exports it; `EraseDialog.test.tsx` imports it from `./eraseWord`. Three import-line changes, no behaviour change, no disable comment, no weakened gate. `npx eslint .` on the resolved tree: **exit 0, no output**.
2. **`npx tsc --noEmit` (prescribed, whole program) → `Terminated`, exit 143, on 13 attempts** (Tasks 1–3 gates and the plan-level verification, 30 s apart, plus one `nice -n 19` and one direct `node node_modules/typescript/bin/tsc --noEmit`): the box kills the compiler 7–15 s in while the cgroup sits at its 2 GiB ceiling — sampled `memory.current` during one run: `1676 1762 1841 1912 1954 1980 1999` MiB, then the SIGTERM (`memory.events`: `oom_kill 0`, `max 243023`; a watchdog, not the kernel). A 40 s pure Node busy loop survives and `tsc --listFilesOnly` finishes in 3 s, so it is memory, not CPU. Evidence instead: the identical compiler with the identical `tsconfig.json` options (`extends` the project config) over `src/features/privacy/**`, `src/features/settings/**`, `src/test/{setup,appearance,recorder-mocks}.ts` and `vite-env.d.ts` — everything this plan touched plus its transitive closure — **exit 0, no diagnostics**. **Resolution (orchestrator):** the prescribed `cd frontend && npx tsc --noEmit` was re-run on the quiet box (no executor alive, `memory.current` 1301 MiB before the run) right after the executor returned: **exit 0, no diagnostics**. The SIGTERM is the cgroup watchdog under the executor's own ~500 MiB footprint, not a property of the code.

**Orchestrator re-run of the whole plan-level gate set on the resolved tree (quiet box, 2026-12-28 12:34 UTC):** `npx eslint .` exit 0 · `npx prettier --check .` `All matched files use Prettier code style!` · `npm run check:i18n` `check-i18n: ok` · `npx tsc --noEmit` exit 0 · `npx vitest run` **76 files, 790 tests passed** (154.89 s). The plan is re-summarized as `complete`.

## Performance

- **Duration:** 49 min (≈ 15 min of it in `tsc` retries and the full-suite re-run)
- **Started:** 2026-12-28T11:39:21Z
- **Completed:** 2026-12-28T12:28Z
- **Tasks:** 3
- **Files modified:** 10 in `frontend/` (7 created, 3 modified) + this SUMMARY

## Accomplishments

- `PrivacyCard` (C11): one `.panel.priv-card` with four named blocks. **Links compartilhados ativos** loads `listShares()`: serif label + validity (`Expira em 25 de dez. 22:41` for a 24 h link — no read count, the phase stores none — and `1 leitura · ainda não aberto` / `· aberto em {date}` for a single-use one), a quiet danger `Revogar` apart on the right, the inline `role="alertdialog"` `Revogar este link?` (`Cancelar` focused first, Escape, focus back on the row's button), the confirmed revoke calling `revokeShare(id)`, the row moving below with the `Revogado` badge and the server's `Revogado em {date}`, `status.revokeError` inside the confirm on failure, the empty state naming `Sessões › Pauta › Compartilhar seleção`. **Exportar dados**: `Exportar JSON` and `Exportar Markdown` as two secondary buttons over `downloadExport`, one at a time (`aria-busy`, both disabled), `status.exportError` on failure, the `role="status"` audio notice only when `audio_files > 0` (singular for 1). **Transparência**: the row-button `Quem processa seus dados ›` with `aria-expanded` / `aria-controls`. **Apagar tudo**: the `Apagar todos os meus dados` door, swapped for the erase dialog while open.
- `TransparencyDrawer` (C12): `DrawerShell` bottom sheet named `Quem processa seus dados`, `<ol>` of `1. Armazenamento` (always `Local · nada sai do servidor`, the SQLCipher / `/data/audio` sentence, the erase retention), `2. Transcrição de voz` and `3. Inteligência artificial` (`{provider} · {model}` from `providerName` / `status.stt.model` / `status.model`, the badge from `providerBadge`, the ZDR or local retention, the official link from `privacy.terms` with `rel="noopener noreferrer"`, or `localNoLink`). Fechar / Escape / backdrop close it; focus lands on `Fechar` and returns to the row button; the page toggles `aria-expanded` and mounts / unmounts it.
- `EraseDialog` (C13): `role="alertdialog" aria-modal="true"` named `Apagar todos os meus dados?`, described by the body (what goes, `Agora: {n} notas, {n} áudios, {n} links ativos.`, `Fica: seu login e suas passkeys.`, `Não dá para desfazer.`), `Cancelar` focused on open, Escape cancels, `Apagar tudo` **disabled unless the field is exactly `APAGAR`** (`isEraseWord`), then `eraseAll('APAGAR')` → `clearLocalData()` → `window.location.assign('/')` with `aria-busy` + `Apagando…`; a server or local failure keeps the dialog with `eraseError` as `role="alert"`, the field emptied and nothing local cleared.
- `SettingsPage`: `PrivacyCard` right before `AiCard`, the page owning the two doors; the placeholder `.sess-header` heading and its CSS rule are gone; `AiCard.tsx` is untouched.
- No new package (**D-11 informational checkpoint — none new**).

## TDD evidence (RED → GREEN → REFACTOR)

Every run's full output is under `/tmp/opencode/05-07/` (the log names below). Excerpts are verbatim. No commit was made by this executor (hard override #1): the `test(05-07)` → `feat(05-07)` → `refactor(05-07)` sequence is the orchestrator's to write; this section is the durable record.

### Task 1 — `PrivacyCard`: links with revoke, exports with the audio notice

**RED, first run** (`cd frontend && npx vitest run src/features/privacy src/features/settings`, `red-task1.log`, exit 1) — `PrivacyCard.test.tsx` failed at import resolution (a load failure, not a test failure), while the two SettingsPage target tests failed on their assertions:

```
 ❯ src/features/privacy/PrivacyCard.test.tsx (0 test)
 FAIL  src/features/privacy/PrivacyCard.test.tsx [ src/features/privacy/PrivacyCard.test.tsx ]
Error: Failed to resolve import "./PrivacyCard" from "src/features/privacy/PrivacyCard.test.tsx". Does the file exist?
 ❯ src/features/settings/SettingsPage.test.tsx (3 tests | 2 failed) 444ms
Error: expect(element).toHaveClass("panel priv-card")
Expected the element to have class:
  panel priv-card
Received:
  settings
 Test Files  2 failed | 3 passed (5)
      Tests  2 failed | 33 passed (35)
```

**RED, assertion-level run** (`red-task1c.log`, after creating `PrivacyCard.tsx` as an empty scaffold `export {}` — no production line — and moving the stylesheet reads into the test bodies so a missing `privacy.css` fails a test instead of the collection; exit 1):

```
 ❯ src/features/privacy/PrivacyCard.test.tsx (22 tests | 22 failed) 6243ms
 ❯ src/features/settings/SettingsPage.test.tsx (3 tests | 2 failed) 252ms
Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined.   (13 tests rendering the scaffold)
TestingLibraryElementError: Unable to find role="region" and name "Links compartilhados ativos"                                                     (× 6)
Error: ENOENT: no such file or directory, open '…/frontend/src/features/privacy/privacy.css'                                                      (× 3)
Error: expect(element).toHaveClass("panel priv-card") … Received: settings                                                                             (× 2)
AssertionError: expected '/* Ajustes tab (Sketch 006): breathin…' not to match /\.settings \.sess-header/
 Test Files  2 failed | 3 passed (5)
      Tests  24 failed | 33 passed (57)
```

Semantic assessment: valid RED — every target test fails inside its body on the planned behaviour (the card does not exist, the stylesheet does not exist, the page still renders the placeholder heading, the placeholder CSS rule is still there); no import, collection or fixture fault remains; the 33 passes are pre-existing tests (AiCard, AppearanceCard, `privacy/api.test.ts`, one SettingsPage test).

**GREEN** (`green-task1c.log`, same command, exit 0): `Test Files 5 passed (5)` · `Tests 57 passed (57)` (24 before). Two intermediate runs were test-side faults of mine, not code: `green-task1.log` (6 failed) — my `openConfirm` helper never rendered the card; `green-task1b.log` (1 failed) — I expected one button named `Revogar` while the confirm's danger button shares the name (the truth pinned is "one quiet `.priv__danger` left").
Gate 2: `npm run check:i18n` → `check-i18n: ok`; `npx eslint …` → first run exit 1 (`'failed' is defined but never used` — a leftover prop on `LinkRow`), removed, exit 0; `npx prettier --check …` → `All matched files use Prettier code style!`; `npx tsc --noEmit` → `Terminated` (exit 143) × 4 + the direct entry × 1 (Gate status #2).

**REFACTOR:** `LinkRow`, `RevokeConfirm` and `Block` sub-components as planned (they were in GREEN's shape already); the other rows' `Revogar` truly `disabled` while a revoke is in flight (it was `aria-disabled` only — a tap could have moved the confirm to another row); `settings.css` comment states the `.ai-card__*` rules are shared. Still green.

### Task 2 — `TransparencyDrawer`: the three processors

**RED** (`red-task2b.log`, `TransparencyDrawer.tsx` as an empty scaffold; exit 1):

```
 FAIL  … TransparencyDrawer > is a modal bottom sheet named Quem processa seus dados … (and 8 more drawer tests)
Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined.
 FAIL  … privacy.css · processors drawer > uses design tokens only; the policy link is a 44 px target …
AssertionError: expected '/* Privacidade e dados (Sketch 009, C…' to match /\.proc__link\s*\{[^}]*min-height:\s*…/s
 FAIL  … SettingsPage > Quem processa seus dados opens the transparency drawer (C12) …
TestingLibraryElementError: Unable to find role="dialog" and name "Quem processa seus dados"
 Test Files  2 failed | 4 passed (6)
      Tests  11 failed | 57 passed (68)
```

(A first RED run, `red-task2.log`, had the same counts with two of my tests not rendering the drawer; they were fixed to open it and RED re-run — both runs are test-body failures, never a load fault.) Semantic assessment: valid RED — the 9 render tests on the scaffold, the stylesheet assertion, and the page not mounting a dialog.

**GREEN** (`green-task2c.log`, same command, exit 0): `Test Files 6 passed (6)` · `Tests 68 passed (68)`. Intermediate `green-task2.log` (5 failed) and `green-task2b.log` (2 failed) were test-side: a `getByText` inside a `find` (throws on the non-matching items → `queryByText`), two Groq links matching `/Política de privacidade/`, the focus-return assertion placed before the unmount (with a mock `onClose` focus can only return on unmount — the page test, where `onClose` really unmounts, passed), a second render never unmounted, and a wrong expectation that the OpenAI STT code has no terms entry (`openai` is in `privacy.terms`; its name shows as the code because `ai.providers` lacks it).
Gate 2: `check-i18n: ok`; `npx eslint …` exit 0; `prettier --check …` clean; `npx tsc --noEmit` → `Terminated` × 3 (one more under `nice`, 7 s).

**REFACTOR:** one `ProcessorRow({ name, badge, local, body, retention, link })` fed by the pure `retentionOf(local, zdr)` and `termsOf(code, local)`. Still green.

### Task 3 — `EraseDialog`: the typed `APAGAR` gate and the local half

**RED** (`red-task3b.log`, `EraseDialog.tsx` as an empty scaffold; exit 1):

```
 FAIL  … EraseDialog > is an alertdialog named Apagar todos os meus dados? … (and 6 more dialog tests)
Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined.
 FAIL  … isEraseWord > is an exact match: the word and nothing else — no trim, no case folding, no extra character
TypeError: isEraseWord is not a function
 FAIL  … privacy.css · erase dialog > puts the erase confirm on the soft danger surface …
AssertionError: expected '/* Privacidade e dados (Sketch 009, C…' to match /\.confirm--erase\s*\{[^}]*background…/s
 FAIL  … SettingsPage > Apagar todos os meus dados opens the erase dialog (C13) …
TestingLibraryElementError: Unable to find role="alertdialog" and name "Apagar todos os meus dados?"
 Test Files  2 failed | 5 passed (7)
      Tests  10 failed | 68 passed (78)
```

(A first RED run, `red-task3.log`, was a parser fault of mine — a missing brace in a helper, `SyntaxError: ',' expected. (102:75)` — INVALID_RED; fixed and re-run before any production line.) **Second RED for the inline placement** (`red-task3-card.log`, `-t "eraseOpen swaps"`, exit 1): `Tests 1 failed | 22 skipped (23)` — `Unable to find role="alertdialog" and name "Apagar todos os meus dados?"` (the card did not render the dialog in its Apagar tudo block yet). Semantic assessment: valid RED on both.

**GREEN** (`green-task3e.log`, same command, exit 0): `Test Files 7 passed (7)` · `Tests 79 passed (79)`. Intermediate `green-task3.log` (2 failed) and `green-task3b.log` (1 failed) were test-side: `toHaveAccessibleDescription` given an element instead of a string, the focus assertion against the pre-dialog door element (the door is re-created when the dialog closes), and `apagar` + `APAGAR` typed without clearing (the field read `apagarAPAGAR` — the gate correctly held). Gate 2: `check-i18n: ok`; `prettier --check …` clean; `npx eslint …` → one unused test import (removed) and the `isEraseWord` rule conflict (Gate status #1, kept); `npx tsc --noEmit` → `Terminated` × 4.

**REFACTOR:** `isEraseWord` is the pure helper with its own test (8 cases), as planned. The reduced-scope type-check run after it caught three real type errors — `known?.map(...)` returning `undefined` into a `| null` state and two `[0]` indexes under `noUncheckedIndexedAccess` — fixed (`known === null ? known : known.map(...)`, a `first()` helper), and `check:i18n` then flagged the helper's generic `<T>` as a JSX tag (the script's heuristic) — replaced with a concrete `HTMLElement[]`. Still `79 passed (79)`.

## Final verify outputs (Task 3, verbatim)

`cd frontend && npx vitest run src/features/privacy src/features/settings && npm run check:i18n && npx tsc --noEmit && npx eslint src/features/privacy src/features/settings && npx prettier --check src/features/privacy src/features/settings`:

```
 Test Files  7 passed (7)
      Tests  79 passed (79)
   Duration  14.86s
check-i18n: ok
Terminated
chain exit=143
```

The chain stops at `tsc` (Gate status #2). The two remaining parts, run on their own on the same tree:

```
$ npx eslint src/features/privacy src/features/settings
…/frontend/src/features/privacy/EraseDialog.tsx
  25:17  error  Fast refresh only works when a file only exports components. …  react-refresh/only-export-components
✖ 1 problem (1 error, 0 warnings)            → exit 1 (Gate status #1)
$ npx prettier --check src/features/privacy src/features/settings
All matched files use Prettier code style!    → exit 0
```

## Plan-level verification

- `cd frontend && npx vitest run` → exit 0: `Test Files 76 passed (76)` · `Tests 790 passed (790)` (`verify-vitest-all2.log`). A first full run had one failure outside this plan — `NoteSheet.test.tsx > renders the ✦ action row …` (`expected "localPatterns" to be called 1 times, but got 0 times`), a timing assertion in a file that imports nothing this plan changed; it passed alone (43/43) and in the second full run.
- `npm run build` → exit 0 (`✓ built in 824ms`, `precache 17 entries`). `npm run check:i18n` → `check-i18n: ok`. `npx prettier --check .` → `All matched files use Prettier code style!`.
- `npx eslint .` → exit 1, the single `isEraseWord` item (Gate status #1). `npx tsc --noEmit` → `Terminated`, exit 143 (Gate status #2); the reduced-scope run of the same compiler → exit 0.
- `grep -rn "privacyTitle" frontend/src` → no output. `grep -n "PrivacyCard\|AiCard" frontend/src/features/settings/SettingsPage.tsx` → `<PrivacyCard` at line 36, `<AiCard />` at line 46.
- Acceptance greps: `PrivacyCard.tsx` has `getDataSummary` / `listShares` / `revokeShare` / `downloadExport` (8 hits) and `role="alertdialog"` (1); `TransparencyDrawer.tsx` has `DrawerShell` (4), `processors.storage` (3), `privacyLink` (1), `noopener noreferrer` (1); `EraseDialog.tsx` has `role="alertdialog"`, `eraseAll(`, `clearLocalData()` and `disabled={!ready` (as `disabled={!ready || busy}` — the exact-word gate plus the in-flight lock).
- CSS: `privacy.css` has no hex / rgb literal (asserted by three tests); `.settings .sess-header` is gone from `settings.css` while every `.ai-card__*` rule keeps its name (asserted).

## D-11 record (informational)

**Pinned package list: none new.** Only what is installed: React 19, `idb` 8.0.4 and `fake-indexeddb` 6.2.9 (already in `devDependencies` for `idb.test.ts`), Testing Library, `Intl`. No `npm install`, no `pip install` was run; `package.json` and the lockfile are untouched.

## Deviations from Plan

**1. [Rule 3 — blocking; NOT auto-fixed because hard overrides #2 / #5 forbid both fixes] `npx eslint …` cannot pass on the prescribed deliverable.**
- **Found during:** Task 3 gate 2, the Task 3 verify chain and the plan-level `npx eslint .`.
- **Issue:** the plan's artifact contract places `isEraseWord` in `EraseDialog.tsx`; the project rule `react-refresh/only-export-components` (a gate, zero exceptions under `src`) refuses a non-component export from a component file. The clean fix is a new `.ts` module — outside `<files_boundary>`; the other is an `eslint-disable` — a weakened gate.
- **Exact output:** quoted under Gate status #1.
- **Resolution (orchestrator, after the executor returned — approved deviation, plan gap):** option (a): `isEraseWord` moved to the new module `frontend/src/features/privacy/eraseWord.ts` (the repo convention for non-component helpers); `EraseDialog.tsx` imports it, `EraseDialog.test.tsx` imports it from `./eraseWord`. No behaviour change (the helper keeps its own 8-case test and every gate assertion), no `eslint-disable`, no weakened gate. `npx eslint .` → exit 0.

**2. [environment — hard override #4] `npx tsc --noEmit` is SIGTERM'd by the box under memory pressure.**
- **Found during:** every gate (Tasks 1–3) and the plan-level verification — 13 runs of the prescribed command, 30 s apart, plus one under `nice` and one via the compiler entry.
- **Exact output of the prescribed command:** `Terminated` / exit 143, 7–15 s in; the memory trace under Gate status #2 (`memory.current` 1676 → 1999 MiB of 2048, `oom_kill 0`).
- **Evidence used instead:** the same compiler, the same `tsconfig.json` (`extends`), `include` narrowed to this plan's two folders + the test setup — exit 0, 0 diagnostics, in 9 s. It is reported as a diagnostic, not as the prescribed gate; **Resolution (orchestrator):** the prescribed `npx tsc --noEmit` was re-run on the quiet box after the executor returned (no sibling process, `memory.current` 1301 MiB before) → **exit 0, no diagnostics**. The kills were the cgroup watchdog under the executor's own ~500 MiB footprint, not the code.

**3. [design — within the plan's prose] The erase dialog renders inside the card while the page owns `eraseOpen`.** The UI spec places C13 "inline in C11" and the sketch swaps the door for the dialog in the Apagar tudo block; the card already holds the summary the dialog shows. `PrivacyCard` therefore takes `eraseOpen` / `onCloseErase` besides `onOpenErase` (the artifact's `onOpenErase` is kept) and the card moves focus back to the door when the dialog closes (the door is re-created, so the dialog's own focus-return cannot reach it).

**4. [boundary — strings outside this plan] Three labels could not be the spec's literal text** because `i18n/pt-BR/privacy.ts` (plan 05-03's file) carries no string for them: the processors `<ol>` is labelled `Transparência` (not `Processadores`); the policy link reads `Política de privacidade da Groq API` (the one provider-name source, `providerName`, with the IA card); and a 24 h link that expired but is not yet pruned shows `Expira em {date}` with a past date and keeps its revoke (no `Expirado` state). A one-key addition each to `privacy.ts` would restore the sketch's exact wording.

---

**Total deviations:** 4 (2 reported gates — one plan/lint conflict, one environmental — both resolved by the orchestrator after the executor returned; 1 design clarification inside the plan's prose; 1 string-boundary note). **Impact on plan:** every deliverable of the plan exists and every gate is green on the resolved tree (orchestrator re-run: `eslint .` 0, `prettier --check .` clean, `check:i18n` ok, `tsc --noEmit` 0, `vitest run` 790/790).

## Issues Encountered

- `jsdom` 31's `location.assign` cannot be spied on (`Cannot redefine property: assign`), but the `window.location` descriptor is configurable in this environment: the tests swap the object for one with a mock `assign` (the two test files carry the same ten-line helper; a shared test util would be a new file outside the boundary).
- My RED runs needed two passes per task (an unresolved import / an empty scaffold, a parser slip, two helpers that did not render) so the SUMMARY could quote test-body failures rather than load faults; no production line was written before a failing test existed.
- The first whole-suite run hit a timing flake in `NoteSheet.test.tsx` (outside this plan) under the loaded box; it passed alone and in the second full run.

## Known Stubs

None.

## TDD Gate Compliance

No commit was made by this executor (hard override #1: the orchestrator commits each plan after the wave), so the `test(05-07)` → `feat(05-07)` → `refactor(05-07)` commit sequence is the orchestrator's to write; the RED → GREEN → REFACTOR evidence above is the durable record.

## Hand-off for 05-08 (e2e) and the verifier

```ts
// features/privacy/PrivacyCard.tsx
<PrivacyCard
  transparencyOpen={doors.transparency}   // aria-expanded on the row button
  transparencyId={drawerId}               // aria-controls → the wrapper id of the drawer
  onOpenTransparency={() => toggle()}     // the page toggles and mounts / unmounts the drawer
  eraseOpen={doors.erase}                 // the dialog replaces the Apagar todos os meus dados door
  onOpenErase={() => open()}              // the page sets erase: true
  onCloseErase={() => close()}            // Cancelar / Escape: the page sets erase: false; focus returns to the door
/>
// features/privacy/TransparencyDrawer.tsx
<TransparencyDrawer id={drawerId} onClose={…} />   // reads useAiConsent().status (fetches once while unknown); Fechar / Escape / backdrop → onClose; focus in on Fechar, back to the opener on unmount
// features/privacy/EraseDialog.tsx
<EraseDialog summary={summary} onCancel={…} onErased?: () => void />   // eraseAll('APAGAR') → clearLocalData() → window.location.assign('/'); a failure keeps it with eraseError and the field empty
isEraseWord(value: string): boolean                                    // from './eraseWord' (features/privacy/eraseWord.ts): exact match, no trim, no case folding
```

- **Selectors for the e2e:** card `section.priv-card[aria-labelledby]`; blocks are regions by `h4` name (`Links compartilhados ativos`, `Exportar dados`, `Transparência`, `Apagar tudo`); link rows `.priv__link` (`.priv__link-label`, `.priv__link-meta`), quiet revoke `.priv__danger[data-revoke]`, revoked badge `.ai-card__badge`; the revoke confirm is the `role="alertdialog"` named `Revogar este link?`; exports `Exportar JSON` / `Exportar Markdown` (`aria-busy` while one runs); the audio notice is the `role="status"` `.priv__notice` inside `Exportar dados` (absent when `audio_files === 0`); the row button `Quem processa seus dados` (`aria-expanded` / `aria-controls`); the drawer is the `role="dialog"` named `Quem processa seus dados` with the list `Transparência`, items `.proc__item`, links `.proc__link[target=_blank][rel="noopener noreferrer"]`; the erase door `Apagar todos os meus dados` (`.priv__danger`); the dialog is the `role="alertdialog"` named `Apagar todos os meus dados?` with `input[type=text]` labelled `Digite APAGAR para confirmar`, `Cancelar` focused first and `Apagar tudo` disabled until exactly `APAGAR` (`aria-busy` + `Apagando…` in flight); success clears the four IndexedDB stores and navigates to `/`.
- **Dates** are the device clock's (`Intl` pt-BR: `25 de dez. 22:41`, `26 de dez.`); tests build fixtures with local-time ISO so they read the same in every TZ.
- **The load** is one `Promise.all([getDataSummary(), listShares()])`: a failure of either is `status.loadError` + `Tentar de novo` for the whole card.
- **Strings** are all from `strings.privacy` / `strings.ai.settings` / `strings.share.docTitle` / `strings.common`; the `›` chevron is a module-level literal (`CHEVRON`), never JSX text.

## Self-Check: PASSED

- Every file in `files_modified` exists on disk (`[ -f ]` on each of the 11 + this SUMMARY); the working tree shows exactly those 11 (` M` × 3, `??` × 8, the 11th being the orchestrator's `eraseWord.ts`) and nothing else; `dist/` is ignored.
- Frontmatter parses as YAML (phase, plan, wave 2, `depends_on`, the plan's four requirement IDs, `status: complete` after the orchestrator's resolution, `actuals`, four coverage entries all `pass` on the resolved tree).
- No git write command was run; no file outside `<files_boundary>` was modified; no new package.

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-28*
