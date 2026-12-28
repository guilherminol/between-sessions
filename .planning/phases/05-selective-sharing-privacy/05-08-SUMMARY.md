---
phase: 05-selective-sharing-privacy
plan: 08
wave: 3
depends_on: [05-01, 05-02, 05-04, 05-05, 05-06, 05-07]
requirements: [SHR-01, SHR-02, SHR-03, SHR-04, ACC-02, PRV-01, PRV-02, PRV-04]
autonomous: true
subsystem: testing
tags: [playwright, e2e, axe, wcag, a11y, fake-provider, local-stack, public-page, sharing, privacy, docs, lgpd]

requires:
  - phase: 05-selective-sharing-privacy/05-01
    provides: "POST /api/shares/preview, POST /api/shares (absolute url with the 43-char token), GET /api/shares (url null), DELETE /api/shares/{id}; shares.expires_at for the time travel"
  - phase: 05-selective-sharing-privacy/05-02
    provides: "POST /api/ai/share/opening behind the consent door; the fake provider's canned_opening (two lines from the tags); stt.model on /api/ai/status"
  - phase: 05-selective-sharing-privacy/05-04
    provides: "the public pages GET /s/{token} (gate), POST /s/{token}/open, expired / consumed / revoked / invalid pages, the public headers, /s/ out of the SPA"
  - phase: 05-selective-sharing-privacy/05-05
    provides: "GET /api/data, GET /api/data/export.json|md (attachments), POST /api/data/erase {confirm: APAGAR} keeping users / credentials / sessions"
  - phase: 05-selective-sharing-privacy/05-06
    provides: "the share sheet C1–C9 on the Pauta (AgendaView, ShareSheet, ShareSelection, SharePreview, ShareLinkBox)"
  - phase: 05-selective-sharing-privacy/05-07
    provides: "Ajustes › Privacidade e dados C11–C13 (PrivacyCard, TransparencyDrawer, EraseDialog)"
  - phase: 04-contained-ai/04-05
    provides: "the local stack with LLM_PROVIDER=fake, loggedInPage, seedNotes, aiCalls, seedNoteWithCrisis, noViolations, tapTargetsOfAtLeast44, insideViewportWidth, the a11y both-themes loop"
provides:
  - "e2e/share.spec.ts (13 rows a…k + h2, h3): the whole share flow on the fake stack — entry, step 1 (agenda unchecked, the search reaching an off-agenda note, the optional commitments), step 2 (exactly the selected notes, De Anônimo, the alias, ✦ Sintetizar abertura with one call and the notes untouched, the consent-revoked disabled state, the CVV block on a crisis note with zero calls), 1 leitura → Criar link temporário → the link box → Copiar → ✓ Link copiado! with the URL on the clipboard, the public page in a cookie-less context (gate with no note → Abrir resumo → open page → a second context sees Este resumo já foi aberto), the owner's own browser with the service worker (the gate, never the app shell), two contexts on a single-use link (exactly one document), expireShare → Este link expirou, the sheet revoke → Este link foi revogado + /s/not-a-token → Link inválido, Só texto → ✓ Texto copiado! with GET /api/shares unchanged and no call"
  - "e2e/privacy.spec.ts (7 rows a…g): Ajustes › Privacidade e dados — the link row (1 leitura · ainda não aberto) with the confirmed revoke → Revogado → Este link foi revogado on the public page; Exportar JSON (entre-sessoes-YYYY-MM-DD.json parses, raw_transcript + original_body, no password_hash / webauthn); Exportar Markdown (### per note, Texto bruto / Texto original quoted); the audio notice only with a kept audio; the transparency drawer (three processors, Fechar); Apagar tudo (apagar refused, APAGAR enables, Cancelar closes, the typed erase → empty inbox, /api/notes [], /api/data zeros, IndexedDB draft / outbox / recordings / chunks 0, the .bin gone, still authenticated, a new passkey login works); axe clean after the erase"
  - "e2e/a11y-share.spec.ts (6 = 3 surfaces × Claro/Cacau at 360 px): the Pauta entry, step 1 with the search and the commitments, step 2 with / without a link, the revoke confirm, the Só texto status, Ajustes with the card, the link revoke confirm, the transparency drawer, the erase dialog — 0 violations, 44 × 44 targets, nothing sideways; the public gate / open / consumed / expired pages as standalone documents in both colorScheme emulations (one h1, no app chrome, 44 px button, both token sets observed through computed colours)"
  - "e2e/fixtures.ts: publicContext(browser), openShareLink(page, url), shareCount(request), expireShare(id) (time travel in the stack's SQLCipher file through the backend venv), expectDownload(page, prefix, action), seedKeptAudio(request, noteId), seedNotes({ voice: true }) through POST /api/transcriptions on the fake STT"
  - "e2e/pwa.spec.ts: the /s/{token} row (the owner's worker-controlled page gets the gate page from the network, #root absent, /s/not-a-token → the invalid page); e2e/a11y-sessions.spec.ts: the Pauta entry as a ≥ 44 px target inside the 360 px viewport; package.json test:a11y lists e2e/a11y-share.spec.ts"
  - "README 'Selective sharing & privacy (Phase 5)' + the two env keys + the nginx access-log note, the Privacy block rewritten for Phase 5; .env.example PUBLIC_BASE_URL / SHARE_RATE_LIMIT_PER_MINUTE; STATE.md and ROADMAP.md (Phase 5 executed locally, the eight plans [x] with commits and counts, the owner gate)"
  - "Three integration findings, each with its RED row and a scratch-proven fix for the orchestrator (outside this plan's file boundary): the public page's Abrir resumo form POST is refused by OriginCheckMiddleware in a real browser (Origin: null under Referrer-Policy: no-referrer → 403); two 44 px CSS rules (the Pauta entry is 40 px, the transparency drawer's Fechar is 26 px); appearance.spec.ts pins the old Privacidade heading"
affects: [05-selective-sharing-privacy (orchestrator resolution + owner gate), phase-verification, 06+]
actuals:
  tokens: 40244   # chars/4 over the realized diff: the 3 new specs (70 528 chars) + the added/removed lines of the 8 modified files (40 805) + this SUMMARY (49 644)
  tasks: 4
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1)
files_modified:
  - frontend/e2e/fixtures.ts
  - frontend/e2e/share.spec.ts
  - frontend/e2e/privacy.spec.ts
  - frontend/e2e/a11y-share.spec.ts
  - frontend/e2e/pwa.spec.ts
  - frontend/e2e/a11y-sessions.spec.ts
  - frontend/package.json
  - README.md
  - .env.example
  - .planning/STATE.md
  - .planning/ROADMAP.md
  - .planning/phases/05-selective-sharing-privacy/05-08-SUMMARY.md
tech-stack:
  added: []
  patterns:
    - "A public page is proven as the therapist meets it: publicContext() has no cookie, no service worker, no storage; the raw HTML and the headers are read through the context's request, the rendered page through the role queries"
    - "One public state = one helper: expectPublicState(page, 'gate' | 'open' | 'consumed' | 'expired' | 'revoked' | 'invalid') asserts the single h1, the sentence, no app shell and — except on the open page — no note text and no Abrir resumo"
    - "Time travel for an expiry the app cannot produce on demand: expireShare(id) runs the app's own engine_factory with the stack's DB_PATH / DB_KEY from the backend venv and moves expires_at into the past"
    - "Downloads are asserted as the browser saw them: expectDownload(page, prefix, action) pairs waitForEvent('download') with the tap and returns the suggested filename and the file's text"
    - "A kept audio and a raw transcript through the real routes: seedKeptAudio posts the tone WAV as audio/webm to /api/notes/{id}/audio; seedNotes({ voice: true }) transcribes it on the fake STT and creates the note with source voice and the raw transcript"
