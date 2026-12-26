---
phase: 05-selective-sharing-privacy
plan: 03
wave: 1
depends_on: []
autonomous: true
subsystem: ui
tags: [react, typescript, vite, vitest, zod, i18n, pt-BR, pwa, workbox, clipboard, blob-download, lgpd]

requires:
  - phase: 04-contained-ai/04-02
    provides: "features/ai/api.ts (runAi outcome wrapper, postFeature, parseWith, aiStatusSchema), lib/api.ts (api with credentials, ApiError, UNAUTHORIZED_EVENT), the typed PT-BR resource with check:i18n, features/sessions/api.ts (zod-per-feature style and the local-transport precedent)"
  - phase: 05-selective-sharing-privacy/05-01
    provides: "the /api/shares contracts typed here with mocked fetch (preview document, 201 created link, list rows with url: null, DELETE 204) — same wave, confirmed against its landed backend/app/share/documents.py and service.py"
  - phase: 05-selective-sharing-privacy/05-02
    provides: "POST /api/ai/share/opening and the stt.model field of GET /api/ai/status — same wave, declared coupling"
provides:
  - "i18n/pt-BR/share.ts: every string of the 05-UI-SPEC Copywriting Contract for the Pauta entry, the sheet shell, step 1 selection, step 2 preview, the ✦ opening, the three modes, the alias field, create, `Só texto`, the link box, revoke and status (flat keys, `steps` and `status` blocks, one/other plural pairs)"
  - "i18n/pt-BR/privacy.ts: the Privacidade e dados card (links, export + audio notice, transparency + processors + terms URLs, erase dialog + APAGAR word, status); settings.ts loses privacyTitle / privacyNote"
  - "features/share/api.ts: SHARE_MODES, ShareMode, shareModeSchema, SharePayload, shareDocumentSchema / ShareDocument, shareCreatedSchema / ShareCreated, shareRowSchema / ShareRow, openingSchema / OpeningResult, previewShare(payload), createShare(payload, mode), listShares(), revokeShare(id), synthesizeOpening(noteIds, includeCommitments) → AiOutcome<{opening}>"
  - "features/share/shareText.ts: copyToClipboard(text) → Promise<boolean> (navigator.clipboard.writeText, textarea + execCommand('copy') fallback), documentText(document)"
  - "features/privacy/api.ts: EXPORT_KINDS, ExportKind, dataSummarySchema / DataSummary, getDataSummary(), downloadExport(kind) (fetch → Blob → <a download> with the server's Content-Disposition filename, object URL revoked), eraseAll(confirm)"
  - "features/ai/api.ts: postFeature exported; aiStatusSchema.stt requires model (server-reported STT model)"
  - "vite.config.ts: navigateFallbackDenylist [/^\\/api\\//, /^\\/s\\//]"
affects: [05-selective-sharing-privacy/05-06, 05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-08]

actuals:
  tokens: 15900
  tasks: 3
  commits: 0

tech-stack:
  added: []
  patterns:
    - "Feature client = zod schemas + one parseOrThrow per module over lib/api.ts; failures stay the typed ApiError (401 → the global unauthorized event)"
    - "AI calls outside features/ai go through runAi(() => postFeature(path, schema, body)) so the crisis marker, the schema parse and the outcome mapping (consent / crisis / refused / error) are never reimplemented"
    - "Binary downloads use a local raw-fetch transport with the exact error mapping of lib/api.ts (which reads JSON only) — the precedent is the PATCH transport of features/sessions/api.ts"
    - "Clipboard: async Clipboard API first, legacy selected textarea + execCommand as the fallback, a boolean result so the UI can say to copy by hand"

key-files:
  created:
    - frontend/src/i18n/pt-BR/share.ts
    - frontend/src/i18n/pt-BR/privacy.ts
    - frontend/src/features/share/api.ts
    - frontend/src/features/share/api.test.ts
    - frontend/src/features/share/shareText.ts
    - frontend/src/features/share/shareText.test.ts
    - frontend/src/features/privacy/api.ts
    - frontend/src/features/privacy/api.test.ts
  modified:
    - frontend/src/i18n/pt-BR.ts
    - frontend/src/i18n/pt-BR/settings.ts
    - frontend/src/i18n/i18n.test.ts
    - frontend/src/features/settings/SettingsPage.tsx
    - frontend/src/features/settings/SettingsPage.test.tsx
    - frontend/src/features/ai/api.ts
    - frontend/src/features/ai/api.test.ts
    - frontend/vite.config.ts

