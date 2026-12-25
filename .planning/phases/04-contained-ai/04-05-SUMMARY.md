---
phase: 04-contained-ai
plan: 05
subsystem: testing
tags: [playwright, e2e, axe, wcag, a11y, vitest, fastapi, pytest, local-stack, fake-provider, contained-ai, docs]

requires:
  - phase: 04-contained-ai/04-01
    provides: "the /api/ai/* routes over the fake LLM (canned outputs, crisis lexicon, development-only calls counter)"
  - phase: 04-contained-ai/04-02
    provides: "ConsentGate, CrisisBlock, the Ajustes › IA card, the consent store"
  - phase: 04-contained-ai/04-03
    provides: "the note sheet AI surfaces (organize preview, tag suggestions, radar, connection suggestions, questions drawer)"
  - phase: 04-contained-ai/04-04
    provides: "the Pauta by theme with the order radiogroup"
  - phase: 03-sessions-panel/03-05
    provides: "the local stack runner (STT_PROVIDER=fake), fixtures.ts (seedNotes, openNote, collectPageErrors), the a11y-sessions spec with noViolations/tapTargetsOfAtLeast44"
provides:
  - "e2e/local-stack.ts: LLM_PROVIDER=fake in stackEnv() — every AI tap answers from the canned fake, the crisis lexicon still runs on the input"
  - "e2e/fixtures.ts: aiCalls(page) (GET /api/ai/status → calls, development only), seedNoteWithCrisis(request), openQuestionsDrawer(page); noViolations(page, label) and tapTargetsOfAtLeast44(page, label, selectors) moved here from a11y-sessions.spec.ts and shared"
  - "e2e/ai.spec.ts (9): (a) first ✦ tap → ConsentGate (alertdialog, three facts, provider named, focus on Entendi e autorizo) → Agora não keeps every ✦ off with the Ajustes hint and calls 0 → Ajustes › IA › Autorizar a IA → gate → consent recorded on the server → the same tap runs (calls 1); (b) organize: Descartar changes nothing, Aceitar with an edit PATCHes only body, reload shows it; (c) tags: ghost chips → solid chips, capitalized on the server; (d) connections: ✦ Sugerir conexões → reason → Conectar in one tap → both sheets; (e) radar: local lines on open with calls 0, ✦ Sintetizar padrão → synthesis + related links, the related link opens the other note and the synthesis is gone; (f) questions: generate → saved on the note (ai_questions, ai_questions_at) → reload shows them with no new call → Gerar novas replaces; (g) crisis note → CVV block with tel:188 on Pergunta IA and on the radar, no questions, calls 0; (h) Pauta ✦ Agrupar por tema → groups cover every item, item opens the sheet, Ordem cronológica back, Por tema again with no request, /api/notes unchanged; (i) Ajustes › IA names the AI and transcription providers, Autorizado em, revoke confirm (Cancelar keeps, Revogar revokes), every ✦ off on the sheet and the Pauta in the same page session (tab bar, no reload), Autorizar a IA reopens the gate, calls 0 throughout"
  - "e2e/a11y-ai.spec.ts (8 = 4 surfaces × Claro/Cacau): axe wcag 2.0/2.1 A+AA → 0 violations and no horizontal scroll on the consent gate, the sheet with consent declined, Ajustes › IA (not authorized / authorized / revoke confirm / revoked), the sheet with the local radar, the organize preview, the tag suggestions, the radar synthesized, the connect drawer (with and without AI suggestions), the questions drawer (empty, questions, crisis) and the Pauta grouped by theme; 44 × 44 on the consent actions, the ✦ buttons, the ghost chips, Dispensar, the radar links, the preview actions, the suggestion Conectar, the questions button, the crisis tel link, the Ajustes actions and the theme group items; clean console throughout"
  - "e2e/appearance.spec.ts: the Ajustes rhythm test gains the fourth card (Acesso → Aparência → Privacidade → Inteligência artificial, 24 px)"
  - "Integration fixes proven by the e2e (recorded below): backend crisis pre-check before the nothing-to-do shortcuts and calm-only payloads; one consent hint per sheet; remaining tag suggestions survive an add; per-note keys on the ✦ row and the radar (duplicate React keys had remounted the edit form three times); InboxPage passes onOpenNote (the Caderno's radar links did nothing); `ver` keeps its visible text inside the accessible name; 44 px on `ver` and the tel:188 link; the Phase 4 NoteSheet tests set their own Phase 3 mocks (the suite was order-dependent)"
  - "README 'Contained AI (Phase 4)' section (what runs on demand, what is sent, the three guardrail layers, the CVV block, providers table, env keys) and privacy bullets; STATE.md and ROADMAP.md (Phase 4 executed, owner gate, Groq global ZDR confirmed by the owner); PROJECT.md consent decision locked"
  - "Final suites, every `npm test` step run blocking in the same turn: Vitest 616, build ok, Playwright 64 incl. ai 9 + a11y-ai 8 (all 17 spec files), test:a11y 20, axe both themes, wrong-key 503; `check:i18n`, `eslint .`, `prettier --check .`, `tsc --noEmit` clean; backend 384 passed, 1 skipped, ruff/format/mypy clean, `alembic heads` → 0005_contained_ai (head)"
