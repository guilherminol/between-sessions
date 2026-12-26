# Phase 5: Selective Sharing & Privacy Controls - Context

**Gathered:** 2026-12-26
**Status:** Ready for Sketch 009 and `/gsd-plan-phase 5` (the owner closed the seven decisions below through the Secreatário; no Phase 5 code runs until the owner reviews Sketch 009 and the plans)

<domain>
## Phase Boundary

The patient shares only the notes they choose through a temporary, revocable, read-only link the therapist opens without an account, and exports or deletes everything in one click with clear provider transparency (ROADMAP.md Phase 5; requirements SHR-01, SHR-02, SHR-03, SHR-04, ACC-02, PRV-01, PRV-02 and the full transparency panel of PRV-04).

Inside the boundary: the two-step share flow entered from **Sessões › Pauta** (`Compartilhar seleção`) — step 1 selection (the current agenda on top, nothing pre-checked, a search to include any other Caderno note, an optional unchecked block with the commitments of the last session), step 2 the exact ~1-minute preview (100 % deterministic: the selected notes and commitments plus an optional editable opening note, with the on-demand `✦ Sintetizar abertura` behind the Phase 4 consent door) and the three modes of Sketch 005 (`Expira 24h`, `1 leitura`, `Só texto`), one-tap copy (`✓ Link copiado!`) and a visually separate revoke; the **public therapist page** without login, anonymous by default, served with `noindex, nofollow`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, whose `GET` answers neutral metadata and whose `POST` (the human `Abrir resumo` click) reveals the frozen snapshot and consumes a single-use link; **Ajustes › Privacidade e dados** (active links with revoke, `Exportar JSON` and `Exportar Markdown`, the transparency drawer of the three real processors of the instance, and `Apagar tudo` behind a dialog that requires typing `APAGAR`), with the **IA** card kept separate right below it.

Outside this phase: therapist accounts, per-note visibility and two-way features (v2, CFP review), audio files inside the exports (D-05: text only), any AI summary of the shared notes by default (D-02: the AI only writes the optional 2–3-line opening, on demand), a continuous chat, and any change to the Phase 4 consent mechanics (reused as they are).

**Provenance:** the seven decisions below were discussed and closed by the owner (guilherminol) through the Secreatário on 2026-12-26, after validating Phase 4 (with the `✦ Reescrever` polish) on the phone. No `/gsd-discuss-phase` run produced this file; the discussion happened outside GSD and is recorded here verbatim in decision form. D-02 closes the PROJECT.md pending row "Whether the ~1-minute share summary is assembled from cleaned notes only or with AI assistance".

**Base:** this phase is planned on the branch `gsd/phase-05-selective-sharing-privacy`, created from `main` after the owner-authorized local fast-forward of `gsd/phase-04-contained-ai` (HEAD `215eb1e`: Phase 4 complete with the `✦ Reescrever` polish, migration `0006_note_original_body`). Nothing is pushed and the VPS is only touched by the owner through the Secreatário. **No Phase 5 code runs in this planning session**: execution waits for the owner's review of Sketch 009 and of the plans.

</domain>

<decisions>
## Implementation Decisions

### Entry point and selection (SHR-01)
- **D-01:** The entry point is **Sessões › Pauta** (`Compartilhar seleção`), and the management and revocation of active links live in **Ajustes › Privacidade e dados**. **Step 1** shows the notes of the **current agenda on top** (**nothing pre-checked**), a **search / button to include any other note of the Caderno**, and an **optional block, unchecked by default, to include the commitments of the last session**. **Never enter a share:** `Texto bruto`, `Texto original`, audio files, offline drafts, or the AI's reflective questions.

### Assembling the ~1-minute preview (SHR-02)
- **D-02:** The preview is **100 % deterministic by default** — the selected notes and commitments exactly as they are on the server at creation time, plus an **optional opening note edited by the user** — and the button **`✦ Sintetizar abertura`** is optional and on demand. `✦ Sintetizar abertura` goes through the same AI layers as Phase 4 (mandatory LGPD consent, local crisis pre-check → the CVV 188 block without calling the provider, behavioural guardrails without advice / diagnosis / coaching, no chat) and returns **2–3 editable opening lines** in the preview; the notes stay intact.

