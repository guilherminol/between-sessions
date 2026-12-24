# Phase 04 — Validation Strategy

**Nyquist sampling (config `nyquist_validation: true`):** every behaviour in `04-CONTEXT.md` is sampled by at least one automated test at the layer where it lives, and every implementation task follows **strict TDD**: the failing test is written and run first (`RED`), the minimum code makes it pass (`GREEN`), then the code is cleaned with the tests green (`REFACTOR`). The SUMMARY of each plan records the RED output (the failing run) as proof.

## Test Infrastructure

| Layer | Tool | Where | Notes |
|---|---|---|---|
| Backend units (providers, guardrails, service, SQL pre-filters) | `pytest` on the temp SQLCipher DB (`client`, `stt_client`, `db_session` fixtures) with `LLM_PROVIDER=fake` | `backend/tests/test_llm_providers.py`, `test_ai_guardrails.py`, `test_ai_guardrails_adversarial.py`, `test_ai_consent.py`, `test_ai_features.py` | the `openai.OpenAI` client is replaced by a recording fake (base_url, extra_body, kwargs); the fake provider scripts valid and misbehaving outputs |
| API contracts | `TestClient` | same files | status codes (204 / 403 `ai_consent_required` / 422 / 422 `ai_output_refused` / 503 `ai_unavailable`), shapes, isolation between users, migration round trip |
| Frontend units | Vitest + Testing Library (jsdom) | `features/ai/*.test.ts(x)`, `features/settings/AiCard.test.tsx`, `features/notes/{AiActions,OrganizePreview,TagSuggestions,PatternRadar,QuestionsDrawer,ConnectDrawer,NoteSheet}.test.tsx`, `features/sessions/{AgendaView,ThemeGroups}.test.tsx` | `fetch` mocked per feature; the consent store mocked through its module |
| Build guards | `npm run build`, `check:i18n`, `eslint`, `prettier --check`, `tsc --noEmit` | `frontend/` | zero hardcoded PT-BR strings, tokens only (CSS literal grep) |
| End-to-end | Playwright on the local stack (`STT_PROVIDER=fake`, `LLM_PROVIDER=fake`, fake microphone, virtual authenticator) | `e2e/ai.spec.ts`, updated `note-sheet.spec.ts` / `a11y-sessions.spec.ts` | 390×844 phone viewport; the fake provider's call counter proves "no AI without a tap" |
| Accessibility | `@axe-core/playwright` tags `wcag2a/aa`, `wcag21a/aa` in **Claro and Cacau** (`page.emulateMedia({ colorScheme })`) | `e2e/a11y-ai.spec.ts` | 0 violations on every AI surface and state; 44 × 44 targets; clean console |

## Sampling Rate

- **Per function** (backend): every adapter method (happy path, 4xx → `LLMRejected`, 5xx → `LLMError`, timeout → `LLMTimeout`, bad JSON → `LLMError`); every guardrail function (hit and miss per lexicon family, accent variants, length caps, the organize content-word ratio); every endpoint (200, 403 without consent, 404 other user, 422 over the caps, 503 provider down, crisis short-circuit with zero provider calls).
- **Per component** (frontend): every component renders its strings from `strings.*`, exposes the ARIA contract of `04-UI-SPEC.md`, and has one interaction test per user action plus the four outcome states (`ok`, `consent`, `crisis`, `refused`, `error`).
- **Per flow** (e2e): consent (decline → authorize → revoke → authorize again); organize (preview → edit → accept → reload; discard); tags; connections on both sheets; radar local + synthesized; questions (generate → saved on reload → regenerate); crisis note → CVV block; Pauta themes → back; Ajustes transparency; axe both themes.

## Per-Task Verification Map (TDD rows)

