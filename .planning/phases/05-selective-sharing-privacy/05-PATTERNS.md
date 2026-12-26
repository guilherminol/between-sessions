# Phase 5: Selective Sharing & Privacy Controls - Pattern Map

## File Classification

| File | Action | Plan | Notes |
|---|---|---|---|
| `backend/app/config.py` | modify | 05-01 | `public_base_url: str = ""` (empty = `app_origin`), `share_rate_limit_per_minute: int = 30`, the `share_base_url` property |
| `backend/app/share/{__init__,documents}.py` | create | 05-01 | `ShareDocument`, `SharePayload`, `build_document(db, user, payload)`, `to_text(document)`, `format_short_date(iso)` |
| `backend/app/share/{service,router}.py` | create | 05-01 | token + hash, create / list / revoke / resolve / consume; `/api/shares` (`POST /preview`, `POST`, `GET`, `DELETE /{id}`) |
| `backend/app/privacy/{__init__,router}.py` | create (05-01, empty scaffold) → modify (05-05) | 05-01, 05-05 | the scaffold (`APIRouter(prefix="/api/data", dependencies=[Depends(current_user)])`, no routes) is included in `main.py` by 05-01 so that file has one owner per wave; 05-05 adds the four routes |
| `backend/app/privacy/service.py` | create | 05-05 | `summary`, `export_json`, `export_markdown`, `erase`, `export_filename`, `ERASE_WORD` |
| `backend/app/models.py` | modify | 05-01 | `Share` (`user_id`, `token_hash` unique, `mode`, `label`, `snapshot`, `note_count`, `created_at`, `expires_at`, `used_at`, `revoked_at`) |
| `backend/alembic/versions/0007_shares.py` | create | 05-01 | chained to `0006_note_original_body` |
| `backend/app/spa.py` | modify | 05-04 | no `index.html` fallback under `/s/` |
| `backend/app/main.py` | modify | 05-01 (share router + the empty privacy router scaffold) and 05-04 (public router + access-log filter) | one plan per wave touches it |
| `backend/app/share/{pages,public_router,rate_limit,logging_filter}.py` | create | 05-04 | the five HTML builders over `_layout`; `GET /s/{token}` + `POST /s/{token}/open` + the catch-all; the public limiter; the `uvicorn.access` filter |
| `docker-compose.yml` | modify | 05-04 | `PUBLIC_BASE_URL` / `SHARE_RATE_LIMIT_PER_MINUTE` passthrough |
| `backend/tests/test_shares.py` | create | 05-01 | TDD first |
| `backend/tests/{test_share_public,test_share_logging}.py` | create | 05-04 | TDD first |
| `backend/tests/{test_spa,test_security_headers}.py` | modify | 05-04 | `/s/` never the SPA; public page headers |
| `backend/tests/test_privacy.py` | create | 05-05 | TDD first |
| `backend/app/ai/{schemas,prompts,guardrails,service,router}.py` | modify | 05-02 | the `opening` task (model, instruction, validator, service function, `POST /api/ai/share/opening`) |
| `backend/app/llm/fake_provider.py` | modify | 05-02 | `canned_opening` |
| `backend/tests/test_ai_opening.py` + `test_ai_guardrails_adversarial.py` | create / modify | 05-02 | TDD first |
| `frontend/src/i18n/pt-BR/{share,privacy}.ts` | create | 05-03 | strings of `05-UI-SPEC.md` |
| `frontend/src/i18n/pt-BR/{settings}.ts` + `i18n.test.ts` | modify | 05-03 | placeholder removed; both modules registered |
| `frontend/src/i18n/pt-BR.ts` | modify | 05-03 | register `share` and `privacy` (the only wave-1 plan touching it) |
| `frontend/src/features/share/{api.ts,api.test.ts,shareText.ts,shareText.test.ts}` + `frontend/src/features/ai/api.ts` (`postFeature` export) | create / modify | 05-03 | typed client over `/api/shares` + `synthesizeOpening`; `copyToClipboard` with the `execCommand` fallback |
| `frontend/src/features/privacy/{api.ts,api.test.ts}` | create | 05-03 | summary, `downloadExport(kind)`, `eraseAll(confirm)` |
| `frontend/vite.config.ts` | modify | 05-03 | `navigateFallbackDenylist: [/^\/api\//, /^\/s\//]` |
| `frontend/src/features/share/{ShareSheet,ShareSelection,SharePreview,ShareLinkBox}.tsx` + tests, `share.css` | create | 05-06 | the two-step sheet (C2–C9) |
| `frontend/src/features/sessions/{AgendaView,SessionsPage}.tsx` + tests | modify | 05-06 | `Compartilhar seleção` (C1) and the sheet mount |
| `frontend/src/features/privacy/{PrivacyCard,TransparencyDrawer,EraseDialog}.tsx` + tests, `privacy.css` | create | 05-07 | C11–C13 |
| `frontend/src/features/settings/{SettingsPage.tsx,SettingsPage.test.tsx,settings.css}` | modify | 05-03 (placeholder heading), 05-07 (the card) | the placeholder becomes the card; the `.ai-card__*` row / badge / confirm rules are reused as they are |
| `frontend/e2e/{fixtures,local-stack}.ts` | modify | 05-08 | `openShareLink`, `publicContext`, `expectDownload`, `seedKeptAudio`, `expireShare` (test-only time travel through the stack DB) |
| `frontend/e2e/{share.spec.ts,privacy.spec.ts,a11y-share.spec.ts}`, `frontend/package.json` (`test:a11y`) | create / modify | 05-08 | e2e + axe both themes at 360 px |
| `README.md`, `.env.example`, `.planning/STATE.md`, `.planning/ROADMAP.md` | modify | 05-08 | docs, env keys, the `/s/` proxy note, the owner gate |