### Temporary link and modes (SHR-03, SHR-04)
- **D-03:** Exactly the **three modes of Sketch 005**: **`Expira 24h`**, **`1 leitura`** and **`Só texto`** (copies the formatted text locally **without creating a link on the server**). Copy in one tap with **`✓ Link copiado!`** and **revocation in a visually separated control** (a confirm step, never next to the copy button).

### Frozen snapshot and the public therapist page (SHR-03, ACC-02)
- **D-04:** A share is a **frozen snapshot taken at creation** (isolated from the `notes` table, **high-entropy token**, **no internal ids exposed**): editing or deleting a note afterwards does not change a link already generated; revoking or expiring invalidates it immediately. **Real protection in `1 leitura` mode against link previews (WhatsApp / Telegram / bots):** the initial `GET` of the public page answers **neutral metadata without consuming the read** and requires an **explicit human click** (`Abrir resumo` through a mutable request / POST) to reveal the snapshot and consume the single use. The page is **anonymous by default** ("Resumo para a sessão · data", no e-mail / login, with an **optional alias / title field** when the user wants to sign it), without login, served with **`noindex, nofollow`**, **`Referrer-Policy: no-referrer`** and **`Cache-Control: no-store`**.

### Complete export (PRV-01, LGPD Art. 18)
- **D-05:** **Two separate buttons (`Exportar JSON` and `Exportar Markdown`) in Ajustes › Privacidade e dados, without audio files in the package.** The export includes all notes (`body`, `raw_transcript`, `original_body`), tags, connections, sessions, commitments and the consent metadata (**no password hashes, no secrets**). A discreet notice appears when audio files exist, saying that audio files do not enter the text package.

### Permanent deletion (PRV-02, LGPD Art. 18)
- **D-06:** **`Apagar todos os meus dados` keeps the account / login:** it removes notes, raw / original texts, tags, connections, sessions, commitments, shared links / snapshots, the encrypted audio files under `/data/audio/`, the AI consent and the local cache / drafts (`IndexedDB`), **keeping the user and their passkeys** so no new initial setup with `SETUP_SECRET` is needed. Protected by a **separate dialog requiring typing `APAGAR`** to enable the destructive button.

### Transparency and the Ajustes organization (PRV-04)
- **D-07:** One **Privacidade e dados** card gathering the active shared links (with revocation), the data export (`JSON` / `Markdown`), a **transparency drawer of the three real processors of the instance** (VPS / SQLCipher storage, active transcription, active AI — saying what stays local vs. what leaves, the configured retention / ZDR, and the official terms / privacy links) and `Apagar tudo` — keeping the **IA** card (consent / revocation) **separate, right below it**.

### Quality and process
- **D-08:** Complete technical research (`05-RESEARCH.md`), UI specification (`05-UI-SPEC.md`), validation strategy (`05-VALIDATION.md`), pattern map (`05-PATTERNS.md`), plans grouped in **independent parallel waves** (disjoint files per plan inside a wave), **strict TDD (`RED → GREEN → REFACTOR`) in every implementation task**, and an explicit **D-11 package gate** for any new package.
- **D-11 (carried from Phase 1):** If Phase 5 needs any new npm or PyPI package that is not installed yet, execution stops with the pinned list for the owner's approval before installing; nothing is installed during planning. `05-RESEARCH.md` § 3 states the list (expected: none).
- **D-09 [informational]:** Git rules: commits as `guilherminol <guilherminolucasc@gmail.com>` through the global config, never with bot co-authorship, on `gsd/phase-05-selective-sharing-privacy`; **no `git push`**, no pull request, no VPS change.