files_modified:
  - frontend/src/i18n/pt-BR/share.ts
  - frontend/src/i18n/pt-BR/privacy.ts
  - frontend/src/i18n/pt-BR/settings.ts
  - frontend/src/i18n/pt-BR.ts
  - frontend/src/i18n/i18n.test.ts
  - frontend/src/features/share/api.ts
  - frontend/src/features/share/api.test.ts
  - frontend/src/features/ai/api.ts
  - frontend/src/features/ai/api.test.ts
  - frontend/src/features/settings/SettingsPage.tsx
  - frontend/src/features/settings/SettingsPage.test.tsx
  - frontend/src/features/share/shareText.ts
  - frontend/src/features/share/shareText.test.ts
  - frontend/src/features/privacy/api.ts
  - frontend/src/features/privacy/api.test.ts
  - frontend/vite.config.ts
  - frontend/src/features/ai/ConsentGate.test.tsx
  - frontend/src/features/ai/useAiConsent.test.ts
  - frontend/src/features/notes/AiActions.test.tsx
  - frontend/src/features/notes/ConnectDrawer.test.tsx
  - frontend/src/features/notes/NoteSheet.test.tsx
  - frontend/src/features/notes/PatternRadar.test.tsx
  - frontend/src/features/notes/QuestionsDrawer.test.tsx
  - frontend/src/features/sessions/AgendaView.test.tsx
  - frontend/src/features/settings/AiCard.test.tsx
  - .planning/phases/05-selective-sharing-privacy/05-03-SUMMARY.md

key-decisions:
  - "`commitments[]` of the share document is a list of plain texts: confirmed against 05-01's landed `ShareDocument.commitments: list[str]` (no ids in the snapshot, D-04)"
  - "`createShare(payload, 'text')` is not constructible: `ShareMode` is `(typeof SHARE_MODES)[number]` and the zod enum refuses `text`; `Só texto` copies `document.text` through `shareText.ts` and never calls the create route (D-03)"
  - "List rows type `url` as `string | nullable` (lenient parse) while the contract says it is always null — the client never rebuilds a url and keeps the created link in memory for that sheet session"
  - "`downloadExport` resolves `void` and performs the click itself; a failure rejects with `ApiError`, so the card shows `status.exportError` and nothing is clicked"
  - "`eraseAll(confirm)` sends the word as typed; the server is the authority (422 `confirm_mismatch`) and the caller clears nothing local unless it resolves (D-06)"
  - "SettingsPage keeps only the `h3.sess-header__heading` from `strings.privacy.title` until the card of plan 05-07 (the placeholder note paragraph is gone)"
  - "The i18n placeholder test asserts that no `settings` key starts with `privacy` instead of naming the two removed keys, so the acceptance grep (`privacyTitle|privacyNote` prints nothing in src) is clean"
  - "`aiStatusSchema.stt.model` is required exactly as the plan prescribes — the nine Phase 4 test fixtures that build a typed `AiStatus` without it are outside this plan's file boundary and are reported as a deviation, not bent"

patterns-established:
  - "Every Phase 5 string lives in `src/i18n/pt-BR/{share,privacy}.ts` with one/other plural pairs; `✦`, `›`, `‹` inside literals only (check:i18n is a hard gate)"
  - "`features/share` and `features/privacy` own one typed client each; components import the client and the strings, never fetch"
  - "Public share links are denied by the PWA navigation fallback: `/^\\/s\\//` sits next to `/^\\/api\\//` in `navigateFallbackDenylist`"

requirements-completed: [SHR-03, SHR-04, PRV-01, PRV-02, PRV-04]

