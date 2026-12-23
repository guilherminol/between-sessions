# Phase 1: Foundation & Text Capture - Context

**Gathered:** 2026-12-23
**Status:** Ready for planning

<domain>
## Phase Boundary

The patient can install the PWA on their phone, open it through a private access gate, type a thought and find it saved as a dated note — with the whole stack self-hosted via Docker Compose on the 1 vCPU VPS and note bodies encrypted at rest (ROADMAP.md Phase 1; requirements CAP-02, PLT-01, PLT-02, PLT-03, PLT-04, ACC-01, PRV-03).

Inside the boundary: project scaffold (React + Vite PWA, FastAPI), encrypted storage, single-user access (passkey + backup password), text capture with offline draft and sync queue, the full app shell of Sketch 001 Variant D (Inbox, Sessões in a clean initial state, Ajustes with passkey/password/session management), PT-BR strings in one resource module, installable PWA, and a self-contained Docker Compose behind the existing HTTPS reverse proxy.

Outside this phase: voice recording and transcription (the voice button is only positioned and disabled — Phase 2); agenda, timeline, connections, post-session (Phase 3); organizer AI (Phase 4); export, deletion, provider transparency and consent (Phase 5); the `local-privacy` Compose profile (v2).

**Provenance:** the six topics below were discussed and approved by the owner through the Secreatário on 2026-12-23 before this file was written. No `/gsd-discuss-phase` run produced this file; the discussion happened outside GSD and is recorded here verbatim in decision form.

</domain>

<decisions>
## Implementation Decisions

### Database (PRV-03, Phase 1 storage)
- **D-01:** The database is a single SQLite file encrypted as a whole by **SQLCipher**, with **FTS5 available inside the encrypted file** (the FTS table is created in this phase so Phase 3 can search without a migration). The file lives on the Docker volume; no extra service consumes RAM on the 1 vCPU VPS. The binding, the SQLAlchemy/Alembic compatibility and the Docker build route are verified in `01-RESEARCH.md` and applied by the plans.

### Private single-user access (ACC-01)
- **D-02:** Access uses **Passkey (WebAuthn with the phone biometric) plus a backup password**. The session is a secure cookie (`HttpOnly`, `Secure`, `SameSite`). The login screen follows the calm aesthetic of the app (Sketch 001 Variant D), never the browser's Basic Auth dialog.
- **D-03:** The first access follows an owner **bootstrap flow**: on an empty database the app offers "create access" (set the password, then optionally register a passkey). The bootstrap is protected by a one-time setup secret from the server environment and is disabled as soon as the owner account exists. Passkey and password management (add/remove passkey, change password, end session) lives in **Ajustes** in this phase.

### Encryption key management at rest (PRV-03)
- **D-04:** The master key that opens the SQLCipher file is managed **only through an environment variable in the Docker Compose `.env`** (outside Git, documented in `.env.example` for self-hosters). Changing the access password never changes the key, so the data survives a password change. The key never appears in code, logs or committed files.

### Text capture and offline behavior (CAP-02)
- **D-05:** Text capture is instant, with **no form**: type, save with an automatic date/time, and the note enters the agenda as `para levar` (agenda behavior itself arrives in Phase 3; this phase stores the status field). While typing, an **auto-draft** is preserved in `IndexedDB`; offline, the note is saved locally in an **offline queue** and syncs automatically when the connection returns, with a **discreet status indicator** (local / syncing / synced). The note's date is the client's date/time at capture, kept after sync.

### Visual scope and navigation (PLT-01..03)
- **D-06:** This phase delivers the **complete shell of Sketch 001 — Variant D (Editorial + Clean Agenda) with Castanho `#8E5238`**, using the tokens of `.planning/sketches/themes/default.css`: hybrid navigation with **Inbox** (text capture working + dated list of notes), the **Sessões** tab in a clean initial/preview state (ready for Phase 3) and **Ajustes** (passkey, password and session management; privacy/export controls arrive in Phase 5). The **voice button is already positioned in the Inbox**, discreetly signalling that recording arrives in Phase 2, without breaking the Sketch 001 layout.
- **D-07:** All interface strings are in **PT-BR ("Entre Sessões") centralized in a single resource module**, typed, so another language can be added without touching components. Components carry no hard-coded user-facing text.
- **D-08:** The app is an **installable PWA** (manifest, icons, service worker) opening **full-screen** on iOS and Android. The service worker never caches API responses (notes are private and always fetched from the server when online).