affects: []

actuals:
  tokens: 45000
  tasks: 3
  commits: 1

tech-stack:
  added: []
  patterns:
    - "e2e on the fake provider: LLM_PROVIDER=fake in the local stack; the development-only `calls` counter on GET /api/ai/status is the proof that no AI runs before a tap; a seeded crisis note exercises the CVV block deterministically"
    - "Consent priming: tests that do not cover the gate give consent through the API (`POST /api/ai/consent` has no Origin header from the request context, so it passes the Origin check)"
    - "Same-page-session assertions go through the tab bar (`getByRole('link', { name: 'Caderno' })`), never `page.goto`, so module state (the consent store) is the one under test"
    - "Shared a11y helpers in fixtures.ts (`noViolations`, `tapTargetsOfAtLeast44`) so the Phase 3 and Phase 4 specs assert the same way"

key-files:
  created:
    - frontend/e2e/ai.spec.ts
    - frontend/e2e/a11y-ai.spec.ts
  modified:
    - frontend/e2e/local-stack.ts
    - frontend/e2e/fixtures.ts
    - frontend/e2e/a11y-sessions.spec.ts
    - frontend/e2e/appearance.spec.ts
    - frontend/src/features/notes/NoteSheet.tsx
    - frontend/src/features/notes/NoteSheet.test.tsx
    - frontend/src/features/notes/PatternRadar.tsx
    - frontend/src/features/notes/PatternRadar.test.tsx
    - frontend/src/features/notes/notes.css
    - frontend/src/features/ai/ai.css
    - frontend/src/features/inbox/InboxPage.tsx
    - frontend/src/i18n/pt-BR/notes.ts
    - backend/app/ai/service.py
    - backend/tests/test_ai_features.py
    - README.md
    - .planning/STATE.md
    - .planning/ROADMAP.md
    - .planning/PROJECT.md

key-decisions:
  - "The RED of Task 1 was captured honestly by running ai.spec.ts once WITHOUT the LLM_PROVIDER=fake line (the stack on groq without a key): 9 failed (`calls` absent, every AI call 503); restored, the same spec went green"
  - "Crisis semantics refined through the e2e: the crisis ANSWER comes from the note the patient is on (checked before every shortcut), while related notes carrying a crisis signal are simply excluded from the payload (never sent) instead of poisoning a calm note; the agenda (read as a whole) answers the block if any title carries the signal"
  - "A ✦ control is disabled only once consent is known to be missing; the e2e revokes in Ajustes and walks back through the tab bar to prove the same page session turns every ✦ off"
  - "axe's `label-content-name-mismatch` on the radar's `ver` fixed with `ver: {title}` as the accessible name (the visible text stays `ver`), not by dropping the name"

patterns-established:
  - "Every Phase 4 surface has one e2e scenario (ai.spec.ts) and one axe + 44 px check in both themes (a11y-ai.spec.ts); a new AI feature adds both"
- "The sync point of an e2e step is server truth (`expect.poll` over `aiCalls(page)`, or the API read back), never a status text that may already be on screen; `page.waitForResponse` is not used for the app's own fetch once the PWA service worker controls the page"
  - "Integration fixes are recorded in this SUMMARY and in the owning plan's SUMMARY (04-01 for the crisis pre-check, 04-03 for the sheet fixes)"