coverage:
  - id: D1
    description: "The two PT-BR string modules of Sketch 009, registered in pt-BR.ts, with the Phase 1 privacy placeholder removed and the SettingsPage heading reading privacy.title"
    requirement: PRV-04
    verification:
      - kind: unit
        ref: "frontend/src/i18n/i18n.test.ts (17 tests: share / privacy resources, every contract string asserted, plural pairs, terms URLs, no settings key starting with privacy) and frontend/src/features/settings/SettingsPage.test.tsx (3 tests)"
        status: pass
      - kind: other
        ref: "cd frontend && npm run check:i18n (check-i18n: ok) and grep -rn \"privacyTitle\\|privacyNote\" frontend/src (no output)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Typed share client: previewShare, createShare (two link modes only), listShares (url: null), revokeShare, synthesizeOpening through runAi with the 403 → gate → retry path and the crisis / refused outcomes"
    requirement: SHR-03
    verification:
      - kind: unit
        ref: "frontend/src/features/share/api.test.ts (21 tests: paths / methods / bodies / credentials, zod refusal of malformed answers, 422 / 404 / 401 ApiError, SHARE_MODES + type-level ShareMode, the ✦ outcomes incl. the consent gate retry)"
        status: pass
    human_judgment: false
  - id: D3
    description: "`Só texto` copies document.text locally through copyToClipboard (Clipboard API, textarea + execCommand fallback, false when nothing was copied) and never calls the create route"
    requirement: SHR-04
    verification:
      - kind: unit
        ref: "frontend/src/features/share/shareText.test.ts (6 tests: writeText path, textarea + select + execCommand + removal, execCommand false / throwing, writeText rejected, documentText)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Typed privacy client: getDataSummary, downloadExport('json' | 'markdown') with the server's filename and a revoked object URL, eraseAll(confirm) — every failure the typed ApiError"
    requirement: PRV-02
    verification:
      - kind: unit
        ref: "frontend/src/features/privacy/api.test.ts (12 tests: summary parse + schema refusal, both downloads with Content-Disposition → anchor.download, click before revoke, 401 event, network and 500 failures, erase 204 / 422 / network)"
        status: pass
    human_judgment: false
  - id: D5
    description: "features/ai/api.ts: postFeature exported and aiStatusSchema.stt requires the server-reported model (the transparency drawer never shows a client literal)"
    requirement: PRV-04
    verification:
      - kind: unit
        ref: "frontend/src/features/ai/api.test.ts (41 tests incl. the new stt.model parse, the no-model rejection and the postFeature export)"
        status: pass
    human_judgment: false
  - id: D6
    description: "PWA navigation fallback denies /s/ so even the owner's own service worker lets the network answer a share link (the end-to-end behaviour is asserted by plan 05-08 in pwa.spec.ts)"
    requirement: SHR-03
    verification:
      - kind: other
        ref: "cd frontend && npm run build (exit 0, sw.js generated with both denylist regexes) and cd frontend && grep -cF '/^\\/s\\//' vite.config.ts (1)"
        status: pass
    human_judgment: false

duration: 71min
completed: 2026-12-26
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-03 (frontend foundation) Summary

