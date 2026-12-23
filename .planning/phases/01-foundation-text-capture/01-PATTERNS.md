# Phase 1: Foundation & Text Capture - Pattern Map

**Mapped:** 2026-12-23
**Codebase type:** greenfield for production code (no `backend/`, no `frontend/`). The analogs are the approved sketches in `.planning/sketches/` (plain HTML + CSS over `themes/default.css`), the design tokens, and the technical spike. Production structure follows `01-RESEARCH.md` (Recommended Project Structure).

## File Classification

| Planned production file | Role | Data flow | Closest analog (verified this session) |
|---|---|---|---|
| `frontend/src/styles/tokens.css` | Design tokens (palette, fonts, spacing, radii) | consumed by every stylesheet | `.planning/sketches/themes/default.css:1-34` (copy literally, names unchanged) |
| `frontend/src/styles/base.css` | Reset, body font/background, focus ring, reduced motion | tokens → global rules | `001-…/index.html:8-17` (`* { box-sizing… }`, body font) and `themes/default.css` fonts |
| `frontend/src/features/inbox/NoteComposer.tsx` + `inbox.css` | Capture block: prompt, textarea, action row | draft (IDB) → outbox → `POST /api/notes` | `001-…/index.html:1035-1045` (`.ed-capture`, `.ed-prompt`, `.ed-bar`, `.ed-mic`, `.ed-type`, `.voice-dot`) and their CSS rules in `:36-120` |
| `frontend/src/features/inbox/VoiceButton.tsx` | Disabled voice button with hint | none (Phase 2) | `001-…/index.html:1038-1041` (`.ed-mic`, `Falar nota (Whisper)` label → `(em breve)`) |
| `frontend/src/features/inbox/NoteCard.tsx` | Dated note card | note → card | `001-…/index.html:1049-1073` (`.ed-note`, `.ed-date`, `.ed-title`, `.ed-text`, `.ed-footer`, `.tag-warm`, `.link-sage`, `.subtle-btn`) |
| `frontend/src/features/inbox/NoteList.tsx` | Date-ordered list + empty/loading/error | `GET /api/notes` → cards | `001-…/index.html:1047-1073` (stack of `.ed-note`); empty state — **No Analog Found** (Copywriting Contract) |
| `frontend/src/features/inbox/SyncIndicator.tsx` | Per-card sync chip | outbox state → chip | `001-…/index.html:1050` (`.ed-date` right slot `Para levar` / `Rolou da #14`) — chip styling reused for `no celular` |
| `frontend/src/features/inbox/{idb,draft,queue}.ts` | IndexedDB schema, draft autosave, FIFO flush with idempotency | IDB ↔ API | spike § 2 item 3 (chunks persisted to IndexedDB — same resilience principle) — **No Analog Found** for code |
| `frontend/src/features/shell/AppShell.tsx`, `AppHeader.tsx`, `TabBar.tsx` | Shell, header, bottom tabs | routes | `001-…/index.html:264-290` (`.bottom-tabs`, `.btab`, `.btab.active`), `:856-860` (tabs `Caderno` / `Sessões`) |
| `frontend/src/features/sessions/SessionsPage.tsx` | Sessões initial/preview state | `GET /api/notes?status=para_levar` count | `001-…/index.html:1076-1083` (`.sess-header`), `:1110-1114` (`.post-box`) — content is an empty state, **No Analog Found** |
| `frontend/src/features/settings/SettingsPage.tsx` | Ajustes layout | static + panel | `001-…/index.html:1076-1083` (`.sess-header` structure reused) — **No Analog Found** for the page |
| `frontend/src/features/auth/LoginPage.tsx`, `RequireAuth.tsx`, `SettingsAuthPanel.tsx` + `auth.css` | Login, setup, route guard, passkey/password management | `/api/auth/*` ↔ passkey ceremonies | **No Analog Found** (new surface; inherits tokens: serif heading, `.ed-type` buttons, `#F7F4EE` background) |
| `frontend/src/features/shell/ErrorBanner.tsx` | Calm alert with retry | error state → banner | `001-…/index.html:1044` (muted hint line style) — **No Analog Found** for the component |
| `frontend/src/components/ui/{Button,TextField}.tsx` | Primitives | — | `.ed-type` / `.subtle-btn` / `.d-circle` button styles (`001-…/index.html:36-130`) |
| `frontend/src/i18n/pt-BR/{common,shell,inbox,auth,sessions,settings}.ts` + `i18n/index.ts` | Typed PT-BR strings | read by every component | Sketch copy: `O que passou pela cabeça agora?`, `Falar nota`, `Escrever`, `Para levar`, `Refletir ✦`, `Bruto`, `Enviar 1 min` (`001-…/index.html:1036-1082`) |
| `frontend/src/lib/api.ts` | `fetch` wrapper (`credentials: 'include'`, typed errors, 401 event) | components → `/api` | **No Analog Found** (RESEARCH Code Example) |
| `frontend/src/lib/datetime.ts` | ISO timestamps + pt-BR formatting | note dates | `001-…/index.html:1050` (`Hoje · 22 dez`, `16 dez` date labels) |
| `frontend/vite.config.ts` | React + VitePWA + `/api` proxy | build/dev | **No Analog Found** (RESEARCH Pattern 7) |
| `frontend/index.html` | `lang="pt-BR"`, theme-color, apple meta, serif/sans stacks | — | `001-…/index.html:1-7` (`<html lang="pt-BR">`, viewport) + PWA requirements (RESEARCH Pitfall 6) |
| `frontend/public/*.png|svg` | PWA icons | — | **No Analog Found** (generate from a simple serif "ES" monogram on `#F7F4EE` with the Castanho accent) |
| `frontend/scripts/check-i18n.mjs` | Guard: no user-facing string literal in components | — | **No Analog Found** |
| `backend/app/config.py` | Validated settings (`.env`) | env → app | **No Analog Found** (RESEARCH Code Example) |
| `backend/app/db.py` | Engine factory (`sqlite+pysqlcipher` + `module=sqlcipher3`), pragmas, session dependency | — | **No Analog Found** (RESEARCH Pattern 1) |
| `backend/app/models.py` + `alembic/versions/0001_initial.py` | Users, credentials, sessions, notes, `notes_fts` | — | **No Analog Found** (RESEARCH Pattern 2) |
| `backend/app/auth/{passwords,webauthn,sessions,dependencies,router}.py` | Argon2id, py_webauthn ceremonies, opaque sessions, guard, endpoints | — | **No Analog Found** (RESEARCH Patterns 3 and 5) |
| `backend/app/notes/{repository,service,router}.py` | CRUD + idempotent create + FTS | — | **No Analog Found** |
| `backend/app/spa.py` + `app/main.py` | SPA serving with `/api` exclusion, security headers, routers | — | **No Analog Found** (RESEARCH Pattern 9) |
| `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore`, `deploy/Caddyfile.example`, `deploy/nginx.conf.example` | Self-hosting packaging | — | Spike § 1 (VPS facts) and § 3 (TLS via reverse proxy) — **No Analog Found** for files |
| `backend/tests/*`, `frontend/src/**/*.test.*`, `frontend/e2e/*.spec.ts` | Tests | — | **No Analog Found** (RESEARCH Validation Architecture) |