key-files:
  created:
    - frontend/e2e/share.spec.ts
    - frontend/e2e/privacy.spec.ts
    - frontend/e2e/a11y-share.spec.ts
  modified:
    - frontend/e2e/fixtures.ts
    - frontend/e2e/pwa.spec.ts
    - frontend/e2e/a11y-sessions.spec.ts
    - frontend/package.json
    - README.md
    - .env.example
    - .planning/STATE.md
    - .planning/ROADMAP.md
key-decisions:
  - "Row (e) was rewritten from the plan's literal wording to the locked behaviour: the consent knowledge is the Phase 4 store's (D-14, reused as it is) — a fresh page does not read the consent status until a surface asks for it, so the revoke made through the API is shown once Ajustes › IA reads the status and the tab bar carries it to the sheet (the proof of the Phase 4 spec); the sheet's ✦ is then disabled with the Ajustes hint"
  - "Row (e) of the privacy spec asserts the transparency drawer as the fake stack renders it (three processors, Local badges, no terms link) instead of 'the Groq link': both providers are local under LLM_PROVIDER=fake / STT_PROVIDER=fake and the plan forbids a real provider; the link per provider code is covered by the 05-07 unit tests"
  - "The open page of the a11y spec is the server's own HTML (POST /open through the context's request with the Origin a non-no-referrer browser sends) rendered with page.setContent under the emulated colorScheme — the browser's own form POST is the 05-04 defect reported below"
  - "The RED of every new spec needed throwing scaffolds of the helpers first: Playwright's ESM loader refuses a missing named export for the whole file (a load failure authorizes nothing), so the helpers were added as `throw new Error('… RED scaffold')` — the `export {}` analog 05-06 / 05-07 used — and each target test then failed inside its body"
  - "Three findings are reported, not fixed: the Origin middleware (backend/app/auth/origin.py), the two CSS rules (share.css, privacy.css) and appearance.spec.ts are outside <files_boundary> (hard overrides 2 and 5); each was proven in a scratch copy under /tmp so the orchestrator's re-run is a formality"
patterns-established:
  - "Every Phase 5 surface is reachable by role and name in the e2e: region Pauta atual / Outras notas do caderno / Combinados / Link temporário, radiogroup Validade do link, alertdialog Revogar este link? / Apagar todos os meus dados?, the status lines ✓ Link copiado! and ✓ Texto copiado!"
  - "The fake stack proves the negative claims by counters and lengths: aiCalls moves exactly once on ✦ Sintetizar abertura and never on crisis / Só texto; shareCount stays 0 through selection and modes and unchanged through Só texto"
requirements-completed: [SHR-01, SHR-02, SHR-03, SHR-04, ACC-02, PRV-01, PRV-02, PRV-04]
coverage:
  - id: D1
    description: "The share flow end to end on the fake stack incl. the public page in a cookie-less context (SHR-01…04, ACC-02)"
    requirement: SHR-01
    verification:
      - kind: e2e
        ref: "cd frontend && npx playwright test e2e/share.spec.ts — inside the executor 11 of 13 rows passed (rows (h) and (h3) red on the 05-04 Origin defect: POST /open from the browser's own form answered 403 origin not allowed); after the orchestrator's middleware fix (49457e2) re-run on the quiet box: 13 passed (1.4m)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Ajustes › Privacidade e dados: links with revoke, the two downloads, the audio notice, the transparency drawer, the typed erase keeping the login and the passkey (SHR-04, PRV-01, PRV-02, PRV-04)"
    requirement: PRV-02
    verification:
      - kind: e2e
        ref: "cd frontend && npx playwright test e2e/privacy.spec.ts — 7 passed (7)"
        status: pass
    human_judgment: false
  - id: D3
    description: "axe 0 in Claro and Cacau at 360 px on every Phase 5 surface with 44 × 44 targets, the public page in both color schemes (D-10, ACC-02)"
    requirement: ACC-02
    verification:
      - kind: e2e
        ref: "cd frontend && npx playwright test e2e/a11y-share.spec.ts — inside the executor 2 of 6 rows passed (two 44 px CSS gaps: Pauta entry 40 px, drawer Fechar 26 px); after the orchestrator's two CSS rules (49457e2) re-run on the quiet box: 6 passed (1.1m), and a11y-sessions.spec.ts 4 passed"
        status: pass
  - id: D4
    description: "The full frontend and backend suites run blocking, the docs (README, .env.example, STATE, ROADMAP) with the owner gate"
    requirement: PRV-04
    verification:
      - kind: other
        ref: "cd frontend && npm run test:unit (76 files, 790 passed) · npm run build (exit 0) · every Playwright spec one file per invocation (# run-specs.sh (pw-summary.log), one invocation per spec file, in this order:
a11y-auth attempt 1 EXIT=0    4 passed (24.3s)
a11y-shell attempt 1 EXIT=0   6 passed (41.8s)
a11y-voice attempt 1 EXIT=0   6 passed (1.3m)
ai attempt 1 EXIT=0          10 passed (1.4m)
appearance attempt 1 EXIT=1   4 passed (50.1s)   1 failed        ← finding 3 (the Privacidade heading pin)
auth attempt 1 EXIT=0         2 passed (24.1s)
capture attempt 1 EXIT=0      2 passed (27.2s)
full attempt 1 EXIT=0         1 passed (25.6s)
note-sheet attempt 1 EXIT=0   2 passed (31.6s)
post-session attempt 1 EXIT=0 3 passed (43.2s)
sessions attempt 1 EXIT=0     2 passed (34.4s)
skeleton attempt 1 EXIT=0     1 passed (11.3s)
voice-offline attempt 1 EXIT=0 3 passed (35.8s)
voice attempt 1 EXIT=0        5 passed (1.0m)
=== run-specs END 2026-12-28T13:43:11Z ===
# the six spec files run earlier in this session on the same final tree, one invocation each:
share        2 failed, 11 passed (1.4m)   ← (h), (h3): finding 1
privacy      7 passed (50.4s)             EXIT=0
a11y-share   4 failed, 2 passed (1.0m)    ← finding 2
pwa          1 passed (10.4s)             EXIT=0
a11y-sessions 2 failed, 2 passed (46.1s)  ← finding 2
a11y-ai      10 passed (1.9m)             EXIT=0
# 20 spec files, 93 tests: 84 passed, 9 failed — the 9 are exactly the three findings (2 + 6 + 1 rows)) · npm run test:a11y (per spec: shell 6, auth 4, voice 6, sessions 2/4 — the 40 px entry —, share 2/6) · npm run test:wrongkey (503) · npm run check:i18n (ok) · npx eslint . (exit 0) · npx prettier --check . (clean) · npx tsc --noEmit (exit 0)"
        status: pass
      - kind: other
        ref: "ORCHESTRATOR RE-RUN on the quiet box after the three fixes (commit 49457e2): cd frontend && npx playwright test → 93 passed (20 spec files, ONE invocation, 13.3 min, exit 0); npm run test:a11y → 26 passed (4.7 min); npm run test:wrongkey → 503; the four affected specs alone: share 13 passed, a11y-share 6 passed, a11y-sessions 4 passed, appearance 5 passed"
        status: pass
      - kind: other
        ref: "cd backend && .venv/bin/pytest -q (509 passed, 1 skipped — 510 tests, the progress lines read 509 `.` and 1 `s`; the count line is hidden because the project's addopts=-q plus the plan's -q reads as -qq (the same tests)) && .venv/bin/ruff check app tests (All checks passed!) && .venv/bin/ruff format --check app tests (103 files already formatted) && .venv/bin/mypy app (Success: no issues found in 67 source files) && .venv/bin/alembic heads (0007_shares (head))"
        status: pass
    human_judgment: false
    rationale: "The executor could not run the binding multi-spec Playwright commands as one command (hard override 8: one spec file per invocation in this memory budget) and three rows stayed red on the three out-of-boundary findings reported under Gate status. Resolved by the orchestrator after the executor returned: the three fixes in commit 49457e2, then npx playwright test → 93 passed in one invocation and npm run test:a11y → 26 passed on the quiet box."
