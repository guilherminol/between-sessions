# Phase 05 — Validation Strategy

**Nyquist sampling (config `nyquist_validation: true`):** every behaviour in `05-CONTEXT.md` is sampled by at least one automated test at the layer where it lives, and every implementation task follows **strict TDD**: the failing test is written and run first (`RED`), the minimum code makes it pass (`GREEN`), then the code is cleaned with the tests green (`REFACTOR`). The SUMMARY of each plan records the RED output (the failing run) as proof.

## Test Infrastructure

| Layer | Tool | Where | Notes |
|---|---|---|---|
| Backend units (document builder, share service, state machine, exports, erase, the `opening` validator) | `pytest` on the temp SQLCipher DB (`client`, `ai_client`, `stt_client`, `audio_dir`, `db_session` fixtures) | `backend/tests/test_shares.py`, `test_share_public.py`, `test_share_logging.py`, `test_privacy.py`, `test_ai_opening.py`, `test_ai_guardrails_adversarial.py` (extended) | the fake LLM answers `opening`; `TestClient` reads the public HTML; the audio directory fixture proves the file-first erase |
| API contracts | `TestClient` | same files | 201 / 204 / 404 foreign / 422 `unknown_note`, `confirm_mismatch`, `ai_input_too_large` / 403 consent / 422 `ai_output_refused` / 429 public rate limit; migration 0007 round trip; the `/s/` SPA-fallback exclusion |
| Frontend units | Vitest + Testing Library (jsdom) | `features/share/{api,shareText,ShareSheet,ShareSelection,SharePreview,ShareLinkBox}.test.ts(x)`, `features/privacy/{api,PrivacyCard,TransparencyDrawer,EraseDialog}.test.tsx`, `features/settings/SettingsPage.test.tsx`, `features/sessions/{AgendaView,SessionsPage}.test.tsx`, `i18n.test.ts` | `fetch` mocked per feature; the AI consent store mocked through its module; `fake-indexeddb` for `clearLocalData` |
| Build guards | `npm run build`, `check:i18n`, `eslint`, `prettier --check`, `tsc --noEmit` | `frontend/` | zero hardcoded PT-BR strings, tokens only |
| End-to-end | Playwright on the local stack (`STT_PROVIDER=fake`, `LLM_PROVIDER=fake`, virtual authenticator) | `e2e/share.spec.ts`, `e2e/privacy.spec.ts` (plan 05-08) | 390×844 phone viewport; the public page is opened in a **fresh context without cookies**; `page.waitForEvent('download')` for the two exports; the fake provider's call counter proves "no AI without a tap" and "Só texto creates nothing" |
| Accessibility | `@axe-core/playwright` tags `wcag2a/aa`, `wcag21a/aa` in **Claro and Cacau** (`page.emulateMedia({ colorScheme })`) | `e2e/a11y-share.spec.ts` | 0 violations on every Phase 5 surface and state; 44 × 44 targets and no horizontal scroll **at 360 px**; the public page checked as a standalone document in both color schemes |

## Sampling Rate

- **Per function** (backend): `build_document` (order, caps, originals excluded, commitments toggle, PT-BR dates, `text` rendering); `create` / `list_active` (pruning) / `revoke` (idempotent, foreign 404) / `resolve` (active, expired, consumed, revoked) / `consume` (exactly once under two calls); the five page builders (escape, headers, no note text on the gate); the access-log filter; `export_json` / `export_markdown` (every collection present, no secret field, Markdown escaping); `erase` (every table empty afterwards, audio files gone, user + credentials + sessions kept, consent nulled, wrong word 422); `_validate_opening` (blank, length, crisis, prescriptive / diagnostic / coaching / chatty, valid); `synthesize_opening` (crisis note → block with zero calls, unknown ids 422, input cap, consent 403).
- **Per component** (frontend): every component renders its strings from `strings.*`, exposes the ARIA contract of `05-UI-SPEC.md`, and has one interaction test per user action plus the outcome states (`ok`, `busy`, `consent`, `crisis`, `refused`, `error`, `revoked`, `consumed`).
- **Per flow** (e2e): entry on the Pauta → selection (agenda, search, commitments) → preview → `✦ Sintetizar abertura` (consent already given in the seeded flow; a second spec revokes it and sees the disabled button) → modes → create → `✓ Link copiado!` → revoke → `Só texto` → public page (gate → `Abrir resumo` → consumed; expired and revoked states) → Ajustes links; exports (two downloads with the right names and a JSON that parses without `password_hash`); transparency drawer; `Apagar tudo` (wrong word, `APAGAR`, empty inbox, still logged in, IndexedDB empty); axe both themes at 360 px.

## Per-Task Verification Map (TDD rows)