### Deploy on the VPS and self-hosting (PLT-04)
- **D-09:** Deploy is a **self-contained Docker Compose exposing only a local port (`127.0.0.1`)**, plugged behind the existing HTTPS reverse proxy on the owner's VPS, accompanied by a documented `Caddyfile.example` (and an Nginx example) in the repository for self-hosters. The `local-privacy` profile (faster-whisper + Ollama) stays deferred to v2; no skeleton of it is created now.
- **D-10:** Any change on the VPS (copying files, editing the reverse proxy, restarting services) happens only with the owner's explicit approval during execution; the plans must stop at a blocking checkpoint before touching the VPS.

### Process steps and mandatory gates
- **D-11:** Before any `npm install` or `uv sync`, execution stops at a **blocking human checkpoint** showing the full pinned list of npm and PyPI packages (name, exact version, purpose) for the owner's approval — the same package-legitimacy gate used in the portfolio project.
- **D-12 [informational]:** Human verification at the end of the phase (`human_verify_mode: end-of-phase`) on a real phone: install the PWA on iOS and Android, register a passkey, type a note offline and watch it sync.
- **D-13 [informational]:** Git rules: commits as `guilherminol <guilherminolucasc@gmail.com>` through the global config, never with bot co-authorship, on the phase branch `gsd/phase-01-foundation-text-capture`; no `git push`, pull request or merge without the owner's approval.

### Decisions carried from PROJECT.md (approved by the owner, valid for this phase)
- **D-14:** Stack: React + Vite PWA (TypeScript) frontend and FastAPI (Python) backend; UI in PT-BR; code, docs and commits in English; license AGPL-3.0.
- **D-15:** Hardware budget: must run by default on 1 vCPU / 3.8 GiB RAM without GPU, shared with other services — no local models, no extra database service.

### the agent's Discretion
- Repository layout (monorepo with `backend/` and `frontend/` directories) and whether one container serves both the API and the built SPA.
- Python version (3.12 vs 3.13), Node version (24), package manager for Python (`uv`) and lockfile strategy.
- SQLCipher binding and ORM/migration tooling, following the research recommendation (SQLAlchemy dialect, Alembic, raw SQL layer).
- Session storage (server-side sessions in the encrypted database vs signed cookie) and the password hashing parameters.
- Bootstrap-secret format and the login rate-limit mechanism.
- CSS approach (plain CSS with the design tokens as custom properties, as in the sketches; CSS Modules vs a global stylesheet) — no utility framework unless research justifies it.
- Service-worker caching strategy for static assets; icon generation.
- Exact file names, test files and the ESLint/Prettier/ruff/mypy configuration.
- Whether the FTS5 table is populated with triggers now or only created.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and decisions
- `.planning/PROJECT.md` — project context, constraints (hardware, LGPD, language policy) and key decisions.
- `.planning/REQUIREMENTS.md` — CAP-02, PLT-01, PLT-02, PLT-03, PLT-04, ACC-01, PRV-03 (v1) and the v2 items.
- `.planning/ROADMAP.md` — Phase 1 goal and the five success criteria.
- `.planning/RESEARCH/SUMMARY.md` — project-level research synthesis (stack, pitfalls, roadmap implications).

### Technical spike (validated constraints)
- `.planning/spikes/001-vps-stt-audio-pwa-lgpd/README.md` § 1 — VPS hardware (1 vCPU, 3.8 GiB, no GPU); § 3 — privacy/LGPD patterns (TLS, encryption at rest, export/deletion, temporary links).
- `.planning/spikes/MANIFEST.md` — the non-negotiable requirements list (runtime MIME detection, IndexedDB chunks, `STTProvider`, TLS, encryption at rest, raw-audio discard, one-click export/deletion, share tokens, provider transparency).