## Shared Patterns

- **Tokens only:** every color, font, radius and spacing comes from `tokens.css` custom properties; no literal hex in component CSS except through `var(--…)`. (Sketch rule: all values from `themes/default.css`.)
- **Serif for the patient's words, sans for the interface:** prompts, note titles and headings use `--font-serif`; buttons, tabs, chips and inputs use `--font-sans` (Variant D: "Editorial nas notas + Limpo na pauta").
- **Strings from i18n only:** components never carry user-facing literals; `scripts/check-i18n.mjs` fails the build otherwise (D-07).
- **Per-feature CSS files** imported by their components (`inbox.css`, `auth.css`, `shell.css`); `base.css` holds only global rules. Keeps parallel plans on disjoint files.
- **API access through `lib/api.ts`:** `credentials: 'include'`, JSON headers, typed `ApiError`, 401 → `auth:unauthorized` event → `RequireAuth` redirects to `/login`.
- **Secure by default on the backend:** every notes endpoint depends on `current_user`; cookies `HttpOnly`/`SameSite=Lax`/`Secure` in production; `Cache-Control: no-store` on `/api`; CSP without `unsafe-inline` for scripts.
- **One engine factory:** app, Alembic and tests open the encrypted file through `app/db.py` with the key from settings — never the stdlib `sqlite3` (Pitfall 13).
- **Commits:** `guilherminol <guilherminolucasc@gmail.com>` via the global git config, no co-authorship, on `gsd/phase-01-foundation-text-capture` (D-13).

## No Analog Found

New files with no analog in the repository (they follow `01-RESEARCH.md`): `NoteList` empty state, `SyncIndicator`, `idb.ts`/`draft.ts`/`queue.ts`, `SessionsPage` content, `SettingsPage`, all `features/auth/*`, `ErrorBanner`, `i18n/*`, `lib/api.ts`, `lib/datetime.ts`, `vite.config.ts`, `index.html`, PWA icons, `scripts/check-i18n.mjs`, everything under `backend/`, the Docker/Compose/proxy files and all tests.