requirements-completed: [AIS-01, AIS-02, AIS-03, AIS-04, AGD-06, PRV-04, PRV-05]

coverage:
  - id: D1
    description: "ROADMAP success criterion 1: organize preview with the original intact and reachable (reload proves it)"
    requirement: AIS-01
    verification:
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (b)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Criterion 2: tags, connections and agenda themes on demand, accepted or dismissed (one tap / one toggle)"
    requirement: AIS-02
    verification:
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (c), (d), (h)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Criterion 3: ✦ Pergunta IA offers 1–2 questions only when opened; nothing unprompted (calls 0 on open)"
    requirement: AIS-03
    verification:
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (f) and the calls assertions of (a), (e)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Criterion 4: no advice/diagnosis/coaching (system prompt, validator, adversarial suite) and the crisis block"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "backend/tests/test_ai_guardrails_adversarial.py (11) and test_ai_features.py › crisis on every route"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (g)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Criterion 5: the pattern radar shows recurring themes across the weeks"
    requirement: AGD-06
    verification:
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (e)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Consent (highlighted, recorded, revocable) and the Ajustes › IA transparency"
    requirement: PRV-04
    verification:
      - kind: e2e
        ref: "frontend/e2e/ai.spec.ts › (a), (i); frontend/e2e/a11y-ai.spec.ts › gate + card in both themes"
        status: pass
    human_judgment: false
  - id: D7
    description: "axe 0 violations in Claro and Cacau with 44 × 44 targets on every AI surface"
    requirement: AIS-04
    verification:
      - kind: automated_ui
        ref: "frontend/e2e/a11y-ai.spec.ts (8 tests)"
        status: pass
    human_judgment: false
  - id: D8
    description: "Real provider run (PT-BR quality of openai/gpt-oss-120b, latency) on the owner's phone after the deploy"
    requirement: AIS-04
    verification: []
    human_judgment: true
    rationale: "no real provider key exists in the automated environment by design; the fake provider proves the wiring, only the owner's own GROQ_API_KEY run proves the model"

duration: 120min
completed: 2026-12-24
status: complete
---

# Phase 4: Contained AI — Plan 04-05 (integration, e2e, axe, docs) Summary

Every Phase 4 surface is proven end to end on the local stack with the fake provider — consent, organize, tags, connections, radar, questions, crisis, themes, transparency and revocation — with axe at 0 violations in Claro and Cacau and 44 px targets on every AI control; the full suites are green and the docs carry the env keys, the privacy checklist and the owner gate.

## Performance