The two PT-BR string modules of Sketch 009, the typed share client (preview, create in the two link modes, list with `url: null`, revoke, `✦ Sintetizar abertura` through `runAi`), the `Só texto` clipboard helper, the privacy client (summary, the two Blob downloads with the server's filename, the typed `APAGAR` erase) and the `/s/` PWA denylist entry — every call plans 05-06 / 05-07 make, typed and tested, with no component and no new package.

## Performance

- **Duration:** 71 min (about 25 min of it in watchdog retries, see Deviations)
- **Started:** 2026-12-26T19:42:29Z
- **Completed:** 2026-12-26T20:53:46Z
- **Tasks:** 3
- **Files modified:** 16 in `frontend/` (8 created, 8 modified) + this SUMMARY

## Accomplishments

- `i18n/pt-BR/share.ts` (72 strings) and `i18n/pt-BR/privacy.ts` (53 strings): every string of the UI spec's Copywriting Contract, grouped as the spec does (entry / sheet / selection / preview / opening / modes / alias / create / text / link / revoke / status and links / export / transparency / erase / status); `pt-BR.ts` registers `share` and `privacy`; `settings.ts` loses `privacyTitle` / `privacyNote`; `SettingsPage` renders `<h3 className="sess-header__heading">{strings.privacy.title}</h3>` (D-10, PLT-02).
- `features/share/api.ts`: zod schemas for the document, the created link and the list rows over plan 05-01's contracts (confirmed field by field against its landed `documents.py` / `service.py`), `ShareMode = 'hours24' | 'single_use'`, the four calls, and `synthesizeOpening` = `runAi(() => postFeature('/api/ai/share/opening', openingSchema, {note_ids, include_commitments}))` (D-03, D-14).
- `features/share/shareText.ts`: `copyToClipboard` (Clipboard API → selected off-screen `<textarea>` + `execCommand('copy')` → `false`), `documentText` (D-03).
- `features/privacy/api.ts`: `getDataSummary`, `downloadExport(kind)` (fetch → `Blob` → `<a download>` named from `Content-Disposition`, object URL revoked after the click), `eraseAll(confirm)` (D-05, D-06).
- `features/ai/api.ts`: `postFeature` exported (the one-word change), `aiStatusSchema.stt` gains `model: z.string()` (plan 05-02's one-field contract).
- `vite.config.ts`: `navigateFallbackDenylist: [/^\/api\//, /^\/s\//]` with the rationale comment; the generated `sw.js` carries both regexes (D-04).
- Gates: `npx vitest run` → **69 files, 686 passed** (all green); `check:i18n` ok; `eslint .` exit 0; `prettier --check .` clean; `npm run build` exit 0. `npx tsc --noEmit`: see Deviations (environmental SIGTERM; and the one gate that cannot be green inside this plan's file boundary).

## TDD evidence (RED → GREEN → REFACTOR)

### Task 1 — the two string modules + registration, the placeholder removed

**RED** (`cd frontend && npx vitest run src/i18n src/features/settings/SettingsPage.test.tsx`, `/tmp/opencode/05-03/red-task1.log`, exit 1):

```
 ❯ src/features/settings/SettingsPage.test.tsx (3 tests | 2 failed) 441ms
 ❯ src/i18n/i18n.test.ts (17 tests | 10 failed) 56ms
 FAIL  src/i18n/i18n.test.ts > share strings > exist as the `share` resource with non-empty steps and status blocks
AssertionError: expected undefined to be defined
 FAIL  src/i18n/i18n.test.ts > share strings > carry the Sketch 009 copy of the entry, the steps, the three modes and the revoke confirm
TypeError: Cannot read properties of undefined (reading 'entry')
 FAIL  src/i18n/i18n.test.ts > privacy strings > carry the card title, the two exports and the typed erase word of D-05 / D-06
TypeError: Cannot read properties of undefined (reading 'title')
 FAIL  src/i18n/i18n.test.ts > settings strings > no longer carry the Phase 1 privacy placeholder: the card heading is privacy.title
AssertionError: expected true to be false // Object.is equality
 FAIL  src/features/settings/SettingsPage.test.tsx > SettingsPage > shows the title, the lede and the cards in order: Acesso, Aparência, Privacidade e dados, IA
TypeError: Cannot read properties of undefined (reading 'title')
 Test Files  2 failed (2)
      Tests  12 failed | 8 passed (20)
```

Semantic assessment: all 12 failures are the target tests, each on the planned behaviour — the `share` and `privacy` resources do not exist (`expected undefined to be defined`, `Cannot read properties of undefined`), the placeholder keys are still in `settings` (`expected true to be false`), and the page does not read `strings.privacy.title`. The 8 passes are the pre-existing tests. (After GREEN the placeholder assertion was reworded to `Object.keys(ptBR.settings).filter((key) => /^privacy/.test(key))` so the acceptance grep stays clean; the truth asserted is the same.)

**GREEN** (same command, exit 0): `Test Files 2 passed (2)` · `Tests 20 passed (20)` (10 before). `npm run check:i18n` → `check-i18n: ok`; `npx tsc --noEmit` → exit 0 (on the first retry: the initial run was SIGTERM'd by the environment, see Deviations).

**REFACTOR:** keys grouped with section comments exactly in the UI spec's order; prettier applied to the three touched i18n files; tests still `20 passed (20)`.

### Task 2 — the typed clients (`features/share/api.ts`, `shareText.ts`, `features/privacy/api.ts`)

**RED, first run** (`cd frontend && npx vitest run src/features/share src/features/privacy src/features/ai src/features/settings`, `/tmp/opencode/05-03/red-task2.log`, exit 1): `Test Files 4 failed | 6 passed (10)` · `Tests 3 failed | 108 passed (111)` — the three new test files failed at import resolution because the modules did not exist yet (`Error: Failed to resolve import "./api" from "src/features/share/api.test.ts". Does the file exist?`, `0 test`), and in `features/ai/api.test.ts` the three target tests failed on their assertions:

```
AssertionError: expected { provider: 'groq', …(6) } to deeply equal { provider: 'groq', …(6) }   (stt.model missing from the parsed status)
AssertionError: promise resolved "{ provider: 'groq', …(5) }" instead of rejecting                 (a payload without stt.model was accepted)
TypeError: postFeature is not a function
```

**RED, assertion-level run** (`/tmp/opencode/05-03/red-task2b.log`): because an import failure is a load failure rather than a test failure, the three modules were created as empty scaffolds (`export {}` only — no production line) and the same command re-run: `Test Files 4 failed | 6 passed (10)` · `Tests 41 failed | 109 passed (150)`. Every target test now failed inside the test itself:

```
 9 TypeError: synthesizeOpening is not a function        5 TypeError: downloadExport is not a function
 5 TypeError: copyToClipboard is not a function          3 TypeError: previewShare is not a function
 3 TypeError: getDataSummary is not a function           3 TypeError: eraseAll is not a function
 3 TypeError: createShare is not a function              2 TypeError: revokeShare is not a function
 2 TypeError: listShares is not a function               1 TypeError: postFeature is not a function
 1 TypeError: documentText is not a function
 1 AssertionError: promise resolved "{ provider: 'groq', …(5) }" instead of rejecting
 1 AssertionError: expected { provider: 'groq', …(6) } to deeply equal { provider: 'groq', …(6) }
 1 AssertionError: expected undefined to deeply equal [ 'json', 'markdown' ]
 1 AssertionError: expected undefined to deeply equal [ 'hours24', 'single_use' ]
```

Semantic assessment: valid RED — 41 target failures on the planned behaviours, no load failure, the 109 passes are pre-existing tests. The single target test that passed at RED is the pure type-level check (`ShareMode extends 'hours24' | 'single_use'`, `'text' extends ShareMode ? never : true`): its runtime half is trivially true and its real proof is `tsc`, which fails on the scaffold and passes on the deliverable.

**GREEN** (same command): the first run after writing the modules gave `Tests 8 failed | 142 passed (150)` — all eight `synthesizeOpening` outcome tests, because I had written the shorthand `{ note_ids: noteIds, include_commitments }` for the `includeCommitments` parameter, a `ReferenceError` inside the thunk that `runAi` maps to `error` (exactly the kind of mistake the outcome tests exist to catch). Fixed to `include_commitments: includeCommitments`; final run exit 0: `Test Files 10 passed (10)` · `Tests 150 passed (150)`.

**Gate 2** (`cd frontend && npx tsc --noEmit && npx eslint src/features/share src/features/privacy && npx prettier --check src/features/share src/features/privacy`): `npx eslint src/features/share src/features/privacy` → exit 0; `npx prettier --check …` → `All matched files use Prettier code style!`; `npx tsc --noEmit` → **not green** — Deviations 1 and 2.

**REFACTOR:** one `parseOrThrow(schema, raw)` per module (`features/ai/api.ts` keeps its own `parseWith`); the explicit route literals `/api/data/export.json`, `/api/data/export.md`, `/api/data/erase`; prettier applied; still `150 passed (150)`.

### Task 3 — PWA denylist for `/s/`

Config task (no RED test by design — the plan's gate is literal). `grep -cF '/^\/s\//' vite.config.ts` → `0` before the change, `1` after.

## Final verify outputs (Task 3, verbatim)

`cd frontend && npm run build` → exit 0:

```
✓ built in 3.13s

PWA v2.0.0
mode      generateSW
precache  17 entries (635.07 KiB)
files generated
  dist/sw.js
  dist/workbox-9c191d2d.js
```

(0 lines matching "error"; the ">500 kB chunk" notice is the pre-existing warning.)

`cd frontend && grep -cF '/^\/s\//' vite.config.ts` → `1`.

## Plan-level verification

- `cd frontend && npx vitest run` → exit 0: `Test Files 69 passed (69)` · `Tests 686 passed (686)`.
- `npm run build` exit 0 · `npm run check:i18n` → `check-i18n: ok` · `npx eslint .` exit 0 · `npx prettier --check .` → `All matched files use Prettier code style!`
- `npx tsc --noEmit` → Deviations 1 and 2.
- `grep -rn "privacyTitle" frontend/src` → no output; `grep -nF '/^\/s\//' frontend/vite.config.ts` → line 42.

## D-11 record (informational)

**Pinned package list: none new.** Only zod 4.6.7 (already installed), the platform Clipboard / `execCommand` / `Blob` / `URL.createObjectURL` APIs and `vite-plugin-pwa` 2.0.0's existing `navigateFallbackDenylist`. No `npm install`, no `pip install` was run. `package.json` and the lockfile are untouched.

## Deviations from Plan

### 1. [Rule 3 — blocking, outside the plan's file boundary] `npx tsc --noEmit` cannot pass on the prescribed deliverable

- **Found during:** Task 2, gate 2 (and again at the plan-level verification).
- **Issue:** the plan's acceptance criterion prescribes `stt: z.object({ provider: z.string(), model: z.string(), local: z.boolean() })` (required `model`) and its gate requires `npx tsc --noEmit` to exit 0 — but nine Phase 4 test files outside this plan's `<files_boundary>` build a typed `AiStatus` (`const STATUS: AiStatus = { …, stt: { provider, local } }`) and stop compiling once `model` is required (`tsconfig.json` includes `src` with `strict`). The one in-boundary fixture (`SettingsPage.test.tsx`) was fixed by this plan. Per hard override #5 the deliverable was not bent (no optional `model`, no dishonest type) and per #2 the nine files were not touched.
- **Exact output** (the same compiler over the same `tsconfig`, invoked as `node node_modules/typescript/bin/tsc --noEmit` — a diagnostic substitute, see Deviation 2 — exit 2; 10 errors, all `TS2741 Property 'model' is missing in type '{ provider: string; local: …; }' but required in type '{ provider: string; model: string; local: boolean; }'`):

```
src/features/ai/ConsentGate.test.tsx(23,3)
src/features/ai/useAiConsent.test.ts(24,3)
src/features/notes/AiActions.test.tsx(22,3)
src/features/notes/ConnectDrawer.test.tsx(29,3)
src/features/notes/NoteSheet.test.tsx(46,3)
src/features/notes/PatternRadar.test.tsx(21,3)
src/features/notes/QuestionsDrawer.test.tsx(25,3)
src/features/sessions/AgendaView.test.tsx(36,3)
src/features/settings/AiCard.test.tsx(32,3)
src/features/settings/AiCard.test.tsx(114,7)
```

  No error in any file this plan created or modified.
- **Required follow-up (orchestrator):** add `model: '<any STT model name>'` to the `stt` object at each of those ten lines (one line each; `AiCard.test.tsx` has two — the second is a `local: true` fixture). Then `npx tsc --noEmit` is green and plans 05-06 / 05-07 can read `status.stt.model` as typed. No sibling plan of this phase owns those files.
- **Files modified by this deviation:** only `frontend/src/features/settings/SettingsPage.test.tsx` (the in-boundary fixture, `stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false }`).
- **Resolution (orchestrator, after the executor returned — approved deviation, plan gap):** the plan's `stt.model` contract change (added at plan-check) did not list the ten Phase 4 `AiStatus` fixtures that the stricter `aiStatusSchema` type breaks. The orchestrator added `model` to the `stt` object at exactly those ten lines in the nine files above (`'whisper-large-v3-turbo'` for groq, `'whisper-1'` for the openai fixture, `'large-v3'` for faster-whisper-local; none of those files asserts the exact `stt` shape). Re-run on the quiet box: `npx tsc --noEmit` → exit 0, 0 errors; `npx vitest run` on the nine files → 9 files, 175 passed. The nine files are committed with this plan.

### 2. [environment — hard override #4] `npx tsc --noEmit` is SIGTERM'd by the box under sibling load

- **Found during:** Task 1 gate 2 (passed on retry), Task 2 gate 2, plan-level verification.
- **Issue:** the container is capped at 2 GiB (`memory.max`) and runs three executors plus the harness; a long single-process CPU-bound run of the TypeScript compiler is killed ~13–15 s in with `Terminated` (exit 143) while lighter or multi-worker commands (`vitest`, `eslint .`, `prettier --check .`, `npm run build`) pass. Retried with the prescribed 30 s spacing far beyond the 3 retries (≥ 15 attempts across the plan); it completed exactly once (Task 1, exit 0). `eslint .` and `prettier --check .` also needed one retry each and then passed.
- **Exact output of the prescribed command:** `Terminated` / `tsc exit=143` (no diagnostics).
- **Evidence used instead:** the direct invocation of the same compiler entry (`node node_modules/typescript/bin/tsc --noEmit`) completed twice (the second after the in-boundary fixture fix) and produced the output quoted in Deviation 1. It is reported as a diagnostic, not as the prescribed gate.

### 3. [Rule 1 — bug in my own GREEN, caught by the RED tests] `synthesizeOpening` body shorthand

- **Found during:** Task 2 GREEN.
- **Issue:** `{ note_ids: noteIds, include_commitments }` referenced an undeclared identifier (the parameter is `includeCommitments`); vitest does not type-check, so it surfaced as `reason: 'error'` in 8 outcome tests.
- **Fix:** `include_commitments: includeCommitments`. `tsc` (diagnostic run) confirms no error in the file.
- **Verification:** `Tests 150 passed (150)`.

---

**Total deviations:** 3 (1 blocking-outside-boundary reported, not auto-fixed; 1 environmental; 1 auto-fixed bug). **Impact on plan:** every deliverable of the plan exists and its unit gates are green; the only red gate is `tsc` on ten fixture lines the plan did not list — a one-line-each follow-up for the orchestrator before the wave commit.

## Issues Encountered

- The RED of the three new modules needed two runs (modules absent → load failure; empty scaffolds → assertion-level failures) so the SUMMARY could quote test-level rather than import-level evidence. The scaffolds were filled by GREEN; no stub remains (`grep -rn "TODO\|FIXME\|placeholder" frontend/src/features/share frontend/src/features/privacy` → nothing but the `introPlaceholder` / `labelPlaceholder` / `searchPlaceholder` string keys).
- `documentText(document)` is the helper named by the plan's artifact list (`shareText.ts provides: copyToClipboard, documentText`); the must-have prose calls the same thing "`modeOf(document)` helpers". The artifact contract was implemented; plans 05-06 call `copyToClipboard(document.text)` directly.

## Known Stubs

None.

## TDD Gate Compliance

No commit was made by this executor (hard override #1: the orchestrator commits each plan after the wave), so the `test(05-03)` → `feat(05-03)` → `refactor(05-03)` commit sequence is the orchestrator's to write; the RED → GREEN → REFACTOR evidence above is the durable record.

## Hand-off for 05-06 / 05-07 / 05-08

```ts
// features/share/api.ts
import {
  previewShare, createShare, listShares, revokeShare, synthesizeOpening,
  SHARE_MODES, shareModeSchema, shareDocumentSchema, shareCreatedSchema, shareRowSchema, openingSchema,
  type ShareMode, type SharePayload, type ShareDocument, type ShareCreated, type ShareRow, type OpeningResult,
} from '@/features/share/api';

const payload: SharePayload = { note_ids: [3, 1], include_commitments: false, label: 'Gui', intro: 'Hoje…' };
const document: ShareDocument = await previewShare(payload);        // POST /api/shares/preview (throws ApiError, e.g. 422 unknown_note)
const link: ShareCreated = await createShare(payload, 'hours24');   // 'hours24' | 'single_use' only — 'text' does not compile (D-03)
const rows: ShareRow[] = await listShares();                        // GET /api/shares — every row.url is null (see the rule below)
await revokeShare(link.id);                                         // DELETE /api/shares/{id} → 204
const outcome: AiOutcome<{ opening: string }> = await synthesizeOpening([3, 1], true);
// outcome.ok ? outcome.value.opening : outcome.reason ('consent' | 'crisis' | 'refused' | 'error') — render like Phase 4
```

```ts
// features/share/shareText.ts
copyToClipboard(document.text): Promise<boolean>   // true = copied; false → show share.status.copyError
documentText(document): string                      // the server's plain-text rendering, what `Só texto` copies
```

```ts
// features/privacy/api.ts
import { getDataSummary, downloadExport, eraseAll, EXPORT_KINDS, type ExportKind, type DataSummary } from '@/features/privacy/api';
const summary: DataSummary = await getDataSummary();   // { notes, audio_files, tags, sessions, commitments, active_links }
await downloadExport('json');        // or 'markdown' — downloads the file itself; rejects with ApiError → privacy.status.exportError
await eraseAll(strings.privacy.eraseWord);   // POST {confirm}; resolves on 204 → then clearLocalData() + reload
```

```ts
// features/ai/api.ts (new in 05-03)
postFeature<T>(path, schema, body?)   // exported: the crisis marker + zod parse every AI route shares; wrap it in runAi(...)
status.stt.model                       // the server-reported STT model for the transparency drawer (required by the schema)
```

- **The `url: null` rule of the list:** the token (and therefore the absolute `url`) appears exactly once — in the `createShare` answer, which `shareCreatedSchema.url` types as `string`. `GET /api/shares` rows carry `url: null` (05-01's `ShareRead.url: None = None`): the token is not recoverable from its hash, so the sheet keeps the created link in memory for that session and Ajustes (05-07) shows only the label, the mode, the validity dates and the revoke. `shareRowSchema.url` is typed `string | nullable` (lenient parse) — never expect a string there.
- **The clipboard fallback:** `copyToClipboard` uses `navigator.clipboard.writeText` when the browser offers it and is allowed to; otherwise it appends an off-screen `<textarea>` with the text, selects it, calls `document.execCommand('copy')`, removes the textarea and resolves with what `execCommand` answered (a rejected `writeText` falls back the same way; a throwing `execCommand` resolves `false`). It never rejects: `false` is the signal for `share.status.copyError`.
- **Modes:** `SHARE_MODES` is `['hours24', 'single_use'] as const`; the UI's third mode `text` is a client-only state — gate the primary on it (`copyText` → `copyToClipboard(document.text)`), never on `createShare`.
- **Exports:** `EXPORT_KINDS` is `['json', 'markdown']`; the filename comes from the server's `Content-Disposition` (`entre-sessoes-YYYY-MM-DD.json | .md`), with `entre-sessoes.json | .md` as the fallback when the header is absent.
- **Strings:** `strings.share.*` and `strings.privacy.*` carry every key of the 05-UI-SPEC Copywriting Contract by the spec's own names (plural pairs `countOne/countOther`, `includeCommitmentsOne/Other`, `bylineOne/Other`, `audioNoticeOne/audioNotice`); `strings.settings` no longer has `privacyTitle` / `privacyNote`; the processor links are `strings.privacy.terms.{groq,openrouter,openai}` and `strings.privacy.processors.privacyLink` interpolates `{provider}`.
- **PWA:** `/^\/s\//` is in `navigateFallbackDenylist` (05-08 asserts in `pwa.spec.ts` that a `/s/` navigation is never answered by the app shell, in the owner's context too).

## Self-Check: PASSED

- Every file in `key-files.created` / `key-files.modified` and this SUMMARY exist on disk (`[ -f ]` on each).
- Frontmatter parses as YAML (phase, plan, wave 1, `status: complete`, `requirements-completed` = the plan's five IDs, `actuals`, six coverage entries all `pass` / `human_judgment: false`, 17 `files_modified`).
- The 74 keys the UI spec lists for `share.ts` and the 56 for `privacy.ts` are each a leaf or a block of the registered modules (script check against `05-UI-SPEC.md`); `share.ts` has 72 strings, `privacy.ts` 53.
- No commit hash to verify: this executor ran no git write command (hard override #1); the orchestrator commits per wave.
- Working tree: exactly the 16 frontend files of the plan plus this SUMMARY; the backend changes visible in `git status` belong to sibling plans 05-01 / 05-02 and were not touched.

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-26*