| Row | Plan / task | RED test(s) written first | GREEN proof | REFACTOR proof |
|---|---|---|---|---|
| 05-01-01 | 05-01 Task 1 — config keys, `Share` model, migration 0007 | `test_shares.py::test_migration_0007_round_trip`, `test_settings_defaults` (no `shares` table yet) | `alembic heads` → `0007_shares`; the two settings | naive-UTC timestamps like every model |
| 05-01-02 | 05-01 Task 2 — the deterministic document builder | `test_shares.py` document rows (no `app/share/documents.py` yet): order, originals excluded, commitments toggle, PT-BR dates, `text` | the document / `to_text` | the month table as one tuple |
| 05-01-03 | 05-01 Task 3 — service + `/api/shares` | `test_shares.py` API rows: 201 with a 43-char token in `url`, hash only in the DB, list + prune, revoke idempotent / foreign 404, `unknown_note` / `too_many_notes` / `invalid_mode`, `resolve` states, `consume` exactly once | the four routes; the state machine | `_state_of(share, now)` pure |
| 05-01-04 | 05-01 Task 4 — SUMMARY, contracts, D-11 | — (docs) | SUMMARY with the contracts and the "no new package" line | — |
| 05-02-01 | 05-02 Task 1 — the `opening` task in the five registries + service | `test_ai_opening.py` (403 with zero calls, 200 with 2–3 lines, 404 / 422 codes, prompt data without originals, nothing written) | `POST /api/ai/share/opening` contract | the excerpt cap in the limits block |
| 05-02-02 | 05-02 Task 2 — fake provider + adversarial rows | `test_ai_guardrails_adversarial.py` rows for `opening` (prescriptive / diagnostic / coaching / chatty refused after one retry; crisis → zero calls; valid passes; log without text) | `canned_opening`; the validator fixes | a parametrized helper shared with the rewrite rows |
| 05-02-03 | 05-02 Task 3 — SUMMARY and the contract for 05-06 | — (docs) | SUMMARY with the contract and the D-11 line | — |
| 05-03-01 | 05-03 Task 1 — `share.ts` + `privacy.ts` + registration, the placeholder removed | `i18n.test.ts`, `SettingsPage.test.tsx` (no placeholder) | `check:i18n` green | keys grouped as in the UI spec |
| 05-03-02 | 05-03 Task 2 — the typed clients + `shareText.ts` | `features/share/api.test.ts`, `shareText.test.ts`, `features/privacy/api.test.ts` | zod parsing, the 403 → gate path, the crisis outcome, the clipboard fallback, the download path | one `parseOrThrow` per module |
| 05-03-03 | 05-03 Task 3 — PWA denylist + SUMMARY | — (config) | `npm run build` green; `/^\/s\//` present | — |
| 05-04-01 | 05-04 Task 1 — the five page builders | `test_share_public.py` page rows (metas, both token sets, escaping, no `<script>`, no note body on the gate) | the builders + `PUBLIC_HEADERS` | `_note(section)` helper |
| 05-04-02 | 05-04 Task 2 — the public router + `/s/` out of the SPA | `test_share_public.py` route rows (gate without note bodies, POST opens, second POST consumed, expired / revoked / invalid, cross-site 403), `test_spa.py` (`/s/` never the SPA) | the two routes + the catch-all; `spa.py` exclusion | `_answer(builder, status)` |
| 05-04-03 | 05-04 Task 3 — rate limit + access-log redaction | `test_share_public.py::test_public_routes_are_rate_limited` (31st → 429), `test_share_logging.py` (`/s/[redacted]`) | the limiter on both routes; the filter installed at import | the autouse fixture beside `_fresh_login_limiter` |
| 05-04-04 | 05-04 Task 4 — compose env + SUMMARY | — (docs / env) | SUMMARY with the public contract and the D-11 line | — |
| 05-05-01 | 05-05 Task 1 — summary + JSON export | `test_privacy.py` (counts; JSON keys; `client_id` keys; no `password_hash` / `webauthn`; `Content-Disposition`; `no-store`) | the two routes | one `_collect` shared by both exports |
| 05-05-02 | 05-05 Task 2 — Markdown export | `test_privacy.py::test_export_markdown_*` (headings per note, raw / original sections, title escaping) | `text/markdown; charset=utf-8` download | `_md_title` / `_md_quote` helpers |
| 05-05-03 | 05-05 Task 3 — `POST /api/data/erase` | `test_privacy.py::test_erase_*` (wrong word 422; everything empty; `.bin` gone; user / credentials / sessions kept; a new login works; consent null; shares gone; cross-origin 403) | 204 + the counts in the log line | the table list as one module constant |
| 05-05-04 | 05-05 Task 4 — SUMMARY and the contract for 05-07 | — (docs) | SUMMARY with the four contracts and the D-11 line | — |
| 05-06-01 | 05-06 Task 1 — entry + sheet shell + step 1 | `AgendaView.test.tsx`, `SessionsPage.test.tsx`, `ShareSheet.test.tsx`, `ShareSelection.test.tsx` (nothing pre-checked, disabled CTA, search debounce, `já na pauta`) | dialog + trap + stepper; the three groups | `SelectionRow` shared |
| 05-06-02 | 05-06 Task 2 — step 2 preview + `✦ Sintetizar abertura` | `SharePreview.test.tsx` (document, alias byline, the five ✦ outcomes, the 403 → gate path, the mode radiogroup) | preview on entry and after `Editar seleção` | `ShareDocumentCard` sub-component |
| 05-06-03 | 05-06 Task 3 — modes → create → copy → revoke, `Só texto` | `ShareLinkBox.test.tsx`, `SharePreview.test.tsx` (link box, `✓ Link copiado!`, revoke confirm outside the region, `Só texto` never calls `createShare`) | the CTA switch by mode | `useTransientFlag` |
| 05-07-01 | 05-07 Task 1 — `PrivacyCard` | `PrivacyCard.test.tsx`, `SettingsPage.test.tsx` (card before IA; links + revoke confirm; two exports; audio notice 0 / 1 / 2) | the four blocks | `LinkRow` / `Block` |
| 05-07-02 | 05-07 Task 2 — `TransparencyDrawer` | `TransparencyDrawer.test.tsx` (three processors, badges, links by provider, local variant, close) | `aria-expanded` on the row button | `ProcessorRow` |
| 05-07-03 | 05-07 Task 3 — `EraseDialog` + the local half | `EraseDialog.test.tsx` (disabled until `APAGAR`, cancel, error clears nothing, success → `clearLocalData` + reload) | the four stores empty after success (fake-indexeddb) | `isEraseWord` pure helper |
| 05-08-01 | 05-08 Task 1 — e2e `share.spec.ts` | written first (fails: no entry button, no sheet, no public page) | green on the fake stack (a)…(k) | `expectPublicState` helper |
| 05-08-02 | 05-08 Task 2 — e2e `privacy.spec.ts` | written first | downloads, drawer, erase (a)…(g) | `expectEverythingErased` helper |
| 05-08-03 | 05-08 Task 3 — `a11y-share.spec.ts` + 44 px at 360 | written first | 0 violations twice in a row; the public page in both color schemes | the public-page loop |
| 05-08-04 | 05-08 Task 4 — full suites (blocking) + docs | — | `npm test` steps exit 0, `pytest`, `ruff`, `mypy`, `alembic heads` | — |

