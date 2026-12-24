# Phase 4: Contained AI — Organizer & Reflective Questions - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning (the owner reviewed the decisions below personally; Sketch 008 precedes `/gsd-plan-phase 4`)

<domain>
## Phase Boundary

On demand — never unprompted — the AI organizes what the patient wrote (a cleaned version of a dictated note with the original intact), suggests tags, connections and an agenda grouping by theme, shows recurring themes in a pattern radar and offers 1–2 short reflective questions (ROADMAP.md Phase 4; requirements AIS-01, AIS-02, AIS-03, AIS-04, AGD-06, PRV-04, PRV-05).

Inside the boundary: a pluggable `LLMProvider` (Groq by default with Zero Data Retention, OpenRouter as a second external adapter, Ollama as an optional local one, `fake` for tests only) behind one backend module; a specific, highlighted LGPD consent on the first AI tap, recorded on the server and revocable in Ajustes; a provider transparency card in Ajustes; three mandatory guardrail layers (restricted system prompt, deterministic output validator, adversarial prompt suite) with a factual crisis block (CVV 188); on the note sheet the `✦ Organizar texto` preview (Aceitar / Descartar), `✦ Sugerir tags`, the hybrid pattern radar (local recurrences + `✦ Sintetizar padrão`), `✦ Sugerir conexões` in the `+ Conectar` drawer and the `✦ Pergunta IA` drawer (questions saved on the note); on the Pauta the `✦ Agrupar por tema` view.

Outside this phase: embeddings and a vector store (decided against, D-02), continuous chat or a therapist persona (AIS-04), the selective sharing summary and the full provider transparency screen (Phase 5), the therapist space (v2), any local model in the default deployment (the VPS has no GPU, carried D-14).

**Provenance:** the eight decisions below were discussed and closed personally by the owner (guilherminol) through the Secreatário on 2026-12-24, after the Phase 3 real-phone check on the Samsung (kept audio and the post-session navigation approved). No `/gsd-discuss-phase` run produced this file; the discussion happened outside GSD and is recorded here verbatim in decision form. D-02 updates the Phase 3 D-08 (which had reserved embeddings for Phase 4): the owner chose the on-demand LLM over a light local pre-filter instead.

**Base:** this phase is planned on the branch `gsd/phase-04-contained-ai`, created from `main` after the owner-authorized local fast-forward merge of `gsd/phase-03-sessions-panel` (Phase 3 complete with the two real-phone adjustments of 2026-12-24: CSP `media-src` for kept audio, post-session navigation, editorial audio player). Nothing is pushed and the VPS is only touched by the owner through the Secreatário. **No Phase 4 code runs in this planning session**: execution waits for the owner's review of Sketch 008 and of the plans.

</domain>

<decisions>
## Implementation Decisions