### Decisions carried from PROJECT.md and Phases 1–4 (approved by the owner, valid for this phase)
- **D-10:** Stack and conventions: React + Vite PWA (TypeScript) and FastAPI (Python 3.12); PT-BR UI in the typed resource module (`check:i18n`); English code, docs and commits; AGPL-3.0; design tokens from Sketches 001 D (Claro) and 006 C (Cacau), `color-scheme` per appearance; note sheet Sketch 003 A+C, agenda Sketch 007, AI surfaces Sketch 008.
- **D-12:** Hardware budget: 1 vCPU / 3.8 GiB RAM without GPU, shared with other services; `read_only` rootfs with `/data` writable and `/tmp` on tmpfs — every Phase 5 feature is pure Python / SQLite work with no extra service.
- **D-13:** Privacy: notes, transcripts and share snapshots are sensitive data (LGPD Art. 11); SQLCipher at rest; nothing sensitive in logs; no API caching in the service worker; security headers and the Origin check stay exactly as shipped (`CSP` unchanged, `Cache-Control: no-store` on `/api`).
- **D-14:** The Phase 4 AI layers are reused **as they are** for `✦ Sintetizar abertura`: `require_ai_consent` (403 `ai_consent_required`), `run_task` (crisis pre-check before any provider call, strict `json_schema`, `validate_output` with one stricter retry → 422 `ai_output_refused`), the `ConsentGate` / `CrisisBlock` / `useAiAction` / `AiActionStatus` components and the fake provider (refused in production).
- **D-15:** Note statuses (`para_levar`, `rola`, `citado`, `nao_rolar`), the agenda composition of `appointments.service.next_agenda` (pending first, newest first, last commitments), tags with a capital first letter (`display_tag_name`), connections bidirectional (`note_connections`, `a < b`), `raw_transcript` and `original_body` immutable originals — the share reads them, never writes.

### the agent's Discretion
- Package layout of the backend module (`backend/app/shares/` for the share flow and the public page; `backend/app/privacy/` for export, deletion and the data summary; the `opening` task inside `app/ai/`) and the exact names of the service functions.
- Table and column names of migration `0007` (`shares`: token hash, mode, snapshot JSON, expiry, consumed / revoked timestamps, label), the token format (`secrets.token_urlsafe(32)` → 256 bits, only its SHA-256 stored like `sessions.token_hash`), the exact expiry arithmetic (`expires_at = created_at + 24 h`, `julianday` comparisons like the rest of the code), and whether expired / revoked rows are pruned (recommended: pruned on each list / create call).
- Endpoint paths and payloads: `/api/shares` (`POST /preview`, `POST`, `GET`, `DELETE /{id}`), `/api/ai/share/opening`, `/api/data` (`GET` summary, `DELETE` with `{confirm: "APAGAR"}`), `/api/data/export.json`, `/api/data/export.md`, and the public `/s/{token}` (`GET` + `POST /open`); the public page being **server-rendered HTML with a real `<form method="post">` and no JavaScript** (works in every in-app browser, nothing to cache), following the system appearance through `prefers-color-scheme`.
- Whether the human-click gate applies to `Expira 24h` as well as `1 leitura` (recommended and sketched: **both**, so a link preview never scrapes the content; the single-use link is the only one consumed).
- The exact document shape of the snapshot (`title`, `subtitle`, `label`, `intro`, `notes[]` with title / body / date / tags, `commitments[]`, `text` — one plain-text rendering used by `Só texto`), the caps (≤ 40 notes per share, label ≤ 40 chars, intro ≤ 600 chars, opening ≤ 400 chars) and the PT-BR copy of every string.
- The rate limit of the public routes (reuse of `RateLimiter` per IP, recommended 30 requests / minute) and the log line (`share_opened`, `share_refused` with the reason code, never the token nor the content).
- Component split of the frontend (`features/share/` for the two-step sheet, its API client and `share.css`; `features/privacy/` for the Privacidade e dados card, the transparency drawer, the erase dialog and `privacy.css`; a `privacy.ts` / `share.ts` string module), the e2e specifics and the fake provider's canned opening.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and decisions
- `.planning/REQUIREMENTS.md` — SHR-01…SHR-04, ACC-02, PRV-01, PRV-02 (v1, this phase); PRV-04 (the card landed in Phase 4, the full transparency panel is this phase).
- `.planning/ROADMAP.md` — Phase 5 goal and the five success criteria.
- `.planning/PROJECT.md` — Key Decisions (the pending "Whether the ~1-minute share summary…" row is locked by D-02 in this phase).
- `.planning/phases/04-contained-ai/04-CONTEXT.md` — the AI layers this phase reuses unchanged (D-01, D-06, D-07) and the Ajustes › IA card.
- `.planning/phases/03-sessions-panel/03-CONTEXT.md` — the Pauta, statuses, commitments and connections the share reads.
- `.planning/phases/02-voice-capture-transcription/02-CONTEXT.md` — audio store (D-02) and STT providers (transparency drawer).
- `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` — § 5 privacy posture (share tokens with high entropy, short expiry and manual revocation; LGPD Art. 18 rights).