## Wave 0 Requirements

Wave 1 plans run in parallel on disjoint files and must each be green on their own: 05-01 backend shares (`pytest` + `ruff` + `mypy` + `alembic heads`), 05-02 backend `opening` (`pytest` + `ruff` + `mypy`), 05-03 frontend foundation (`npx vitest run <feature>` + `tsc` + `eslint` + `prettier --check` + `check:i18n` + `npm run build`). Wave 2 plans (05-04 public page, 05-05 privacy, 05-06 share sheet, 05-07 privacy card) run in parallel on disjoint files: `backend/app/main.py` is edited by 05-01 in wave 1 (share router + the empty privacy router scaffold + the public-router slot) and by 05-04 alone in wave 2, while 05-05 only fills the privacy scaffold's routes — no two same-wave plans share a file; 05-06 touches `frontend/src/features/share/*.tsx`, `share.css`, `features/sessions/*`; 05-07 touches `frontend/src/features/privacy/*.tsx`, `privacy.css`, `features/settings/*`. Wave 3 (05-08) requires the seven SUMMARYs.

## Manual-Only Verifications (owner gate after the deploy)

- Real link end to end on the phone: create a link in `1 leitura`, send it through WhatsApp to a second phone (the preview must show only the neutral card), open it in the in-app browser, tap `Abrir resumo`, read the resumo; open again → "Este resumo já foi aberto"; revoke from Ajustes → "Este link foi revogado".
- Real provider run of `✦ Sintetizar abertura` with the owner's `GROQ_API_KEY`: PT-BR quality of the 2–3 lines, latency, no advice / diagnosis (the adversarial suite runs against the fake).
- Exports opened on a computer (JSON valid, Markdown readable) and the owner greps the server logs after one shared link: no token, no note text (`/s/[redacted]`).
- Privacy checklist: the public page answers `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` (the owner checks with `curl -I https://<host>/s/<token>`); a search engine never indexes it.
- Record of the check goes to `05-06-SUMMARY.md` as the owner gate for this phase (informational, non-blocking for the local suites).

## Validation Sign-Off

- Every D-01…D-07 decision maps to at least one automated row above (D-08 is this document and the strict-TDD rows; D-11 the package gate; D-09 the git rules; D-10, D-12…D-15 the carried stack, hardware, privacy, AI-layer and note rules are verified by the SUMMARYs and the suites).
- TDD evidence: each plan SUMMARY quotes the first RED run (command + failing test names) and the final GREEN run counts.