| Row | Plan / task | RED test(s) written first | GREEN proof | REFACTOR proof |
|---|---|---|---|---|
| 04-01-01 | 04-01 Task 1 — config + LLMProvider adapters | `test_llm_providers.py` (no `app/llm` yet), `test_production_config.py` (fake refused in production) | pytest green; base URLs, ZDR body/headers, strict json_schema, error mapping | one `_OpenAICompat` base class |
| 04-01-02 | 04-01 Task 2 — migration 0005 + consent + status + 403 gate | `test_ai_consent.py` (relation does not exist; 403 before consent; 0 provider calls) | `alembic heads` → `0005_contained_ai`; 204 / status shapes | the dependency returns the user row |
| 04-01-03 | 04-01 Task 3 — guardrails + adversarial suite | `test_ai_guardrails.py`, `test_ai_guardrails_adversarial.py` (crisis → zero calls; one retry then `AIOutputRefused`; log lines without note text) | pytest green | lexicons in one data module |
| 04-01-04 | 04-01 Task 4 — six AI endpoints | `test_ai_features.py` (shapes, caps, enum-refused ids, partition of themes, questions stored) | full `pytest` green | pre-filters as pure functions + one limits block |
| 04-01-05 | 04-01 Task 5 — contracts + D-11 record | — (docs) | SUMMARY with contracts and the "no new package" line | — |
| 04-02-01 | 04-02 Task 1 — API client + `runAi` + `ai.ts` | `api.test.ts`, `i18n.test.ts` | vitest green; outcome mapping | `parseWith(schema)` |
| 04-02-02 | 04-02 Task 2 — consent store + ConsentGate + CrisisBlock | `useAiConsent.test.ts`, `ConsentGate.test.tsx`, `CrisisBlock.test.tsx` | gate open/close/accept/decline/failure; focus and Escape; `tel:188` | trap wiring shared with `ConfirmBlock` |
| 04-02-03 | 04-02 Task 3 — Ajustes › IA card | `AiCard.test.tsx`, `SettingsPage.test.tsx` | rows, badges, revoke confirm, authorize again | `Row` helper |
| 04-03-01 | 04-03 Task 1 — AiActions + OrganizePreview | `AiActions.test.tsx`, `OrganizePreview.test.tsx`, `NoteSheet.test.tsx` (bar copy) | consent/busy/crisis/refused/error; accept → `updateNote({body})` only | `useAiAction()` hook |
| 04-03-02 | 04-03 Task 2 — TagSuggestions + connection suggestions | `TagSuggestions.test.tsx`, `ConnectDrawer.test.tsx` | one-tap accept through the Phase 3 paths; reasons; no duplicates | suggestion item shared |
| 04-03-03 | 04-03 Task 3 — QuestionsDrawer + enabled bar button | `QuestionsDrawer.test.tsx`, `NoteSheet.test.tsx` | no "em breve"; saved questions on open; no chat input; crisis replaces | `DrawerShell` busy slot |
| 04-03-04 | 04-03 Task 4 — PatternRadar | `PatternRadar.test.tsx` | local on open without the LLM; synthesis on tap; empty copy | related-notes links reused |
| 04-04-01 | 04-04 Task 1 — ThemeGroups + order control | `ThemeGroups.test.tsx`, `AgendaView.test.tsx` | partition check; back to chronological with no request; states | `isPartition` pure helper |
| 04-05-01 | 04-05 Task 1 — e2e on the fake provider | `ai.spec.ts` written first (fails: no consent gate, no ✦ actions) | `ai.spec.ts` green (a)…(i) | helpers in `fixtures.ts` |
| 04-05-02 | 04-05 Task 2 — axe both themes + targets | `a11y-ai.spec.ts` written first | 2/2 twice in a row, 0 violations | `tapTargetsOfAtLeast44` in `fixtures.ts` |
| 04-05-03 | 04-05 Task 3 — full suites + docs | — | `npm test` exit 0, `pytest`, `ruff`, `mypy`, `alembic heads` | — |

## Wave 0 Requirements

Wave 1 plans (04-01 backend, 04-02 frontend foundation) run in parallel on disjoint files and must each be green on their own: `pytest` + `ruff` + `mypy` + `alembic heads` for 04-01; `npx vitest run <feature>` + `tsc` + `eslint` + `prettier --check` + `check:i18n` for 04-02. Wave 2 plans (04-03 note sheet, 04-04 Pauta) require both wave-1 SUMMARYs and touch disjoint files. Wave 3 (04-05) requires all four SUMMARYs.

## Manual-Only Verifications (owner gate after the deploy)

- Real provider run with the owner's own `GROQ_API_KEY` (ZDR enabled globally in Groq's Data Controls): organize a real dictated note, suggest tags/connections, synthesize a pattern, generate questions — quality in PT-BR, latency on the phone, no advice/diagnosis in the outputs (the adversarial suite runs against the fake; the real model is judged by the owner).
- Real phone (Android/Samsung, later iPhone): the consent dialog under TalkBack/VoiceOver, the CVV block, both themes, the busy states.
- Privacy checklist: Groq Data Controls show global ZDR (chat included); if OpenRouter is chosen, the workspace privacy setting is "ZDR only"; no prompt/completion text in the server logs (the owner greps the logs after one session).
- Record of the check goes to `04-05-SUMMARY.md` as the owner gate for this phase (informational, non-blocking for the local suites).

## Validation Sign-Off

- Every D-01…D-08 decision maps to at least one automated row above (D-08 is this document and the strict-TDD rows; D-11 the package gate, D-12 the git rules, D-13…D-17 the carried stack, hardware, privacy, STTProvider and tag/connection rules are verified by the SUMMARYs).
- TDD evidence: each plan SUMMARY quotes the first RED run (command + failing test names) and the final GREEN run counts.
