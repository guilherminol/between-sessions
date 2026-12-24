# Phase 4: Contained AI - Pattern Map

## File Classification

| File | Action | Plan | Notes |
|---|---|---|---|
| `backend/app/config.py` | modify | 04-01 | `llm_provider`, `llm_model`, `openrouter_api_key`, `ollama_base_url`, `llm_timeout_seconds`, `ai_provider_zdr`; `validate_runtime` lines |
| `backend/app/llm/{__init__,base}.py` | create | 04-01 | `LLMProvider` protocol, `LLMError`/`LLMRejected`/`LLMTimeout`, `get_llm_provider(settings)` |
| `backend/app/llm/{groq,openrouter,ollama,fake}_provider.py` | create | 04-01 | one `_OpenAICompat` base (base_url, headers, extra_body), the fake with canned outputs + call recording |
| `backend/app/ai/{prompts,guardrails}.py` | create | 04-01 | system rules, per-task templates, stricter retry message; `detect_crisis`, `validate_output`, lexicons, `AIOutputRefused` |
| `backend/app/ai/{schemas,service,router}.py` | create | 04-01 | request/response Pydantic models with limits; `run_task` pipeline; `/api/ai/*` routes with `require_ai_consent` |
| `backend/app/models.py` | modify | 04-01 | `User.ai_consent_at`, `Note.ai_questions`, `Note.ai_questions_at` |
| `backend/alembic/versions/0005_contained_ai.py` | create | 04-01 | chained to `0004_sessions_panel` |
| `backend/app/main.py` | modify | 04-01 | include the AI router |
| `backend/app/schemas.py` | modify | 04-01 | note read gains `ai_questions`, `ai_questions_at` |
| `backend/tests/{test_llm_providers,test_ai_consent,test_ai_guardrails,test_ai_guardrails_adversarial,test_ai_features}.py` | create | 04-01 | TDD first |
| `backend/tests/{conftest,test_production_config}.py` | modify | 04-01 | `LLM_PROVIDER=fake` in test settings; fake refused in production |
| `docker-compose.yml` | modify | 04-01 | `LLM_*` / `OPENROUTER_API_KEY` / `OLLAMA_BASE_URL` passthrough |
| `frontend/src/features/ai/{api,useAiConsent}.ts` + tests | create | 04-02 | typed client + `runAi` outcome wrapper; consent store (`useSyncExternalStore`) |
| `frontend/src/features/ai/{ConsentGate,CrisisBlock}.tsx` + tests, `ai.css` | create | 04-02 | highlighted consent dialog; factual CVV block |
| `frontend/src/i18n/pt-BR/ai.ts` | create | 04-02 | strings of `04-UI-SPEC.md` (`consent`, `status`, `crisis`, `settings`, provider names) |
| `frontend/src/i18n/pt-BR.ts` | modify | 04-02 | register `ai` (the only wave-1 plan touching it) |
| `frontend/src/features/settings/{AiCard.tsx,AiCard.test.tsx}` | create | 04-02 | transparency + revoke card |
| `frontend/src/features/settings/{SettingsPage.tsx,SettingsPage.test.tsx,settings.css}` | modify | 04-02 | mount the card after Privacidade |
| `frontend/src/features/notes/{AiActions,OrganizePreview,TagSuggestions,PatternRadar,QuestionsDrawer}.tsx` + tests | create | 04-03 | the note sheet AI surfaces |
| `frontend/src/features/notes/{NoteSheet.tsx,ConnectDrawer.tsx,useNote.ts,api.ts,notes.css,NoteSheet.test.tsx,ConnectDrawer.test.tsx}` | modify | 04-03 | wiring: action row, suggestions section, radar section, enabled bar button; `ai_questions` in the note schema |
| `frontend/src/i18n/pt-BR/notes.ts` | modify | 04-03 | `ai*`, `radar*`, `ask*` strings; `barAskTitle`/`barAskSoon` removed |
| `frontend/src/features/sessions/{ThemeGroups.tsx,ThemeGroups.test.tsx}` | create | 04-04 | themed groups + `isPartition` |
| `frontend/src/features/sessions/{AgendaView.tsx,AgendaView.test.tsx,sessions.css}` | modify | 04-04 | order segmented control + `✦ Agrupar por tema` |
| `frontend/src/i18n/pt-BR/sessions.ts` | modify | 04-04 | `order*`, `group*`, `theme*` strings |
| `frontend/e2e/{local-stack,fixtures}.ts` | modify | 04-05 | `LLM_PROVIDER=fake`, `seedNoteWithCrisis`, `aiCalls`, shared a11y helpers |
| `frontend/e2e/{ai.spec.ts,a11y-ai.spec.ts}` | create | 04-05 | e2e + axe both themes |
| `frontend/e2e/{note-sheet,a11y-sessions}.spec.ts` | modify | 04-05 | the "em breve" assertions become the enabled button |
| `README.md`, `.planning/STATE.md`, `.planning/ROADMAP.md` | modify | 04-05 | docs, env keys, privacy checklist, owner gate |