### Visual and functional contract (source of truth for the UI)
- `.planning/sketches/009-compartilhamento-seletivo-fase-5/README.md` — this phase's surfaces in both themes: Pauta with `Compartilhar seleção`, step 1 (selection), step 2 (preview, `✦ Sintetizar abertura`, modes, link + copy + revoke), the public therapist page (gate, opened, expired, consumed, revoked), Ajustes › Privacidade e dados (links, export, transparency drawer, `Apagar tudo`).
- `.planning/sketches/005-envio-seletivo-terapeuta/README.md` — Variante A: the 2 steps, the exact preview, the validity selector (`Expira 24h`, `1 leitura`, `Só texto`), one-tap copy and the separated revoke.
- `.planning/sketches/006-tema-escuro-e-ajustes/README.md` — Cacau dark theme and the Ajustes breathing (the new card follows it); `.planning/sketches/themes/default.css` and `dark-cacau.css` — tokens.
- `.planning/sketches/007-painel-sessoes-fase-3/README.md` and `.planning/sketches/008-ia-contida-fase-4/README.md` — the Pauta and the Ajustes › IA card as shipped.

### Technical research (validated constraints)
- `.planning/phases/05-selective-sharing-privacy/05-RESEARCH.md` — tokens, link-preview behaviour, headers, LGPD Art. 18, export formats, the public page approach and the D-11 audit (verified on 2026-12-26).

### Existing code this phase extends
- `backend/app/models.py`, `backend/alembic/versions/0006_note_original_body.py` — latest revision; `Note`, `Tag`, `note_tags`, `note_connections`, `AudioFile`, `Appointment`, `Commitment`, `User`.
- `backend/app/appointments/service.py` — `next_agenda` (agenda composition), `_latest`, `to_appointment_read`; `backend/app/notes/service.py` — `to_read`, `delete_note`, `as_utc`; `backend/app/notes/repository.py` — `list_for_user` (FTS5 search), `newest_first`.
- `backend/app/audio/store.py` — `AudioStore.delete` (file first, then the row), `directory`.
- `backend/app/ai/{service,router,prompts,guardrails,schemas}.py`, `backend/app/llm/fake_provider.py` — `run_task`, `require_ai_consent`, `crisis_answer`, `OUTPUT_TOKENS`, `OUTPUT_MODELS`, `TASK_INSTRUCTIONS`, `CANNED_OUTPUTS`.
- `backend/app/auth/sessions.py` — `hash_token` (SHA-256 of an opaque token); `backend/app/auth/rate_limit.py` — `RateLimiter`; `backend/app/auth/origin.py` — Origin check on POST / DELETE.
- `backend/app/security_headers.py` (CSP, `Referrer-Policy`, `no-store` on `/api`), `backend/app/spa.py` (SPA fallback; `/s/*` must answer the public page, never the SPA), `backend/app/main.py` (router order before `mount_spa`).
- `frontend/src/features/sessions/{AgendaView,SessionsPage}.tsx`, `sessions.css` — the Pauta where `Compartilhar seleção` enters and the full-screen sheet pattern.
- `frontend/src/features/notes/{NoteSheet.tsx,DrawerShell.tsx}` + `frontend/src/features/voice/ui/useFocusTrap.ts` — full-screen sheet and bottom-sheet mechanics.
- `frontend/src/features/ai/{api.ts,useAiConsent.ts,ConsentGate.tsx,CrisisBlock.tsx}` and `frontend/src/features/notes/{useAiAction.ts,AiActionStatus.tsx}` — the AI door and outcome rendering reused by `✦ Sintetizar abertura`.
- `frontend/src/features/settings/{SettingsPage,AiCard}.tsx`, `settings.css`, `frontend/src/i18n/pt-BR/{settings,ai}.ts` — the Ajustes page and card pattern (the Privacidade placeholder becomes the real card).
- `frontend/src/features/inbox/idb.ts` — `clearLocalData()` (every device-local store); `frontend/src/lib/api.ts` (`apiFetch`, `ApiError`); `frontend/e2e/{fixtures,local-stack}.ts`.