- **Duration:** 120 min (orchestrator's turn)
- **Completed:** 2026-12-24
- **Tasks:** 3
- **Files modified:** 21 (2 created, 19 modified)

## Accomplishments

- `ai.spec.ts` (9) and `a11y-ai.spec.ts` (8) on `LLM_PROVIDER=fake`; the development-only `calls` counter proves "no AI without a tap" in every scenario.
- Nine integration findings fixed (one backend, seven frontend/test), each proven by a failing e2e first, plus one e2e sync point (fix 9).
- Final blocking run: `vitest run` **616 passed**, `vite build` ok, Playwright **64 passed** over all 17 spec files (run in five invocations under the 10-minute tool cap, same config), `test:a11y` 20 passed, wrong-key 503; `check:i18n`, `eslint .`, `prettier --check .`, `tsc --noEmit` clean.
- Backend: **384 passed, 1 skipped**, `ruff check`, `ruff format --check`, `mypy app` clean, `alembic heads` → `0005_contained_ai (head)`.
- README ("Contained AI (Phase 4)"), STATE.md, ROADMAP.md and PROJECT.md updated; **no new package** (D-11), nothing pushed, VPS untouched.

## TDD evidence (RED → GREEN → REFACTOR)

**Task 1 — e2e of every AI surface.** RED (`/tmp/opencode/04-05-red-task1.log`, the spec run once with the `LLM_PROVIDER=fake` line removed from `local-stack.ts`): `9 failed` — `aiCalls` found no `calls` on the status and every AI tap hit a 503 (no preview, no chips, no groups). GREEN: `9 passed (52.8s)` after restoring the line and fixing what the spec found. REFACTOR: `openQuestionsDrawer` and `aiCalls` in `fixtures.ts`; consent priming through the API for the scenarios that do not cover the gate.

**Task 2 — axe in both themes + tap targets.** RED (`/tmp/opencode/04-05-red-task2.log`): `6 failed, 2 passed` — axe `label-content-name-mismatch` on the radar's `ver` (serious), the `ver` link 21 px wide, the `tel:188` link 40 px tall, two wrong selectors of the Ajustes card. GREEN: `8 passed (1.4m)`, run again below. REFACTOR: `noViolations` and `tapTargetsOfAtLeast44` moved to `fixtures.ts` and shared with `a11y-sessions.spec.ts`.

**Task 3 — Full suites + docs.** The final run was blocking, step by step (the orchestrator's tool caps one command at 10 minutes, and a background `npm test` had been cut once): `vitest run` 616 passed (65 files, 124.7 s), `vite build` ok, Playwright over all 17 spec files in five invocations with the same config (64 passed: `ai` 9 + `a11y-ai` 8, the four Phase 1–3 a11y specs again as `test:a11y` 20, the functional specs 16 + `voice`/`voice-offline` 8 + `post-session` 3), `check-wrong-key` 503; `check:i18n`, `eslint .`, `prettier --check .`, `tsc --noEmit` clean. Backend in the same turn: 384 passed, 1 skipped; `ruff check`, `ruff format --check`, `mypy app` clean; `alembic heads` → `0005_contained_ai (head)`. The first blocking run caught one flaky e2e, (f) (fix 9 below); after the fix (f) passed 3/3 with `--repeat-each=3` and the Phase 4 specs 17/17. Docs written. **D-11: no new package.**

## Integration fixes (each proven by a failing e2e first)

1. **Backend — crisis before the shortcuts.** A lone crisis note (no tags, no candidates) answered the "nothing to do" shortcut instead of the CVV block. Now `crisis_answer()` runs at the top of connections/patterns/questions (and on the agenda titles for themes), before any shortcut, with the same `outcome=crisis` log line. Neighbours carrying a crisis signal are excluded from the payload (`only_calm`) instead of making a calm note show the block. New test: `test_a_crisis_note_answers_crisis_on_every_route_even_when_there_is_nothing_to_do` (RED: 13 failed → GREEN).
2. **One consent hint per sheet** (the radar no longer repeats the alert of the ✦ row).
3. **Remaining tag suggestions survive an add** (the row cleared everything on the first chip).
4. **Per-note keys** on the ✦ row and the radar: a synthesis survived the switch to another note in the same sheet; the first fix (`key={note.id}` on the radar) collided with the edit form's key in the same JSX array and remounted the form three times — `radar-${note.id}` resolves it.
5. **InboxPage passes `onOpenNote`**: the Caderno's radar links did nothing (only SessionsPage wired it).
6. **`ver: {title}`** as the accessible name (axe `label-content-name-mismatch`); 44 px on `ver` and on the `tel:188` link.
7. **Ajustes rhythm test** gains the fourth card (24 px kept).
8. **Phase 4 NoteSheet tests set their own Phase 3 mocks** — the top-level describe inherited `getNote` from earlier tests and was order-dependent (failed once in the full suite and in isolation).
9. **e2e (f) sync point (test-side, found by the final blocking run).** RED: `aiCalls` read `1` for `2` — after the reload the drawer already shows `Salvas em …` from the saved questions, so `toContainText('Salvas em ')` passed before the second call landed; a first fix with `page.waitForResponse` on the `POST /api/ai/questions` timed out although the server logged `200` (under the active PWA service worker after a reload, Playwright did not report the app's own fetch to the page; the error-context snapshot showed the drawer already regenerated). GREEN: the sync point is the server's truth — `expect.poll(() => aiCalls(page)).toBe(2)` plus a newer `ai_questions_at` read through the API — then the settled drawer. (f) 3/3 with `--repeat-each=3`; the product was never wrong (the snapshot proved the regeneration), only the test's wait.

## Files Created/Modified

- `frontend/e2e/ai.spec.ts`, `frontend/e2e/a11y-ai.spec.ts` — the new specs.
- `frontend/e2e/local-stack.ts` — `LLM_PROVIDER: 'fake'`.
- `frontend/e2e/fixtures.ts` — `aiCalls`, `seedNoteWithCrisis`, `openQuestionsDrawer`, `noViolations`, `tapTargetsOfAtLeast44`.
- `frontend/e2e/a11y-sessions.spec.ts` — imports the shared helpers; `frontend/e2e/appearance.spec.ts` — the fourth card.
- `frontend/src/features/notes/{NoteSheet.tsx,PatternRadar.tsx,notes.css}` + tests, `frontend/src/features/ai/ai.css`, `frontend/src/features/inbox/InboxPage.tsx`, `frontend/src/i18n/pt-BR/notes.ts` — fixes 2–6.
- `backend/app/ai/service.py`, `backend/tests/test_ai_features.py` — fix 1.
- `README.md`, `.planning/STATE.md`, `.planning/ROADMAP.md`, `.planning/PROJECT.md` — docs.

## Decisions Made

- Crisis answer = the note the patient is on; calm-only payloads for the neighbours; the agenda as a whole answers the block.
- Same-page-session assertions navigate through the tab bar, never `page.goto`.
- The RED of Task 1 was captured by running without the fake provider rather than by deleting implemented code.

## Deviations from Plan

- `expectAiDisabled` from the plan's REFACTOR list was not needed (inline assertions read better per scenario) and was removed.
- `a11y-sessions.spec.ts` needed `noViolations`/`tapTargetsOfAtLeast44` from `fixtures.ts`, so the move happened in this plan (as the plan's REFACTOR allowed).
- The plan's "(a) tap again → Entendi e autorizo" became "Agora não → Ajustes › IA › Autorizar a IA → gate → back to the sheet": after a decline every ✦ is disabled by design (UI spec C3/C12), so the way back is the Ajustes card.

## Env keys for the VPS `.env` and deploy notes

- `LLM_PROVIDER=groq` (default), `LLM_MODEL=` (empty = `openai/gpt-oss-120b`), `OPENROUTER_API_KEY=` (only with `openrouter`), `OLLAMA_BASE_URL=http://127.0.0.1:11434/v1`, `LLM_TIMEOUT_SECONDS=20`, `AI_PROVIDER_ZDR=true`; `GROQ_API_KEY` reused from Phase 2. `LLM_PROVIDER=fake` is refused in production.
- Migration `0005_contained_ai` runs at startup (three nullable columns, nothing rewritten): back up `/data` first; rebuild the frontend in the same image; no new package.
- Privacy checklist: Groq global ZDR confirmed by the owner on 2026-12-24 (chat included); OpenRouter only with the workspace set to "ZDR only".
- Owner gate after the deploy: real phone with the real provider (first real `GROQ_API_KEY` call — PT-BR quality, latency ≤ 8 s typical), the consent gate, every ✦ on the sheet and the Pauta, Ajustes › IA revoke, both themes; the second Phase 3 phone check and the iPhone check D-12 stay open.

## Follow-up after the owner's Phase 4 phone check (2026-12-25, branch `gsd/phase-04-contained-ai`)

The owner validated Phase 4 on the phone and asked for one polish: a **rewrite** action for when the idea is unclear, with the typed note's first version kept. Decisions closed by the owner (recorded in `PROJECT.md` Key Decisions): `✦ Reescrever` is a separate button (`✦ Organizar texto` stays the literal cleanup); the snapshot of a typed note is immutable and lives in `notes.original_body`; voice notes keep `raw_transcript` as their only original; the `Texto original` drawer offers `Restaurar original`. Strict TDD everywhere, no new package (D-11), nothing pushed, VPS untouched.

### What changed

- **Backend** (commit `0ae00e8`): `POST /api/ai/notes/{id}/rewrite` through the same layers as organize (session, LGPD consent → 403, `MAX_ORGANIZE_CHARS`, local crisis pre-check → `{"crisis": true}` with zero provider calls, pluggable `LLMProvider`, log line without note text); the `rewrite` prompt (first person, same idea, no advice/diagnosis/coaching, JSON only); `_validate_rewrite` (blank → growth cap `1.5 × input + 400`, never past 8 000 chars → crisis → behavioural lexicons; **no content-ratio rule**, since a rewrite must be able to change words; one stricter retry → 422 `ai_output_refused`); the fake provider's canned rewrite (`Em outras palavras: …`, filler words dropped); migration **`0006_note_original_body`** (nullable `notes.original_body`, plain ADD COLUMN, working downgrade, single head); `PATCH /api/notes/{id}` gains `preserve_original` (422 without a `body`): the typed note's previous `body` is snapshotted once, before the new one lands, only when the text actually changes; `original_body` on `NoteRead`.
- **Frontend** (commit `3a823fd` + the e2e/docs commit): `rewriteText` client; the third ✦ button `✦ Reescrever` (`Reescrevendo…`, `aria-busy`, same consent door, crisis/refused/error through `AiActionStatus`); `OrganizePreview` gained `mode: 'organize' | 'rewrite'` and the original-kept copy; `Aceitar` PATCHes `{ body, preserve_original: true }` in both modes (a no-op on voice notes); the bottom bar gains `Texto original` only on a typed note with a kept original (adaptive grid, 3 or 4 columns); the `OriginalDrawer` (the `Texto bruto` block, read-only) with `Restaurar original` (Fechar and Escape inert while in flight, the save copy on a failure); all strings in `notes.ts`.

### TDD evidence

- **Backend RED** (`/tmp/opencode/04-polish-red-backend.log`): **34 failed, 180 passed** — 404 on `/rewrite`, `original_body` missing on `NoteRead`, `0005` still the head, the canned set without `rewrite`. **GREEN**: full `pytest` → **410 passed, 1 skipped** (384 before); `ruff check`, `ruff format --check`, `mypy app` clean; `alembic heads` → `0006_note_original_body (head)`. REFACTOR: `organize` and `rewrite` share `_preview()`; `RewriteRequest` reuses `OrganizeRequest`.
- **Frontend RED** (`/tmp/opencode/04-polish-red-frontend.log`): **29 failed, 95 passed** — `rewriteText is not a function`, `OriginalDrawer` missing, the ✦ row without the third button. **GREEN**: the six touched files 128 passed, then the full `vitest run` → **635 passed** (66 files; 616 before).
- **E2E RED, captured honestly against the previous `dist`** (`/tmp/opencode/04-polish-red-e2e.log`): **5 failed, 15 passed** — the old build has no `✦ Reescrever`, so (a), (b), (i), (j) and the new a11y test failed for the right reason. **GREEN** after the rebuild: `ai.spec.ts` (10, with the new **(j)**: preview → Descartar keeps nothing → Aceitar keeps the first version once → `Texto original` → `Restaurar original` → reload proves both, zero calls for a restore, the CVV block on a crisis note) and `a11y-ai.spec.ts` (10, with the new 360 px test in Claro and Cacau: three ✦ buttons wrap inside the viewport, the four-button bar, the `Texto original` drawer, 44 px targets) → **20 passed**; the whole Playwright suite in five blocking invocations → **67 passed** (64 before).
- **Found by the e2e and fixed**: after `Restaurar original` the sheet showed two `status` lines at once ("Texto atualizado…" next to "Texto original restaurado."). Unit RED proven by reverting the one-line fix (`1 failed`), GREEN with it; the unit test now asserts exactly one status.

### Suites (every step blocking, in one turn)

- Frontend: `vitest run` **635 passed**; `vite build` ok; Playwright **67 passed** over the 17 spec files (Phase 4 specs 20 = ai 10 + a11y-ai 10; the four earlier a11y specs 20; functional 16; voice 8; post-session 3); `check-wrong-key` 503; `check:i18n`, `eslint .`, `prettier --check .`, `tsc --noEmit` clean.
- Backend: `pytest` **410 passed, 1 skipped**; `ruff check app tests`, `ruff format --check app tests`, `mypy app` clean; `alembic heads` → `0006_note_original_body (head)`.

### Deploy notes

- No new environment variable: the rewrite reuses `LLM_PROVIDER`/`LLM_MODEL`/`GROQ_API_KEY`. Migration `0006_note_original_body` runs at startup after `0005` (one nullable column, nothing rewritten, every old row `null`); back up `/data` first, rebuild the frontend in the same image.
- Not verified here, as before: the real provider's PT-BR quality of a rewrite (the fake only proves the wiring) and the Docker build (no Docker on the host). A note whose own text carries lexicon words (`TDAH`, `depressão`, `diagnóstico`…) is refused by the rewrite validator like it already was by the organizer's — existing behaviour, unchanged.