### Visual and functional contract (source of truth for the UI)
- `.planning/sketches/MANIFEST.md` — design direction (Calm Warm Paper + Castanho `#8E5238`, Editorial + Clean Agenda) and per-sketch winners.
- `.planning/sketches/001-direcao-visual-e-layout/index.html` — Variant D (`#d-inbox`, `#d-session`): capture block ("O que passou pela cabeça agora?" with the voice button and "Escrever"), dated note cards (`.ed-note` with date + `Para levar`, serif title, text, tags/links), sessions panel (`.sess-header`, `.sess-check`, `.post-box`), bottom tabs.
- `.planning/sketches/002-gravacao-e-transcricao/README.md` — review bottom sheet (Phase 2); the voice button position in the Inbox comes from 001/002.
- `.planning/sketches/themes/default.css` — design tokens: palette (warm paper `#F7F4EE`, surface `#FFFDF9`, primary `#8E5238`), serif/sans/mono font stacks, spacing scale (4/8/12/16/24 px), radii.
- `.planning/exploration-note.md` (`.planning/research/exploration-note.md`) § 2 — hybrid interface: ultra-fast Inbox + Sessions panel.

### Project rules
- `.agents/GEMINI.md` — GSD workflow enforcement for this repository.
- `README.md`, `LICENSE` (AGPL-3.0), `.gitignore`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `.planning/sketches/001-direcao-visual-e-layout/index.html`: plain CSS with custom properties from `themes/default.css` (no utility framework) — component classes (`.ed-capture`, `.ed-note`, `.ed-date`, `.ed-title`, `.ed-text`, `.ed-footer`, `.tag-warm`, `.link-sage`, `.subtle-btn`, `.sess-check`, `.d-circle`, `.bottom-tabs`, `.btab`) can be ported to production CSS almost literally.
- `.planning/sketches/themes/default.css`: the token contract; copy as the base of the production stylesheet.
- Sketch copy (PT-BR) is a starting point for the string resource: "O que passou pela cabeça agora?", "Falar nota", "Escrever", "Para levar", "Rolou da #14", "Refletir ✦", "Bruto", "Enviar 1 min".

### Established Patterns
- No production code exists yet: Phase 1 births `backend/` and `frontend/` at the repository root, next to `.planning/`, `README.md`, `LICENSE` and `.gitignore` (which already ignores Node, Python, `.env*` and `/data/`).
- GSD planning artifacts are tracked in git; `.planning/config.json` has `branching_strategy: phase` and `parallelization: true`.

### Integration Points
- Reverse proxy on the VPS (existing Caddy) → the Compose service on `127.0.0.1:<port>`; TLS terminates at the proxy.
- Docker volume → the SQLCipher file (path and key from `.env`).
- Phone browser → PWA (manifest + service worker) → `/api/*` (FastAPI) → encrypted SQLite.

</code_context>

<specifics>
## Specific Ideas

- The Inbox must feel like the sketch: a calm serif prompt, a clean text field without a form, and dated cards with warm paper tones. Nothing should flash, bounce or demand attention.
- "Escrever" opens the text field in place; saving needs a single tap and the note date is automatic — no date pickers, no required fields.
- The voice button sits next to "Escrever" with a discreet "em breve" hint; it is disabled and must not break the Sketch 001 layout when Phase 2 enables it.
- Offline must be invisible until it matters: the patient writes, the note appears in the list immediately with a small "no celular" mark, and the mark changes to "sincronizado" on its own.
- Login and setup screens reuse the app palette and serif headings; errors are calm and specific ("Senha incorreta", "Acesso ainda não configurado").
- The owner's VPS already runs other services; the Compose stack must stay small (one service, one volume) and only bind to `127.0.0.1`.

</specifics>

<deferred>
## Deferred Ideas

- Voice recording, transcription, review bottom sheet, audio discard — Phase 2.
- Agenda states (`Citado`/`Rola`/`Não rolar`), timeline, connections, tags, post-session flow — Phase 3 (this phase only stores the `status` field with the default `para levar` and shows the Sessões tab as a clean initial state).
- Organizer AI and reflective questions — Phase 4.
- Export, deletion, provider transparency, consent, share links — Phase 5 (Ajustes reserves the space).
- `local-privacy` Compose profile (faster-whisper + Ollama) — v2.
- Additional UI languages — v2 (the resource module makes it possible).

</deferred>

---

*Phase: 01-foundation-text-capture*
*Context gathered: 2026-12-23*