### Project rules
- `.agents/GEMINI.md` — GSD workflow enforcement for this repository.
- `README.md`, `LICENSE` (AGPL-3.0), `.gitignore`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/app/ai/service.py`: `run_task(settings, task=…, input_text=…, data=…, context=…)` is the whole pipeline (crisis pre-check on everything the provider would read → strict schema → validate → one retry); `crisis_answer`, `only_calm`, `_note_ref`, `tag_names`, `note_text` — the `opening` task is one more entry in `OUTPUT_TOKENS`, `OUTPUT_MODELS`, `TASK_INSTRUCTIONS`, `_VALIDATORS` and `CANNED_OUTPUTS`.
- `backend/app/appointments/service.py`: `next_agenda` returns `AgendaRead` with `items` (pending first, newest first) and the last `commitments` — step 1's "Pauta atual" and "Combinados da última sessão" blocks read it; `backend/app/notes/service.list_notes(q=…)` is the Caderno search.
- `backend/app/notes/service.to_read(note)` serializes a note with `raw_transcript`, `original_body`, `ai_questions`, `tags`, `has_audio` — the export walks the same fields; `delete_note` shows the audio-first deletion order.
- `backend/app/auth/sessions.hash_token(token)` (SHA-256 hex) is the template for `shares.token_hash`; `secrets.token_urlsafe(32)` is the token generator (256 bits).
- `backend/app/security_headers.py`: every response already carries `Referrer-Policy: no-referrer` and the strict CSP (`form-action 'self'` lets the public page's `<form method="post">` work); `Cache-Control: no-store` is set on `/api` only — the public page sets it on its own responses.
- `frontend/src/features/notes/NoteSheet.tsx` + `useFocusTrap`: the full-screen `role="dialog"` with `‹ Voltar` — the share sheet copies this shell for its two steps.
- `frontend/src/features/ai/*`: `runAi`, `useAiConsent().ensure()`, `ConsentGate`, `CrisisBlock`, `useAiAction`, `AiActionStatus` — `✦ Sintetizar abertura` is wired like `✦ Agrupar por tema` on the Pauta.
- `frontend/src/features/settings/AiCard.tsx`: the `.panel` card with transparency rows + badges and the inline `role="alertdialog"` confirm — the Privacidade e dados card reuses the row, badge and confirm styles (`ai-card__*` → shared `panel__*`).
- `frontend/src/features/inbox/idb.ts`: `clearLocalData()` empties draft, outbox, recordings and chunks in one transaction (the `Apagar tudo` local half).
- `frontend/e2e/fixtures.ts`: `loggedInPage`, `seedNotes`, `noViolations`, `tapTargetsOfAtLeast44`, `insideViewportWidth`, `aiCalls`, `seedNoteWithCrisis`.

### Established Patterns
- Strings only from `src/i18n/pt-BR/*.ts` (`scripts/check-i18n.mjs` is a hard gate); per-feature CSS over `tokens.css`; serif for the patient's words, sans for the interface.
- API through `lib/api.ts` with `credentials: 'include'`; zod schemas per feature; `401 → auth:unauthorized`; errors classified into `network` / `generic`.
- Backend: Pydantic schemas with explicit limits, `Cache-Control: no-store` on `/api`, Origin check on mutating methods, `current_user` on every private router, ruff + mypy strict, Alembic revisions `000N_name`, nothing sensitive in logs, foreign ids answered with 404.
- Tests: backend `pytest` with the `client` / `ai_client` fixtures; frontend Vitest + Testing Library; Playwright on the local stack with the fake providers, axe in Claro and Cacau, 44 px targets asserted at 360 px.

### Integration Points
- Config: no new mandatory key; optional `SHARE_RATE_LIMIT_PER_MINUTE` (default 30) and `PUBLIC_BASE_URL` (default: `APP_ORIGIN`) for building the link the patient copies.
- Endpoints: `/api/shares` (`POST /preview`, `POST`, `GET`, `DELETE /{id}`), `POST /api/ai/share/opening`, `/api/data` (`GET`, `DELETE`), `/api/data/export.json`, `/api/data/export.md`; public `/s/{token}` (`GET`, `POST /open`) registered before the SPA mount and excluded from the SPA fallback.
- Frontend: `features/share/` mounted from `AgendaView` (the sheet) and `features/privacy/` mounted in `SettingsPage` in place of the Privacidade placeholder; the `Apagar tudo` success path clears IndexedDB and navigates to `/`.
- Deploy: migration `0007_shares` runs at startup (additive); the reverse proxy already forwards every path to the same process, so `/s/*` needs no new proxy rule.

</code_context>

<specifics>
## Specific Ideas

- The Pauta gains a quiet `Compartilhar seleção` button under the session header with the hint "Só o que você escolher, por um link temporário."; the sheet opens full-screen like the note sheet with `‹ Voltar` and a two-dot stepper (`1 Selecionar · 2 Prévia e link`).
- Step 1 reads as a calm checklist: the counter "N selecionadas · o restante fica só com você" on top, the agenda notes as full-row checkboxes (nothing checked), then `Outras notas do caderno` with a search field whose results appear as checkboxes with the date, then the unchecked block `Incluir os combinados da última sessão (3)`; the footer names what never enters and the primary `Ver prévia` stays disabled until one item is chosen.
- Step 2 is the therapist's card itself: the eyebrow "Resumo pré-sessão · 26 de dez.", the byline "De Anônimo" (or the typed alias), an empty opening note in serif with the quiet `✦ Sintetizar abertura` beside it (busy: `Sintetizando…`; declined consent: disabled with the Ajustes hint), then each selected note as a serif block with its date, then the commitments; under the card the segmented `Expira 24h | 1 leitura | Só texto`, the optional `Apelido ou título` field ("Fica anônimo se deixar vazio.") and the thumb-zone primary: `Gerar link` → a soft link box with the URL in monospace, `Copiar` turning into `✓ Link copiado!` (role="status"), the expiry line, and `Revogar link` as a danger-soft text action on its own row with an inline confirm; `Só texto` turns the primary into `Copiar texto do resumo` and never shows a link box.
- The public page is a standalone document: "Resumo para a sessão" in serif over "De Anônimo", the opening note, the notes, the commitments, and a footer with the expiry; before that, the gate explains in one sentence that the link opens once and asks for `Abrir resumo`; expired, consumed and revoked are three calm one-line states that never show a note.
- Ajustes › Privacidade e dados is one card with four labelled blocks: the active links as rows (`Pauta de 26 de dez. · expira 25 dez. 22:41` / `1 leitura · ainda não aberto`) each with a separated `Revogar`; `Exportar dados` with the two buttons and the audio notice; `Transparência` with the row-button `Quem processa seus dados` opening the drawer (Armazenamento · Transcrição de voz · Inteligência artificial, each with name, badge, one sentence of what stays / leaves, and a terms link); `Apagar tudo` with the danger text button, the dialog listing what goes and what stays, the `APAGAR` input and the disabled-until-typed confirm; the IA card follows unchanged.

</specifics>

<deferred>
## Deferred Ideas

- Therapist accounts, per-note visibility and two-way features (v2, pending the CFP review).
- Audio inside the exports (D-05: text only; a separate audio export could come if the owner asks).
- An AI-written summary of the shared notes by default, or a longer AI opening than 2–3 lines (D-02).
- Password / account deletion (D-06 keeps the login; deleting the whole account is a v2 or owner-request item).
- Link statistics beyond "opened / not opened" (reads count for `Expira 24h` is not stored).
- iPhone real-device check of Phase 2 (D-12 of Phase 2) and the second real-phone check of Phase 3 — owner gates, outside this phase.

</deferred>

---

*Phase: 05-selective-sharing-privacy*
*Context gathered: 2026-12-26*