## Shared Patterns

- **Opaque token, hash at rest** (`auth/sessions.py: hash_token`, `Session.token_hash` → `share/service.py`): `secrets.token_urlsafe(32)`, SHA-256 hex in a unique column, lookup by hash, expiry checked on the loaded row — the share copies the session token's lifecycle shape with a shorter life and a revoke.
- **Router + service + Pydantic limits** (`notes/router.py` → `notes/service.py` → `share/router.py`, `privacy/router.py`): explicit `Field` limits, `current_user` on the private routers, the Origin check through the middleware, English `detail` codes the UI maps to PT-BR copy, foreign ids → 404.
- **Public route without a session** (`app/health.py` has no dependency → `share/public_router.py`): no `current_user`, no cookie read, own `Cache-Control: no-store` header on the answer, plus the limiter (`auth/rate_limit.RateLimiter` with its own module-level instance and the autouse fixture).
- **Reading the agenda and notes server-side** (`appointments.service.next_agenda`, `ai.service.agenda_notes`, `notes.service.list_notes` → `share/documents.build_document`): the share never trusts a body the client could have altered beyond the ids it sends.
- **State machine over timestamps** (`auth/sessions.py` `SessionService.resolve` (expiry) → `share/service.resolve`): revoked → consumed → expired → active, evaluated in Python on naive UTC datetimes.
- **The AI task registry** (`ai/{schemas,prompts,guardrails,service}.py`, `llm/fake_provider.CANNED_OUTPUTS` → `opening`): one entry in each of the five registries plus `OUTPUT_TOKENS`; `run_task` does the rest (D-14).
- **Full-screen sheet** (`notes/NoteSheet.tsx` + `voice/ui/useFocusTrap.ts` → `share/ShareSheet.tsx`): `role="dialog"`, `‹ Voltar`, focus trap, Escape, focus return; `SessionsPage` owns `shareOpen` the way it owns `openNote`.
- **Segmented radiogroup** (`sessions/useRadioGroupKeys.ts` → the mode group): `role="radiogroup"` + `role="radio"` + `aria-checked`, roving tabindex, arrows apply.
- **Action + outcome** (`notes/useAiAction.ts` + `AiActionStatus.tsx` + `ai/CrisisBlock.tsx` → `✦ Sintetizar abertura`): `run()` asks `ensure()` first, the outcome renders the same way as on the note sheet.
- **Card with rows, badges and an inline confirm** (`settings/AiCard.tsx` + `settings.css` `.ai-card__*` → `privacy/PrivacyCard.tsx`): the same row / badge markup, the same `role="alertdialog"` confirm with `Cancelar` focused first and focus returned to the action.
- **Bottom sheet** (`notes/DrawerShell.tsx` → `privacy/TransparencyDrawer.tsx`): title = accessible name, `Fechar`, Escape, focus in / back.
- **Local data clearing** (`inbox/idb.ts: clearLocalData()` → `EraseDialog` success path): one transaction over the four stores, then a full reload so every in-memory store restarts empty.
- **Strings**: every PT-BR string in `src/i18n/pt-BR/*.ts` with `one/other` plural keys; the therapist-facing copy in `backend/app/share/pages.py`; `✦`, `›`, `‹` inside string literals.

## No Analog Found

| Need | Why no analog | Fallback |
|---|---|---|
| Server-rendered HTML answer | Every route so far answers JSON or files | `Response(media_type="text/html")` from string templates with `html.escape`, both token sets under `prefers-color-scheme`, no script (05-04 Task 1) |
| A mutating public route | Every POST so far sits behind `current_user` | `POST /s/{token}/open` without the dependency, guarded by the token state machine and the limiter; the Origin check already lets the same-origin form through (05-04 Task 2) |
| File downloads from the API | Nothing streams an attachment today (kept audio is `inline`) | `Response(content, media_type=…, headers={"Content-Disposition": "attachment; filename=…"})`; the client fetches → `Blob` → `<a download>` (05-05 Tasks 1–2, 05-03 Task 2) |
| Whole-table deletion | Only per-note cascades exist | `privacy/service.erase()` over an explicit table list in one transaction, audio files first through `AudioStore.delete` (05-05 Task 3) |
| Access-log redaction | No route carried a secret in its path before | a `logging.Filter` on `uvicorn.access` rewriting `/s/<token>` (05-04 Task 3) |
| A time-travelled expiry in e2e | No spec needed to age a row | the spec updates `expires_at` in the stack's SQLCipher file through the backend venv before opening the link (05-08 Task 1) |