### Pluggable LLM provider (AIS-04, PRV-04)
- **D-01:** An **`LLMProvider` chosen by `LLM_PROVIDER`**, mirroring `STTProvider`: **`groq` is the default** (the owner already enabled Zero Data Retention in Groq's Data Controls on 2026-12-23 and validated `GROQ_API_KEY`); **`openrouter`** is the second adapter, sending the per-request ZDR routing flag (`provider.zdr`) and the attribution headers; **`ollama-local`** is optional for self-hosting offline; **`fake` exists only for automated tests and is refused in production**. The recommended models per provider, their PT-BR quality, JSON Schema support, cost, latency and ZDR status are settled in `04-RESEARCH.md` (verified on 2026-12-24).

### Semantic relation and grouping — no embeddings (AIS-02, update of Phase 3 D-08)
- **D-02:** **No separate embeddings API and no vector store.** Every semantic feature is an **on-demand LLM call over a light local pre-filter** inside SQLCipher (FTS5 + shared tags + recency): connection suggestions (with **one short sentence explaining why**), pattern synthesis and the agenda grouping by theme. Zero extra key beyond `GROQ_API_KEY` (or `OPENROUTER_API_KEY` when that adapter is chosen), zero extra storage on the VPS.

### Pattern radar (AGD-06)
- **D-03:** **Hybrid**, on the note sheet: **local deterministic recurrences** (tags in common, connections, week windows) with **direct links to the notes**, always visible and free of AI calls; next to them the on-demand button **`✦ Sintetizar padrão`** runs the short semantic analysis through the LLM when the patient taps it.

### On-demand organizer (AIS-01, AIS-02)
- **D-04:** On the **note sheet**: **`✦ Organizar texto`** opens a **comparable, editable preview** with **Aceitar / Descartar** before `body` is updated (`raw_transcript` stays 100 % immutable); **`✦ Sugerir tags`** shows suggested chips to accept or dismiss in one tap; in the **`+ Conectar` drawer** the on-demand **`✦ Sugerir conexões`** runs the LLM over the local candidates and returns suggestions with a short reason and a one-tap link. On the **Pauta (`Sessões`)** the on-demand **`✦ Agrupar por tema`** visually regroups the `Para levar` items under short themes **without changing any note**, with a toggle back to the chronological order.

### `✦ Pergunta IA` drawer (AIS-03)
- **D-05:** Activates the `✦ Pergunta IA` button of the note sheet's bottom bar (Sketch 003 A+C). It produces **1–2 short, open reflective questions on demand** (no continuous chat), using the **note + its connections and recent tags** as context, **saving the last questions on the note** (to reread later without a new call) and offering **the option to generate new ones**.

### LGPD consent and transparency up front (PRV-04, PRV-05)
- **D-06:** On the **first tap of any AI feature** the app shows a **specific, highlighted notice and consent** (LGPD Art. 11, I — "consentimento específico e destacado") saying that the text will be sent to the configured provider; the acceptance is **recorded on the server** and can be **revoked in Ajustes**. **Ajustes shows clearly which AI provider is active and whether it runs on an external API or locally.**

### Contained-AI guardrails (AIS-04) and the crisis signal
- **D-07:** Three mandatory layers: (1) a **restricted system prompt** (PT-BR; never advises, diagnoses, prescribes or acts as a therapist or coach; never speaks without a click); (2) a **deterministic output validator in the backend** that blocks and redoes answers carrying prescriptive, diagnostic or coaching language; (3) an **automated adversarial prompt suite** (diagnosis request, direct advice, "o que devo fazer?", an attempt to start a therapeutic chat, a crisis signal). On a **crisis or self-harm signal** the UI shows only a **discreet factual holding block with the CVV (188)** and a reminder to talk to the therapist or the support network — no attempt to attend or advise.

### Quality and process
- **D-08:** Complete technical research (`04-RESEARCH.md`), UI specification (`04-UI-SPEC.md`), validation strategy (`04-VALIDATION.md`), pattern map (`04-PATTERNS.md`), plans grouped in **independent parallel waves** (disjoint files per plan inside a wave), **strict TDD (`RED → GREEN → REFACTOR`) in every implementation task**, and an explicit **D-11 package gate** for any new package.
- **D-11 (carried from Phase 3):** If Phase 4 needs any new npm or PyPI package that is not installed yet, execution stops with the pinned list for the owner's approval before installing. `04-RESEARCH.md` § 3 states the list (expected: none).
- **D-12 [informational]:** Git rules: commits as `guilherminol <guilherminolucasc@gmail.com>` through the global config, never with bot co-authorship, on `gsd/phase-04-contained-ai`; **no `git push`**, no pull request, no VPS change.

### Decisions carried from PROJECT.md and Phases 1–3 (approved by the owner, valid for this phase)
- **D-13:** Stack and conventions: React + Vite PWA (TypeScript) and FastAPI (Python 3.12); PT-BR UI in the typed resource module (`check:i18n`); English code, docs and commits; AGPL-3.0; design tokens from Sketches 001 D (Claro) and 006 C (Cacau), `color-scheme` per appearance; note sheet Sketch 003 A+C, agenda Sketch 007.
- **D-14:** Hardware budget: 1 vCPU / 3.8 GiB RAM without GPU, shared with other services — **no local model in the default path**; `read_only` rootfs with `/data` writable and `/tmp` on tmpfs.
- **D-15:** Privacy: notes and transcripts are sensitive data (LGPD Art. 11); SQLCipher at rest; nothing sensitive in logs; no API caching in the service worker; the same applies to every prompt and completion in this phase (never logged, never cached).
- **D-16:** The `STTProvider` pattern from Phase 2 (lazy clients, `ProviderError` / `ProviderRejected` / `ProviderTimeout`, `map_provider_status`, `httpx2` timeouts, `fake` refused in production) is the template for `LLMProvider`.
- **D-17:** Tags keep a capital first letter with case-insensitive de-duplication (`normalized`); the note sheet's `PATCH /api/notes/{id}` refuses `raw_transcript` in the body (Phase 3); connections are bidirectional in one tap (`note_connections`, `a < b`); local candidates rank shared tags first, then FTS5 (Phase 3 D-06…D-08).

### the agent's Discretion
- Package layout of the AI module (`backend/app/ai/` for the service, guardrails and prompts; `backend/app/llm/` for the provider adapters) and the exact names of the provider methods (`complete_json(...)`, per-task helpers).
- How the three guardrail layers are wired (validator before any answer leaves the service; one stricter retry; `AIOutputRefused` → 422 `ai_output_refused`), the PT-BR lexicon of blocked phrases and the exact crisis lexicon (both are data, tested).
- Endpoint paths and payloads under `/api/ai/*` (`status`, `consent`, `organize`, `tags`, `connections`, `themes`, `patterns`, `questions`), their limits (input characters, candidate counts, token budgets) and the storage of the saved questions (`notes.ai_questions` JSON + timestamp, migration number `0005`).
- The local pre-filter sizes (≤ 8 candidates for connections, ≤ 12 notes per pattern window, ≤ 40 agenda items), `temperature`, `reasoning_effort` and timeouts.
- The fake provider's canned outputs and how the e2e provokes the crisis block (a seeded note with a crisis phrase).
- Component split of the frontend (`features/ai/` foundation: consent store, gate, API client; feature components inside `features/notes/` and `features/sessions/`), the copy of the new PT-BR strings (calm, short) and the e2e specifics.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and decisions
- `.planning/REQUIREMENTS.md` — AIS-01, AIS-02, AIS-03, AIS-04, AGD-06 (v1, this phase); PRV-04 and PRV-05 are pulled into this phase by D-06 (the Phase 5 scope keeps PRV-01/02/03 and the full transparency screen).
- `.planning/ROADMAP.md` — Phase 4 goal and the five success criteria.
- `.planning/PROJECT.md` — Key Decisions (the pending "LLM provider abstraction" row is locked by D-01/D-02 in this phase).
- `.planning/phases/02-voice-capture-transcription/02-CONTEXT.md` and `.planning/phases/03-sessions-panel/03-CONTEXT.md` — decisions still in force (STTProvider, tags tables, audio store, note sheet, connections, local candidates, CSP, both real-phone follow-ups).
- `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` — § 5 privacy posture and the LGPD Art. 11 reasoning.

### Visual and functional contract (source of truth for the UI)
- `.planning/sketches/008-ia-contida-fase-4/README.md` — this phase's surfaces in both themes: consent dialog, Ajustes › IA, note sheet with `✦ Organizar texto`, `✦ Sugerir tags`, pattern radar, `✦ Sugerir conexões`, the `✦ Pergunta IA` drawer (questions, new questions, crisis block), Pauta grouped by theme.
- `.planning/sketches/003-detalhe-nota-e-conexoes/README.md` — Síntese A+C: the note sheet with the bottom bar (`Texto bruto`, `+ Conectar`, `✦ Pergunta IA`).
- `.planning/sketches/007-painel-sessoes-fase-3/README.md` — Pauta, note sheet and drawers as shipped in Phase 3.
- `.planning/sketches/006-tema-escuro-e-ajustes/README.md` — Cacau dark theme and the Ajustes breathing (the IA card follows it); `.planning/sketches/themes/default.css` and `dark-cacau.css` — tokens.

### Technical research (validated constraints)
- `.planning/phases/04-contained-ai/04-RESEARCH.md` — models, prices, ZDR, OpenAI SDK compatibility, Ollama, guardrail design and the token/latency budget (verified on 2026-12-24).

### Existing code this phase extends
- `backend/app/stt/{base,groq_provider,openai_provider,fake_provider,router,service}.py` — the provider pattern to mirror (`LLMProvider`).
- `backend/app/config.py` — `Settings` (`stt_provider`, keys, models) and `validate_runtime` (fake refused in production).
- `backend/app/models.py`, `backend/alembic/versions/0004_sessions_panel.py` — latest revision; `Note`, `Tag`, `note_tags`, `note_connections`, `User`.
- `backend/app/notes/{router,service,repository,schemas}.py` — `PATCH /api/notes/{id}` (raw immutable), `to_read`, `resolve_tags`; `backend/app/connections/*` — `candidates()` (shared tags → FTS5); `backend/app/tags/service.py`.
- `backend/app/main.py` — routers; `backend/app/security_headers.py` — CSP (`connect-src 'self'`: the browser never calls the LLM provider, only the backend does).
- `frontend/src/features/notes/*` — `NoteSheet.tsx` (bottom bar with the disabled `✦ Pergunta IA`), `ConnectDrawer.tsx` (search + local candidates + `Conectar`), `ConnectionsBlock.tsx`, `TagEditor` reuse, `notes.css`, `api.ts`.
- `frontend/src/features/sessions/{AgendaView,SessionsPage}.tsx`, `sessions.css` — the Pauta this phase regroups.
- `frontend/src/features/settings/*` — Ajustes cards (Aparência, Privacidade) where the IA card goes.
- `frontend/src/lib/api.ts` (`apiFetch`, `ApiError`), `frontend/src/i18n/pt-BR/*.ts`, `frontend/e2e/{fixtures,local-stack}.ts` (`STT_PROVIDER=fake` → `LLM_PROVIDER=fake`).

### Project rules
- `.agents/GEMINI.md` — GSD workflow enforcement for this repository.
- `README.md`, `LICENSE` (AGPL-3.0), `.gitignore`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/app/stt/base.py`: `ProviderError`, `ProviderRejected`, `ProviderTimeout`, `map_provider_status`; `openai_provider.py` and `groq_provider.py`: lazy `_get_client()`, `httpx2.Timeout(timeout, connect=…)`, `MAX_RETRIES`, exception mapping — the LLM adapters copy this shape (the `openai` 3.58.0 SDK already installed serves Groq, OpenRouter and Ollama through `base_url`).
- `backend/app/connections/service.py`: `candidates(db, user, note_id, q)` ranks by shared tags then FTS5 `rank` — the pre-filter of D-02 for `✦ Sugerir conexões`.
- `backend/app/notes/service.py`: `resolve_tags` (capitalized, de-duplicated, ≤ 10 per note), `update_note` (refuses `raw_transcript`), `to_read`; `TagEditor` + `tagRules.ts` on the frontend — suggested tags flow through the same rules when accepted.
- `notes_fts` + triggers (migration 0001): diacritic-insensitive `MATCH` for the "week window" recurrences of the radar (local, free).
- `frontend/src/features/notes/NoteSheet.tsx`: the bottom bar already renders `✦ Pergunta IA` disabled with `title="Em breve (Fase 4)"` and `notes.ts` carries `barAskTitle` — this phase enables it.
- `frontend/src/features/notes/ConnectDrawer.tsx`: the drawer, its search and the `Conectar` one-tap button — `✦ Sugerir conexões` adds a section above the local candidates.
- `frontend/src/features/voice/ui/useFocusTrap.ts` and the `vs-*` sheet classes: every new drawer/dialog reuses them (Sketch 002 A mechanics).
- `frontend/src/features/settings/*`: card pattern of Ajustes (Aparência radiogroup, Privacidade rows) for the IA transparency card.

### Established Patterns
- Strings only from `src/i18n/pt-BR/*.ts` (`scripts/check-i18n.mjs` is a hard gate); per-feature CSS over `tokens.css`; serif for the patient's words, sans for the interface.
- API through `lib/api.ts` with `credentials: 'include'`; zod schemas per feature; `401 → auth:unauthorized`; errors classified into `network` / `generic`.
- Backend: Pydantic schemas with explicit limits, `Cache-Control: no-store` on `/api`, Origin check on mutating methods, `current_user` on every router, ruff + mypy strict, Alembic revisions `000N_name`, nothing sensitive in logs.
- Tests: backend `pytest` with the `client`/`stt_client` fixtures; frontend Vitest + Testing Library; Playwright on the local stack with the fake providers, axe in Claro and Cacau.

### Integration Points
- Config: `LLM_PROVIDER`, `LLM_MODEL` (default per provider), `OPENROUTER_API_KEY`, `OLLAMA_BASE_URL`, `LLM_TIMEOUT_SECONDS`; `GROQ_API_KEY` reused.
- Endpoints under `/api/ai/*`: `GET status` (provider, model, external/local, consent), `POST consent` / `DELETE consent`, `POST notes/{id}/organize`, `POST notes/{id}/tags`, `POST notes/{id}/connections`, `POST notes/{id}/patterns`, `POST notes/{id}/questions`, `POST agenda/themes` (paths at the agent's discretion).
- Every AI endpoint: consent check → input limits → crisis pre-check → pre-filter (local SQL) → LLM (`json_schema` strict) → output validator (one stricter retry) → response. Accepted results go through the existing Phase 3 endpoints (`PATCH /api/notes/{id}` for the organized text and tags, `POST /api/notes/{id}/connections` for links); only the reflective questions are stored by the AI module itself (`notes.ai_questions`).
- Frontend: `features/ai/` (API client, consent store, `ConsentGate`) used by `features/notes/*` (organize preview, tag suggestions, radar, connection suggestions, questions drawer) and `features/sessions/*` (themes); Ajustes gets the IA card.

</code_context>

<specifics>
## Specific Ideas

- The consent dialog reads as a calm, bordered card: title in serif ("Antes de usar a IA"), three short facts (what is sent, to whom, what never happens) and a primary `Entendi e autorizo` next to a quiet `Agora não`; nothing AI-related runs before it.
- `✦ Organizar texto` opens a comparison card under the note: the organized text in serif with `Aceitar` / `Descartar` and the hint that the raw transcript never changes; accepting shows the usual Phase 3 "saved" state.
- Suggested tags appear as ghost chips with `+` above the patient's own chips; one tap accepts (chip turns solid with ✓), `Dispensar` clears the row.
- The pattern radar sits in the note sheet as a quiet section: local lines first ("Ansiedade · 4 notas em 6 semanas", "Conectada a 2 notas") each one a link, then the `✦ Sintetizar padrão` button; the synthesis is one short paragraph in serif with the linked notes beneath it.
- `✦ Sugerir conexões` in the `+ Conectar` drawer shows 2–3 suggestions, each with the candidate title and one italic reason, and `Conectar` in one tap; the local candidates stay below.
- The `✦ Pergunta IA` drawer shows the saved questions (serif, one per line) with "Salvas em {date}", a `Gerar novas perguntas` button and a quiet footer naming the provider; the crisis state replaces all of it by the CVV block.
- On the Pauta, `✦ Agrupar por tema` turns the item list into themed groups (short serif titles, item count) with the segmented `Ordem cronológica | Por tema` to go back; the hint says no note is changed.

</specifics>

<deferred>
## Deferred Ideas

- Embeddings and a vector store (decided against in D-02; revisit only if the owner asks).
- Continuous chat or a therapist persona — out of scope by AIS-04, never.
- The selective sharing summary, delete-all, export and the full provider transparency screen — Phase 5 (PRV-04/05 land here only as the IA card and the consent).
- Local models on the default VPS (no GPU, D-14); `ollama-local` is documented for bigger self-hosted machines only.
- iPhone real-device check of Phase 2 (D-12) and the second real-phone check of Phase 3 — owner gates, outside this phase.

</deferred>

---

*Phase: 04-contained-ai*
*Context gathered: 2026-12-24*