## Shared Patterns

- **Provider adapter** (`stt/base.py` → `llm/base.py`): lazy client, `httpx2.Timeout`, `MAX_RETRIES`, status → exception mapping, `fake` refused in production (`config.validate_runtime`) — the LLM adapters copy the STT shape and add `base_url`, `extra_headers`, `extra_body`, `response_format` (D-01, D-16).
- **Router + service** (`notes/router.py` → `notes/service.py`): Pydantic schemas with explicit limits, `current_user` dependency, Origin check on mutations, `Cache-Control: no-store` via the middleware, short English `detail` the UI maps to PT-BR copy — the AI router adds `require_ai_consent` in front of every AI route.
- **Local pre-filters** (`connections/service.candidates()`, FTS5 `MATCH` with the escaped tokens, `note_tags` counts): the AI service reuses them as the only source of candidate ids; the LLM selects and explains, never invents ids (schema `enum`) — D-02.
- **External store hook** (`lib/appearance.ts` → `features/ai/useAiConsent.ts`): module-level state + `useSyncExternalStore`, so the gate and the Ajustes card read the same consent.
- **Dialog mechanics** (`ConfirmBlock`, `useFocusTrap` from voice, `DrawerShell` in notes): the ConsentGate and the revoke confirm are `role="alertdialog"`; the Questions drawer is a Sketch 002 A sheet (`vs-*` classes).
- **Action + outcome** (`ApiError` classification in `lib/api.ts` → `runAi`): every feature consumes `{ok, value | reason}` and renders the same crisis/refused/error components — one hook (`useAiAction`) per feature plan.
- **Strings**: every PT-BR string in `src/i18n/pt-BR/*.ts`; `✦` inside string literals (never JSX text, `check:i18n`); plural forms with `one/other` keys (`radarTagWeeksOne/Other`, `themeCountOne/Other`).
- **Segmented control** (`SessionsPage`'s `Pauta | Linha do tempo` → `AgendaView`'s `Ordem cronológica | Por tema`): `role="radiogroup"` + `role="radio"` + `aria-checked`, roving tabindex, arrows apply (`useRadioGroupKeys`).
- **Item card as button** (`AgendaView`/`NoteList` → `ThemeGroups`): content is the accessible name, no `aria-label` (axe `label-content-name-mismatch`, Sketch 007 finding).

## No Analog Found

| Need | Why no analog | Fallback |
|---|---|---|
| Server-side consent with revocation | No user-level boolean/timestamp besides the owner account | `users.ai_consent_at` nullable + a FastAPI dependency (04-01 Task 2); the 403 detail code is the client's only trigger |
| Output validation of a model answer | Nothing in the codebase validates free text | pure functions + PT-BR lexicon regexes (normalized, word-boundary) + one stricter retry, proven by the adversarial suite (04-01 Task 3) |
| Crisis short-circuit | No mental-health text handling yet | local lexicon on input before any provider call and on every output; the CVV block component (04-02) reused by every feature |
| Call counter in e2e | Nothing exposes provider calls to the browser | development-only `calls` field on `GET /api/ai/status` from the fake provider (04-05 Task 1) |