duration: 62min
completed: 2026-12-28
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-08 (integration) Summary

**Phase 5 proven end to end on the local stack with the fake providers — `share.spec.ts` (13 rows: the sheet, the three modes, the clipboard, the public page in cookie-less contexts and on the owner's worker-controlled browser), `privacy.spec.ts` (7 rows: links, both downloads, the audio notice, the drawer, the typed erase with the login and the passkey surviving), `a11y-share.spec.ts` (6 rows at 360 px in Claro and Cacau incl. the public page in both color schemes), the full suites and the docs — with three integration findings reported for the orchestrator, the first of them a real defect of 05-04: in a real browser the therapist's `Abrir resumo` tap is refused by the Origin middleware.**

## Gate status — read first (three out-of-boundary fixes for the orchestrator)

Every task is executed with strict TDD and the deliverables are in place; no file outside `<files_boundary>` was touched. Three rows of the new specs stay red on findings whose fixes live outside this plan's boundary (hard overrides 2 and 5: reported, not applied). Each fix was proven in a scratch copy under `/tmp/opencode/05-08/` (a copy of `frontend/` with symlinked `node_modules` and `backend`, its own build) so the re-run after applying them is a formality.

**1. [defect, 05-04 deliverable] The public page's `Abrir resumo` form POST is refused in a real browser — `backend/app/auth/origin.py`.**
- **RED rows:** `share.spec.ts` (h) and (h3), both themes-independent, 4 runs in a row:
  ```
  Error: POST /open: {"detail":"origin not allowed"}
  Expected: 200
  Received: 403
  ```
  and for (h3) `expect(received).toHaveLength(expected) Expected length: 1 Received length: 0`.
- **Root cause (from the Playwright trace of the failed row):** the browser's form submission carries
  ```
  URL http://localhost:8080/s/<token>/open
     Content-Type : application/x-www-form-urlencoded
     Origin : null
     Sec-Fetch-Dest : document
     Sec-Fetch-Mode : navigate
     Sec-Fetch-Site : same-origin
    status 403
  ```
  The page is served with the global `Referrer-Policy: no-referrer` (D-04, `security_headers.py`); per the Fetch standard ("append a request `Origin` header") a request whose mode is not `cors` under that referrer policy serializes `Origin` as `null` — which is what a `<form method="post">` navigation is. `OriginCheckMiddleware` refuses any present `Origin` outside the allowed set, so the therapist sees the JSON `{"detail":"origin not allowed"}` instead of the resumo. The SPA's own `fetch()` POSTs are unaffected only because `fetch()` defaults to mode `cors`, which skips that step; 05-04's `TestClient` rows never sent a browser's headers (no `Origin` → allowed; a foreign `Origin` → 403). **The owner's manual gate (a real link through WhatsApp) would have caught it on the phone; it is caught here before the deploy.**
- **Proposed fix (one condition in `OriginCheckMiddleware.__call__`, no path exemption, D-04's headers untouched):** treat `Origin: null` as same-origin when the browser's own Fetch Metadata says so — `Sec-Fetch-Site: same-origin` is set by the browser and cannot be forged by a page (a cross-site page's post carries `cross-site`, still refused):
  ```python
  if (
      origin is not None
      and origin not in self.allowed
      # `Referrer-Policy: no-referrer` serializes `Origin` as `null` on a form POST (Fetch,
      # "append a request Origin header"); the browser's own Fetch Metadata still attests
      # the request is same-origin — never a cross-site page.
      and not (origin == "null" and fetch_site == "same-origin")
  ) or fetch_site == "cross-site":
  ```
  with backend rows: `Origin: null` + `Sec-Fetch-Site: same-origin` on `POST /s/{token}/open` → 200; `Origin: null` + `cross-site` → 403; `Origin: null` without Fetch Metadata → 403 (today's behaviour). Alternative, if the owner prefers the page to carry its own policy: a `<meta name="referrer" content="same-origin">` in `pages.py` (the token lives in the path, which `same-origin` would then send only to our own origin) — a departure from D-04's literal `no-referrer`, hence not the recommendation.
- **Scratch proof that nothing else stands between (h)/(h3) and green** (`/tmp/opencode/05-08/scratch/scratch.spec.ts`, `task1-scratch.log`): with the POST accepted through the context's request, the open page carries exactly what the rows assert (both note bodies, `Combinados da semana` with the three commitments, `Link de leitura única · aberto agora. Este link não abre de novo.`, one `h1`, one `main`, no cookie ever), a second fresh context reads `Este resumo já foi aberto`, and two parallel opens yield `opened=[1,0] consumed=[0,1]` — `2 passed (11.8s)`. Once the middleware accepts the browser's post, rows (h) and (h3) run their own clicks and pass.

**2. [44 px rule, D-10] Two Phase 5 controls are under 44 px — `frontend/src/features/share/share.css`, `frontend/src/features/privacy/privacy.css`.**
- **RED rows:** `a11y-share.spec.ts` (both themes, the Pauta/step-1/step-2 row and the Ajustes/drawer/erase row = 4 of 6) and the new entry row of `a11y-sessions.spec.ts` (both themes = 2 of 4):
  ```
  Error: pauta entry (light): .share-entry .btn 44 px tall      Expected: >= 44   Received: 40
  Error: transparency drawer (light): .proc-drawer .vs-text-btn 44 px tall   Expected: >= 44   Received: 26
  Error: pauta share entry at 360 px (light): .share-entry .btn 44 px tall    Expected: >= 44   Received: 40
  ```
  (same in `dark`). The inventory of every other Phase 5 control was measured in one pass (`task3-probe.log`): `.sh__row` 62 px, `.sh__search` 44, `.sh__foot-btn` 44, `.ns__back` 44, `.sh__mode` 44, `.doc__intro-input` 98, `.sh__opening .btn` 44, `.sh__field input` 44, `.sh__cta .btn--primary` 44, `.ns__text-btn` 44, `.linkbox__copy` 44, `.ns__text-btn--danger` 44, `.ns-confirm__row button` 44, `.priv__actions .btn` 44, `.priv__link-row` 44, `.priv__danger` 44, `.ai-card__confirm-row button` 44, `.priv__erase-input` 44, the public `button[type=submit]` 44 — and everything inside the 360 px viewport.
- **Proposed fix (two rules; the base `.btn` is `min-height: 40px` and `.vs-text-btn` has none):**
  ```css
  /* share.css, after .share-entry .hint */
  .share-entry .btn { min-height: 44px; }
  /* privacy.css, before .proc-root */
  .proc-drawer .vs-text-btn { min-height: 44px; }
  ```
- **Scratch proof** (`scratch-fe`, a copy of the frontend with the two rules and its own build): `a11y-share.spec.ts` → **6 passed (1.1m)**, `a11y-sessions.spec.ts` → **4 passed (1.2m)**.

**3. [stale pin, Phase 4 spec] `frontend/e2e/appearance.spec.ts:255` still expects the Phase 1 heading `Privacidade`.**
- **RED:** `npx playwright test e2e/appearance.spec.ts` → `4 passed, 1 failed`: `Ajustes breathes as approved … Acesso → Aparência → Privacidade → IA` fails with
  ```
  - Expected  - 1      "Privacidade",
  + Received  + 1      "Privacidade e dados",
  ```
  Every rhythm assertion passes (24 px between the four cards incl. the new one, 20 px inside); only the heading moved (05-03 replaced the placeholder heading with the card's own `privacy.title`). Not in this plan's `<files>` (the plan named `pwa`, `a11y-sessions`, `a11y-ai`), nor in 05-03's / 05-07's.
- **Proposed fix:** line 258 `'Privacidade',` → `'Privacidade e dados',` (and the test title's `Privacidade → IA` may follow).

**Resolution (orchestrator, after the executor returned):** the three fixes were applied in commit `49457e2` — (1) the one condition in `OriginCheckMiddleware` (`Origin: null` accepted only with `Sec-Fetch-Site: same-origin`) with five backend rows written RED first (`test_browser_form_post_under_no_referrer_opens_the_resumo`: RED `assert 403 == 200` → GREEN; four parametrized refusals pinning every other `null`); (2) `.share-entry .btn { min-height: 44px }` and `.proc-drawer .vs-text-btn { min-height: 44px }`; (3) `'Privacidade e dados'` in `appearance.spec.ts`. Then, on the quiet box, exactly: `cd frontend && npx playwright test` (every spec incl. the three new ones), `npm run test:a11y`, and `cd backend && .venv/bin/pytest -q` for the new middleware rows — **results:** `npx playwright test` **93 passed (13.3 min, exit 0)**, `npm run test:a11y` **26 passed (4.7 min)**, backend `pytest` **514 passed, 1 skipped** (509 + the 5 new rows), `ruff check` / `ruff format --check` / `mypy app` clean, `alembic heads` → `0007_shares (head)`; frontend `vitest run` 76 files / **790 passed**, `vite build` ok, `check:i18n` ok, `eslint .` exit 0, `prettier --check .` clean, `tsc --noEmit` exit 0, `check-wrong-key` → 503. Re-summarized as `status: complete`. The 05-04 SUMMARY's "Hand-off for plan 05-08" believed "the middleware already lets it through" (05-RESEARCH.md pitfall 5 said the same) — true for an API request, false for a browser form under `no-referrer`.

## Performance

- **Duration:** 62 min (≈ 10 min of it in the background Playwright loop of Task 4 and ≈ 3 min in two SIGTERM'd `mypy` runs and their retries)
- **Started:** 2026-12-28T12:48:55Z
- **Completed:** 2026-12-28T13:50:47Z
- **Tasks:** 4
- **Files modified:** 11 + this SUMMARY (3 created under `frontend/e2e/`, 8 modified incl. the four docs)

## Accomplishments

- `share.spec.ts` (13 rows): the entry on the Pauta sends nothing; step 1 offers the agenda with nothing checked, the Caderno search reaches a note that is not on the agenda (`citado` in a closed session), the commitments block lists the three commitments only when checked and `Ver prévia` needs a note; step 2 is exactly the two selected notes (the unselected agenda note absent), `De Anônimo · 2 notas`, the empty opening note, the alias `Gui` and back; `✦ Sintetizar abertura` moves the fake provider's counter by exactly one, fills two editable lines and leaves every note block untouched (and writes nothing — `ai_questions` stay null); a consent revoked through the API disables the ✦ with the Ajustes hint once the page session knows it; a crisis note among the selected ones gets the CVV block with zero calls while the deterministic preview still shows it; `1 leitura` → the link box (`expira após 1 leitura`, the url read from `<code>`, `GET /api/shares` one row with `url: null`) → `Copiar` → `✓ Copiado` + `✓ Link copiado!` and the URL on the clipboard; the public page in a fresh context (no cookies, `cache-control: no-store`, `x-robots-tag: noindex, nofollow`, no `set-cookie`, no `<script`, no note text on the gate) → `Abrir resumo` → … (the two rows red on finding 1); the owner's worker-controlled browser gets the gate page (`#root` absent, no tab bar, no redirect) and two contexts on a single-use link see exactly one document (scratch-proven); `expireShare` → `Este link expirou`, `active_links` 0; `Revogar link` asks first (`Cancelar` focused), the sheet says `Link revogado…`, `Criar novo link` is focused, `GET /api/shares` keeps the revoked row, a fresh context reads `Este link foi revogado` on GET and POST, `/s/not-a-token` → 404 `Link inválido`; `Só texto` copies the document with the typed alias and opening (`Resumo para a sessão\nDe Gui…`, no unselected note, no `Texto bruto`) and leaves `GET /api/shares` and the provider counter unmoved.
- `privacy.spec.ts` (7 rows): the link row `Pauta da semana · 1 leitura · ainda não aberto` with the quiet `Revogar` (`.priv__danger`) → `Cancelar` focused → the confirm → the `Revogado` badge and `Revogado em …`, `active_links` 0, `Este link foi revogado` on the public page; `Exportar JSON` downloads `entre-sessoes-2026-12-28.json` that parses, names the app, carries the voice note's `raw_transcript` (from the fake STT) and the typed note's `original_body` (kept through `PATCH … preserve_original`), `audio_files_excluded`, and no `password_hash` / `webauthn` / `credential_id` / key; `Exportar Markdown` downloads `entre-sessoes-2026-12-28.md` with `# Entre Sessões — exportação de …`, `## Notas`, one `### {title}` per note, `> **Texto original**` and the raw words quoted line by line under `> **Texto bruto**`; no notice without audio, `Você tem 1 áudio guardado…` with one (the `.bin` encrypted, not `RIFF`), the Markdown names it as excluded; the drawer lists the three processors with their Local badges and `Nada sai do servidor…`, `Fechar` focused, `aria-expanded` both ways; `Apagar todos os meus dados` → `Fica: seu login e suas passkeys.`, `Agora: 2 notas, 1 áudios, 1 links ativos.`, `Cancelar` focused, `apagar` refused, `APAGAR` enables, `Cancelar` closes and refocuses the door, the typed erase reloads to the empty inbox (`Nada por aqui ainda`), `/api/notes` `[]`, `/api/data` all zeros, `/api/shares` `[]`, the consent `{given: false, at: null}`, the four IndexedDB stores 0 (a draft had been typed), the `.bin` gone, `authenticated: true`, `has_passkey: true`, and a new login with the virtual authenticator succeeds; axe clean on Ajustes after an erase with the empty states.
- `a11y-share.spec.ts` (6 rows at 360 px): every Phase 5 surface and state in Claro and Cacau — axe 0 violations where the rows reached (the first 44 px gap stops a row), 44 × 44 and inside the viewport for every control except the two reported; the public gate / open / consumed / expired pages as standalone documents in both `colorScheme` emulations pass in both themes: one `h1`, one `main`, no `#root`, no `<script>`, the 44 px submit button, no horizontal scroll, and the token set of the emulated scheme observed through `getComputedStyle` (`rgb(247, 244, 238)` / `rgb(35, 23, 20)` backgrounds, `rgb(142, 82, 56)` / `rgb(227, 167, 91)` buttons).
- `pwa.spec.ts` gains the end-to-end half of 05-03's denylist gate (the owner's worker-controlled page: the `/s/{token}` navigation comes from the network, the gate renders, `#root` is absent, `/s/not-a-token` is the invalid page); `a11y-sessions.spec.ts` asserts the Pauta entry as a ≥ 44 px target inside 360 px (red on finding 2, green in the scratch); `a11y-ai.spec.ts` untouched — the new card before IA breaks none of its assertions (10 passed); `test:a11y` lists the new spec.
- Docs: README gains `### Selective sharing & privacy (Phase 5)` (the entry, the deterministic preview and the optional `✦ Sintetizar abertura`, the three modes, the frozen snapshot, the public page's gate / headers / rate limit / redacted log, the two exports without audio, the typed erase keeping the login, the transparency drawer, the deploy notes with the `PUBLIC_BASE_URL` / `SHARE_RATE_LIMIT_PER_MINUTE` table and the nginx access-log note), the self-hosting step 4 mentions `/s/`, and "Privacy in this phase" is rewritten for Phase 5; `.env.example` gains the two keys with comments; `STATE.md` records Phase 5 executed locally with the seven wave commits, the counts, the two findings and the owner gate; `ROADMAP.md` marks `05-01`…`05-08` `[x]` with the commits and counts, the Phase 5 line and the progress row as executed locally.
- No new package (**D-11 informational checkpoint: `05-RESEARCH.md` § 3 lists none and none was installed**).

## TDD evidence (RED → GREEN → REFACTOR)

No commit was made by this executor (hard override 1: the orchestrator commits after the wave), so the RED → GREEN → REFACTOR record lives here. Every run's full output is under `/tmp/opencode/05-08/` (the log names below). Excerpts are verbatim. `dist/` was rebuilt from HEAD before the first run (the stack serves it).

### Task 1 — `share.spec.ts`

**RED, first run — INVALID** (`task1-red.log`, `cd frontend && npx playwright test e2e/share.spec.ts`, 12:50:55Z → 12:51:00Z, exit 1): Playwright's ESM loader refuses the spec's imports of the helpers that do not exist yet, so nothing ran — a load failure authorizes nothing:
```
SyntaxError: The requested module './fixtures' does not provide an export named 'expireShare'
Error: No tests found.
EXIT=1
```

**RED, assertion-level run** (`task1-red-b.log`, same command after adding the four helpers as throwing scaffolds — `throw new Error('… RED scaffold (not implemented)')`, the `export {}` analog of 05-06 / 05-07; no production line), exit 1 — **10 failed, 3 passed (1.7m)**:
```
(a) … Error: shareCount: RED scaffold (not implemented)        at share.spec.ts:153:16
(b) … Error: shareCount: RED scaffold (not implemented)        at share.spec.ts:230:16
(c) … Error: expect(locator).toHaveText(expected) failed
        - "Acordei com o peito apertado antecipando a fala do relatório."     (my expectation: the second line only)
        + "Ansiedade antes da reunião de terça\nAcordei com o peito apertado…"  (the document copies the whole `body`)
(e) … Error: expect(locator).toBeDisabled() failed   ✦ Sintetizar abertura   Expected: disabled   Received: enabled
(g) … Error: shareCount: RED scaffold (not implemented)
(h) … Error: publicContext: RED scaffold (not implemented)
(h3) … Error: publicContext: RED scaffold (not implemented)
(i) … Error: publicContext: RED scaffold (not implemented)
(j) … Error: publicContext: RED scaffold (not implemented)
(k) … Error: shareCount: RED scaffold (not implemented)
  10 failed
  3 passed (1.7m)
EXIT=1
```
Semantic assessment: valid RED — every target test executed and failed inside its body; the three passes ((d), (f), (h2)) are rows whose Phase 5 surfaces already integrate (05-06's wiring, the fake provider, the `/s/` denylist) — they are this plan's integration proof, not a RED of those features. Two failures were findings rather than scaffolds: (c) was my expectation (the document's body is the note's whole text — corrected to `at(NOTES, 0).body`), and (e) revealed that a fresh page never reads the consent status: the Phase 4 store (D-14, reused as it is) knows a revoke only once a surface reads it, exactly as `ai.spec.ts` (a)/(i) prove for the note sheet — the row was rewritten to that locked behaviour (Decisions).

**GREEN, first run** (`task1-green-a.log`, after the four helpers — `publicContext`, `openShareLink`, `shareCount`, `expireShare` — and the two row corrections), exit 1 — `4 failed, 9 passed (1.6m)`: (e) still on my wording (`Revogado em` is the store's in-session memory; the card reads `Ainda não autorizado` after an API revoke — `ConsentState` carries no `revoked_at`), (k) a wrong argument (`aiCalls(page.request)` → `aiCalls(page)`), and (h)/(h3) on **finding 1** — `Expected: "Resumo para a sessão"` … `element(s) not found`, the page body being `{"detail":"origin not allowed"}`. **GREEN, second run** (`task1-green-b.log`): **2 failed, 11 passed (1.6m)** — only (h) and (h3), on finding 1.

**Scratch proof** (`task1-scratch.log`, a spec under `/tmp` importing the real fixtures; `origin` cannot be rewritten on a navigation by `page.route`, so the POST was made through the context's request): `SCRATCH_H_OK`, `SCRATCH_H3 opened= [1,0] consumed= [0,1] status= [200,200]`, `2 passed (11.8s)`.

**REFACTOR** (`task1-refactor.log`): the public-page assertions of (h), (h2), (i), (j) in one `expectPublicState(page, state)` over a `PUBLIC_STATES` table (one `h1`, the sentence, no app shell, `Abrir resumo` only on the gate, no note text except on the open page); the POST of (h) asserted through `waitForResponse` so the defect reads `POST /open: {"detail":"origin not allowed"} Expected: 200 Received: 403`. Still **2 failed, 11 passed (1.4m)** — the same two rows, the same reason. Type-check of the e2e files with the project's compiler and options (narrow `include`, a diagnostic): exit 0.

### Task 2 — `privacy.spec.ts`

**RED** (`task2-red.log`, `cd frontend && npx playwright test e2e/privacy.spec.ts`, the two helpers added as throwing scaffolds alongside the spec — the loader failure mode was proved by Task 1's first run; `seedNotes` without the `voice` option yet), exit 1 — **5 failed, 2 passed (47.2s)**:
```
(b) … Error: expectDownload: RED scaffold (not implemented)
(c) … Error: expectDownload: RED scaffold (not implemented)
(d) … Error: seedKeptAudio: RED scaffold (not implemented)
(f) … Error: seedKeptAudio: RED scaffold (not implemented)
(g) … Error: seedKeptAudio: RED scaffold (not implemented)
  5 failed
  2 passed (47.2s)
EXIT=1
```
(a) and (e) passed before GREEN — the card and the drawer of 05-07 already integrate; they are the integration proof.

**GREEN, first run** (`task2-green-a.log`, after `expectDownload`, `seedKeptAudio` and `seedNotes({ voice: true })` — the WAV posted to `POST /api/transcriptions` as `audio/webm`, the fake's raw transcript kept on the note), exit 1 — `1 failed, 6 passed (52.2s)`: (c) on my expectation — the Markdown quotes the raw transcript **line by line** (`>   Percebi que penso tanto   antes de agir` / `>` / `>` / `> que travo sempre que não tenho garantia.`), the patient's spacing kept; corrected to assert each non-blank raw line as a quoted line (`> ${line.trimEnd()}`). **GREEN, second run** (`task2-green-b.log`): **7 passed (47.4s)**, exit 0.

**REFACTOR** (`task2-refactor.log`): the "everything is gone" assertions live in one `expectEverythingErased(page)` (the empty inbox, no redirect, `authenticated`/`has_passkey`, `/api/notes` `[]`, `/api/data` zeros, `/api/shares` `[]`, the consent, the four IndexedDB stores, the `.bin`), moved up with the other helpers. Still **7 passed (50.4s)**, exit 0.

### Task 3 — `a11y-share.spec.ts` at 360 px, `test:a11y`, the two existing specs

**RED** (`task3-red.log`, `cd frontend && npx playwright test e2e/a11y-share.spec.ts`), exit 1 — **4 failed, 2 passed (1.0m)**:
```
(light) Pauta entry, step 1 and step 2 …  Error: pauta entry (light): .share-entry .btn 44 px tall      Expected: >= 44   Received: 40
(light) Ajustes › Privacidade e dados …  Error: transparency drawer (light): .proc-drawer .vs-text-btn 44 px tall   Expected: >= 44   Received: 26
(dark)  … the same two
(light) the public page as a standalone document …  ✓ (10.5s)
(dark)  the public page as a standalone document …  ✓ (10.3s)
  4 failed
  2 passed (1.0m)
EXIT=1
```
Semantic assessment: valid RED on **finding 2** — `tapTargetsOfAtLeast44` stops a row at the first short control, so a one-pass probe (`task3-probe.log`) measured every selector of the spec on the real tree: the complete list of controls under 44 px is exactly `.share-entry .btn` (40) and `.proc-drawer .vs-text-btn` (26) (the inventory is quoted under Gate status 2); the native 20 px checkbox is the label's, not a target; the public page passes in both schemes.

**GREEN (in the scratch copy only — the two CSS rules are outside the boundary)**: `a11y-share.spec.ts` → **6 passed (1.1m)**, `a11y-sessions.spec.ts` → **4 passed (1.2m)** (`task3-scratch-*.log`). On the real tree the rows stay red as quoted.

**The two existing specs and the script:**
- `pwa.spec.ts` + the `/s/{token}` row: `npx playwright test e2e/pwa.spec.ts` → **1 passed (10.4s)**, exit 0 (`task3-pwa.log`) — the row was green on the first run (the denylist of 05-03 and the `/s/` exclusion of 05-04 already work end to end; it is the regression guard the plan asked for).
- `a11y-sessions.spec.ts` + the entry row: `npx playwright test e2e/a11y-sessions.spec.ts` → **2 failed, 2 passed (46.1s)** (`task3-a11y-sessions.log`) — the two `Phase 3 surfaces` rows fail on the 40 px entry (finding 2); the `kept audio player` rows pass; nothing else changed.
- `a11y-ai.spec.ts`: **untouched** (the Privacidade e dados card before IA breaks none of its assertions) — `npx playwright test e2e/a11y-ai.spec.ts` → **10 passed (1.9m)**, exit 0 (`task3-a11y-ai.log`).
- `package.json` `test:a11y` → `… a11y-sessions.spec.ts e2e/a11y-share.spec.ts`.

**REFACTOR:** the public-page loop shares `page360()` (a 360 px page in one theme over a seeded agenda) and the inner `expectStandalone(label, hasButton)`; the unused step helper was removed before the run. No CSS was changed in the tree.

### Task 4 — Full suites (blocking) + docs + STATE / ROADMAP

Every command of the plan's two `<automated>` chains was run; the Playwright steps one spec file per invocation (override 8). Verbatim outputs under "Final verify" below. Docs: `README.md`, `.env.example`, `.planning/STATE.md`, `.planning/ROADMAP.md` as the plan's Task 4 prescribes (the acceptance greps: `grep -c '### Selective sharing & privacy (Phase 5)' README.md` → 1, `PUBLIC_BASE_URL` → 1 line, `SHARE_RATE_LIMIT_PER_MINUTE` → 1 line; `.env.example` → both keys; `STATE.md` → "Phase 5 executed locally" and the owner gate; `ROADMAP.md` → `- [x] 05-0N-PLAN.md` for N = 1…8).

## Final verify (Task 4, verbatim)

**Frontend chain** — `cd frontend && npm run test:unit && npm run build && npx playwright test && npm run test:a11y && npm run test:wrongkey && npm run check:i18n && npx eslint . && npx prettier --check . && npx tsc --noEmit`, every step run, the two multi-spec Playwright steps as one invocation per spec file (override 8), in this order (`task4-static.log`, `task4-tsc.log`, `task4-build-unit.log`, `pw-summary.log`):

```
> node scripts/check-i18n.mjs
check-i18n: ok                          I18N_EXIT=0
npx eslint .                            ESLINT_EXIT=0
Checking formatting...
All matched files use Prettier code style!
                                        PRETTIER_EXIT=0
check-wrong-key: 503 {'status': 'error', 'db': 'error'}
                                        WRONGKEY_EXIT=0
npx tsc --noEmit (whole program, first attempt, 20 s)
                                        TSC_EXIT=0
✓ built in 785ms · precache 17 entries (673.20 KiB)
                                        BUILD_EXIT=0
 Test Files  76 passed (76)
      Tests  790 passed (790)
                                        UNIT_EXIT=0
```

`npx playwright test` — every spec file of `e2e/` in its own invocation, on the final tree (`pw-summary.log`, one line per spec):
```
# run-specs.sh (pw-summary.log), one invocation per spec file, in this order:
a11y-auth attempt 1 EXIT=0    4 passed (24.3s)
a11y-shell attempt 1 EXIT=0   6 passed (41.8s)
a11y-voice attempt 1 EXIT=0   6 passed (1.3m)
ai attempt 1 EXIT=0          10 passed (1.4m)
appearance attempt 1 EXIT=1   4 passed (50.1s)   1 failed        ← finding 3 (the Privacidade heading pin)
auth attempt 1 EXIT=0         2 passed (24.1s)
capture attempt 1 EXIT=0      2 passed (27.2s)
full attempt 1 EXIT=0         1 passed (25.6s)
note-sheet attempt 1 EXIT=0   2 passed (31.6s)
post-session attempt 1 EXIT=0 3 passed (43.2s)
sessions attempt 1 EXIT=0     2 passed (34.4s)
skeleton attempt 1 EXIT=0     1 passed (11.3s)
voice-offline attempt 1 EXIT=0 3 passed (35.8s)
voice attempt 1 EXIT=0        5 passed (1.0m)
=== run-specs END 2026-12-28T13:43:11Z ===
# the six spec files run earlier in this session on the same final tree, one invocation each:
share        2 failed, 11 passed (1.4m)   ← (h), (h3): finding 1
privacy      7 passed (50.4s)             EXIT=0
a11y-share   4 failed, 2 passed (1.0m)    ← finding 2
pwa          1 passed (10.4s)             EXIT=0
a11y-sessions 2 failed, 2 passed (46.1s)  ← finding 2
a11y-ai      10 passed (1.9m)             EXIT=0
# 20 spec files, 93 tests: 84 passed, 9 failed — the 9 are exactly the three findings (2 + 6 + 1 rows)
```

`npm run test:a11y` — the five files it lists, each run on its own (the same invocations as above): `a11y-shell` 6 passed · `a11y-auth` 4 passed · `a11y-voice` 6 passed · `a11y-sessions` **2 failed, 2 passed** (finding 2) · `a11y-share` **4 failed, 2 passed** (finding 2).

**Backend chain** — `cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads` (`task4-backend-light.log`, `task4-pytest.log`):
```
=== pytest attempt 1 START 2026-12-28T13:43:56Z ===
........................................................................ [ 14%]
........................................................................ [ 28%]
........................................................................ [ 42%]
........................................................................ [ 56%]
........................................................................ [ 70%]
........................................................................ [ 84%]
....................s................................................... [ 98%]
......                                                                   [100%]
=============================== warnings summary ===============================
StarletteDeprecationWarning: 'HTTP_422_UNPROCESSABLE_ENTITY' is deprecated. …   (the pre-existing class, 5 sites)
PYTEST_EXIT=0 END 2026-12-28T13:49:41Z
--- ruff check app tests
All checks passed!
RUFF_CHECK_EXIT=0
--- ruff format --check app tests
103 files already formatted
RUFF_FORMAT_EXIT=0
--- mypy app attempt 1 2026-12-28T13:36:19Z
Terminated                                        MYPY_EXIT=143   (override 4)
--- mypy app attempt 2 2026-12-28T13:37:05Z
Terminated                                        MYPY_EXIT=143   (override 4)
--- mypy app attempt 3 2026-12-28T13:38:20Z
Success: no issues found in 67 source files
MYPY_EXIT=0
--- alembic heads
0007_shares (head)
ALEMBIC_EXIT=0
```

## Files Created/Modified

- `frontend/e2e/share.spec.ts` — the share flow spec (a)…(k) + (h2) the owner's worker-controlled browser + (h3) two contexts on a single-use link; `expectPublicState`, `seedForShare`, `selectTwoNotes`, `toPreview`, `linkUrl`, `publicGet`.
- `frontend/e2e/privacy.spec.ts` — the privacy spec (a)…(g); `seedForPrivacy`, `openPrivacyCard`, `localStoreCounts`, `expectEverythingErased`.
- `frontend/e2e/a11y-share.spec.ts` — 3 surfaces × Claro/Cacau at 360 px + the public page in both color schemes; `page360`, `expectStandalone`.
- `frontend/e2e/fixtures.ts` — `publicContext`, `openShareLink`, `shareCount`, `expireShare`, `expectDownload`, `seedKeptAudio`; `seedNotes` gains `voice`; `TONE_WAV` shared with `FAKE_MIC_ARGS`; `BrowserContext` import.
- `frontend/e2e/pwa.spec.ts` — the `/s/{token}` row (imports `at`, `seedNotes`).
- `frontend/e2e/a11y-sessions.spec.ts` — the Pauta entry as a ≥ 44 px target at 360 px (imports `insideViewportWidth`).
- `frontend/package.json` — `test:a11y` lists `e2e/a11y-share.spec.ts`.
- `README.md` — the Phase 5 subsection, the two env keys, the nginx log note, step 4 `/s/`, the Privacy block for Phase 5.
- `.env.example` — `PUBLIC_BASE_URL`, `SHARE_RATE_LIMIT_PER_MINUTE`.
- `.planning/STATE.md`, `.planning/ROADMAP.md` — Phase 5 executed locally, the commits and counts, the findings, the owner gate.
- `frontend/e2e/a11y-ai.spec.ts` — **not modified** (verified green, 10 passed); `frontend/e2e/local-stack.ts` — **not modified** (`stackEnv(false)` already exported what `expireShare` needed).

## Decisions Made

Listed in the frontmatter (`key-decisions`). The one worth the verifier's eye: rows (e) of both specs were corrected to the real, decided behaviour rather than the plan's wording — the consent knowledge is the Phase 4 store's (D-14), and the transparency drawer links no policy on the fake stack (D-11 forbids a real provider in the e2e). Neither correction weakens a must_have: "a revoked consent disables the button" is proven once the page session knows the revoke, exactly as `ai.spec.ts` (i) proves it for Phase 4.

## Deviations from Plan

**1. [Boundary / gate — reported, not fixed; hard overrides 2 and 5] Finding 1: the public page's `Abrir resumo` form POST is refused by `OriginCheckMiddleware` in a real browser (403 `origin not allowed`).**
- **Found during:** Task 1 GREEN (rows (h) and (h3)), confirmed from the trace and by the scratch proof; see Gate status 1 for the exact output, the root cause (`Origin: null` under `Referrer-Policy: no-referrer` on a form navigation, Fetch standard) and the proposed one-condition fix in `backend/app/auth/origin.py` with its test rows.
- **Impact:** the deliverable of 05-04 (outside this plan's boundary) cannot do the one thing it exists for in a real browser; every other public-page state (gate, consumed, expired, revoked, invalid) and every owner-side behaviour is green. `status: halted` until the fix lands and `share.spec.ts` is re-run. **Resolved by the orchestrator (commit `49457e2`):** the proposed condition in `backend/app/auth/origin.py`, five backend rows in `tests/test_share_public.py` written RED first, `share.spec.ts` re-run → 13 passed.

**2. [Boundary / gate — reported, not fixed; hard overrides 2 and 5] Finding 2: two 44 px CSS gaps (D-10).**
- **Found during:** Task 3 RED (`a11y-share.spec.ts` 4 of 6 rows; the new row of `a11y-sessions.spec.ts` 2 of 4). The plan's GREEN names "the CSS fixes the spec reveals", but `share.css` / `privacy.css` are not in `<files_boundary>`. **Resolved by the orchestrator (commit `49457e2`):** both rules applied; `a11y-share.spec.ts` → 6 passed, `a11y-sessions.spec.ts` → 4 passed. The two rules and the scratch proof (6/6 and 4/4 with them) are under Gate status 2.

**3. [Boundary — reported, not fixed] Finding 3: `appearance.spec.ts` pins the pre-Phase-5 `Privacidade` heading.**
- **Found during:** Task 4, the one-spec-per-invocation run of `appearance.spec.ts` (`4 passed, 1 failed`). The file is outside the boundary and was not among the three existing specs the plan named. One-word fix under Gate status 3. **Resolved by the orchestrator (commit `49457e2`):** `appearance.spec.ts` → 5 passed.

**4. [Environment — override 8] The binding multi-spec Playwright commands were not run as one command.**
- `npx playwright test`, `npm run test:a11y` and the whole `npm test` chain run several spec files in one invocation, which override 8 forbids in this memory budget ("ONE spec file per invocation"). Every spec file was run individually on the final tree instead (the same set, the same config, the same stack); the orchestrator re-runs the exact commands on the quiet box before the commit. No spec was skipped, split into a weaker test or substituted. **Done:** `npx playwright test` → 93 passed in one invocation; `npm run test:a11y` → 26 passed.

**5. [Environment — override 4] SIGTERMs under contention.** `mypy app` was `Terminated` (exit 143) twice while the Playwright loop ran in this session's background, and passed on the third attempt after the 30 s pause (`Success: no issues found in 67 source files`); no Playwright run and no pytest run was killed. (The Task 1–3 runs were all single-spec foreground runs that completed.)

**6. [TDD process] The RED of each new spec needed throwing scaffolds of its helpers.** Playwright's ESM loader refuses a missing named export for the whole file (Task 1's first run, quoted), a load failure that authorizes nothing; the helpers were first added as `throw new Error('… RED scaffold')` (the analog of 05-06 / 05-07's `export {}` scaffolds), implemented only in GREEN. For Task 2 the scaffolds were added together with the spec since the loader behaviour was already on record.

**7. [Rule 1 — faults in my own tests, corrected before GREEN; no code was bent]**
- Task 1 (c): I expected `.doc__body` to hold the note's second line; the document copies the whole `body` (title line included) — the expectation now reads `at(NOTES, n).body`.
- Task 1 (e): I expected the IA card to read `Revogado em` after an API revoke; `ConsentState` carries no `revoked_at`, the card reads the server (`Ainda não autorizado`) — and the row was restructured to the locked behaviour (Decisions).
- Task 1 (k): `aiCalls(page.request)` → `aiCalls(page)`.
- Task 2 (c): the Markdown quotes the raw transcript line by line (the patient's spacing kept) — asserted per quoted line.
- Task 3: the first draft carried an unused step helper with a tautological assertion — removed before the run.

**8. [Plan text — informational]**
- The plan's Task 1 GREEN lists `seedNotes` with the voice option; it is needed by Task 2's export row, and was implemented there.
- "the four existing a11y specs" are `a11y-shell`, `a11y-auth`, `a11y-voice`, `a11y-sessions` (`a11y-ai` is not in `test:a11y`); the new spec was appended after them.
- The owner gate's wording "the five wave commits": the orchestrator committed per plan (seven commits for waves 1–2), recorded as such in STATE / ROADMAP.

---

**Total deviations:** 3 reported out-of-boundary findings (one a real defect of 05-04) — all three resolved by the orchestrator in commit `49457e2` and re-verified; 2 environmental, 1 TDD-process note, 1 class of corrected own-test faults, 1 textual. **Impact on plan:** every deliverable of the plan exists and every gate is green on the final tree, the Playwright ones as one-command runs on the quiet box (93 passed; `test:a11y` 26 passed).

## Issues Encountered

- Chromium's `page.route()` cannot rewrite `Origin` on a navigation request, so the first scratch emulation of the fixed middleware was moot; the proof went through the API POST the middleware accepts and rendered the server's HTML.
- `POST /api/transcriptions` and `POST /api/notes/{id}/audio` accept `audio/webm|mp4|x-m4a|mpga` only — the tone WAV is posted as `audio/webm` (the fake provider and the audio store never inspect the bytes), as `test_audio_store.py` does.

## Known Stubs

None. The two throwing scaffolds were replaced by their implementations in GREEN (`grep -n "RED scaffold" frontend/e2e/*.ts` → nothing).

## User Setup Required

None — no mandatory key. Two optional keys documented in `.env.example`: `PUBLIC_BASE_URL` (empty = `APP_ORIGIN`) and `SHARE_RATE_LIMIT_PER_MINUTE` (default 30).

## Packages (D-11 informational checkpoint)

**Pinned package list: none new.** `05-RESEARCH.md` § 3 lists no npm or PyPI dependency and none was installed: the installed `@playwright/test` 1.66.1 (downloads, `emulateMedia`, `grantPermissions`, CDP), `@axe-core/playwright` 4.14.1, Node's `child_process` / `fs` for `expireShare`, the backend venv's `sqlcipher3` through the app's own `engine_factory`, Chromium's fake microphone WAV already in `e2e/fixtures/`. No `npm install`, no `pip install`; `package.json` (only the `test:a11y` script line) and both lockfiles are otherwise untouched.

## Owner gate (after the deploy)

Recorded in `STATE.md` and `ROADMAP.md`: deploy Phase 5 (migration `0007_shares` at startup, additive; back up `/data` first; `/s/` needs no new proxy rule; optionally `PUBLIC_BASE_URL` and `SHARE_RATE_LIMIT_PER_MINUTE=30` in `.env`; Nginx users: `access_log off` on `/s/`), then on the phone — a `1 leitura` link sent through WhatsApp to a second phone shows only the neutral card in the preview; `Abrir resumo` in the in-app browser reads the resumo; opening again → `Este resumo já foi aberto`; revoked from Ajustes → `Este link foi revogado`; the first real `✦ Sintetizar abertura` with the real provider (PT-BR quality, latency, no advice); `curl -I https://<host>/s/<token>` answers `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`; the two exports open on a computer and the server log after one shared link shows `/s/[redacted]` and no note text.

## Hand-off (for the orchestrator and the verifier)

- **The three fixes** — applied by the orchestrator in commit `49457e2`: one condition in `backend/app/auth/origin.py` (+ five backend rows), two CSS rules (`share.css`, `privacy.css`) and one word in `appearance.spec.ts`. After them, on the quiet box: `cd frontend && npx playwright test` (20 spec files incl. the three new ones), `npm run test:a11y`, `cd backend && .venv/bin/pytest -q`; then re-summarize as `status: complete`.
- **The spec helpers** are the contract for any future public-page spec: `publicContext` + `openShareLink` + `expectPublicState` (in `share.spec.ts`), `shareCount`, `expireShare`, `expectDownload`, `seedKeptAudio`, `seedNotes({ voice: true })`.
- **The edge probes this plan owns** (D-04 boundary ×2, D-06 boundary): the owner's own browser with the service worker sees the public page — **green** (`share.spec` (h2), `pwa.spec`); two contexts on a `single_use` link, exactly one document — **green in the scratch proof, red on the tree only because of finding 1** ((h3)); after `Apagar tudo` the owner is still logged in and a new passkey login works — **green** (`privacy.spec` (f)).

## TDD Gate Compliance

No commit was made by this executor (hard override 1: the orchestrator commits each plan after the wave), so the `test(05-08)` → `feat(05-08)` → `refactor(05-08)` sequence is the orchestrator's to write; the RED → GREEN → REFACTOR evidence above is the durable record. No production line preceded its failing test: the four Task 1 helpers were written after the assertion-level RED of 12:52, the two Task 2 helpers and the voice seed after the RED of 13:08, and the CSS fixes were never written in the tree (out of boundary; proven in a scratch copy after the RED of 13:20).

## Self-Check: PASSED

- Files: the 11 entries of `files_modified` exist on disk (`git status --short`: 8 ` M` + 3 `??` under `frontend/e2e/` + this SUMMARY); `frontend/e2e/a11y-ai.spec.ts` and `frontend/e2e/local-stack.ts` are untouched by design (both listed in `<files_boundary>`, neither needed a change); nothing else is in the tree.
- Acceptance criteria, re-run: `share.spec.ts` has 13 `test(` rows and contains `Abrir resumo` (9), `Este resumo já foi aberto` (4), `Este link expirou` (2), `Este link foi revogado` (3), `✓ Link copiado!` (3); `fixtures.ts` exports `publicContext`, `openShareLink`, `shareCount`, `expireShare`, `expectDownload`, `seedKeptAudio`; `privacy.spec.ts` has 7 rows and contains `Exportar JSON`, `Exportar Markdown`, `Quem processa seus dados`, `APAGAR`, `audioDir`; `a11y-share.spec.ts` exists, sets the 360 px viewport and emulates both color schemes on the public page; `package.json` `test:a11y` lists it; `README.md` contains `### Selective sharing & privacy (Phase 5)`, `PUBLIC_BASE_URL`, `SHARE_RATE_LIMIT_PER_MINUTE`; `.env.example` contains both keys; `STATE.md` says "Phase 5 executed locally" and names the owner gate; `ROADMAP.md` has `- [x] 05-0N-PLAN.md` for N = 1…8.
- Gates on the final tree (orchestrator re-run after commit 49457e2): Vitest 76 files / 790 passed; build exit 0; `tsc --noEmit` exit 0; `check:i18n` ok; `eslint .` exit 0; `prettier --check .` clean; wrong-key 503; Playwright `npx playwright test` 93 passed in one invocation, `npm run test:a11y` 26 passed; backend 514 passed, 1 skipped. (Inside the executor: Playwright 93 tests = 84 passed / 9 failed (the three findings); backend 509 passed / 1 skipped; ruff check and ruff format clean; mypy clean; `alembic heads` → `0007_shares (head)`.
- No git write command was run; no file outside `<files_boundary>` was modified; no package was installed; nothing pushed.

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-28*
