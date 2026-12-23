# Phase 1: Foundation & Text Capture - Research

**Researched:** 2026-12-23
**Domain:** React + Vite PWA frontend, FastAPI backend, encrypted SQLite (SQLCipher) with FTS5, WebAuthn passkeys with password fallback, offline-first capture with IndexedDB, self-hosted Docker Compose behind a TLS reverse proxy
**Confidence:** HIGH on the stack (versions verified against the npm and PyPI registries on 2026-12-23; APIs verified through Context7 against official docs) · MEDIUM on the WebAuthn end-to-end test in Chromium (CDP virtual authenticator) and on the passkey UX on a real iPhone (needs the human check)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Single SQLite file encrypted as a whole by SQLCipher, FTS5 available inside the encrypted file, on the Docker volume, no extra service.
- **D-02:** Passkey (WebAuthn, phone biometric) + backup password; secure cookie session (`HttpOnly`, `Secure`, `SameSite`); calm in-app login screen, never Basic Auth.
- **D-03:** Owner bootstrap flow on an empty database (password, then optional passkey), protected by a one-time setup secret and disabled once the owner exists; passkey/password/session management in Ajustes.
- **D-04:** Master key only via environment variable in the Compose `.env` (documented in `.env.example`); never in code, logs or committed files; password change never changes the key.
- **D-05:** Text capture with no form, automatic date/time, status `para levar`; auto-draft in IndexedDB; offline queue syncing automatically on reconnect; discreet status indicator; client date preserved after sync.
- **D-06:** Full shell of Sketch 001 Variant D (Inbox with text capture + dated list, Sessões in a clean initial state, Ajustes with passkey/password/session), tokens from `themes/default.css`, voice button positioned and disabled.
- **D-07:** All strings in PT-BR in a single typed resource module; no hard-coded user-facing text in components.
- **D-08:** Installable PWA (manifest, icons, service worker), full-screen on iOS and Android; the service worker never caches API responses.
- **D-09:** Self-contained Docker Compose exposing only `127.0.0.1`, behind the existing HTTPS reverse proxy; `Caddyfile.example` and an Nginx example in the repository; no `local-privacy` profile now.
- **D-10:** No change on the VPS without the owner's explicit approval during execution (blocking checkpoint).
- **D-11:** Blocking human checkpoint with the full pinned package list before any `npm install` or `uv sync`.
- **D-12 [informational]:** Human verification at the end of the phase on a real phone.
- **D-13 [informational]:** Commits as `guilherminol <guilherminolucasc@gmail.com>` (global config), no bot co-authorship, on the phase branch; no push without approval.
- **D-14:** React + Vite PWA (TypeScript) + FastAPI (Python); PT-BR UI; English code/docs/commits; AGPL-3.0.
- **D-15:** Hardware budget: 1 vCPU / 3.8 GiB RAM, no GPU, shared with other services.

### the agent's Discretion
- Monorepo layout; one container serving API + built SPA; Python/Node versions; `uv`; SQLAlchemy/Alembic vs raw SQL; server-side vs signed-cookie sessions; Argon2 parameters; setup-secret format; rate limiting; CSS approach (tokens as custom properties, as in the sketches); service-worker caching for static assets; icon generation; lint/format/type-check configuration; FTS5 population strategy.

### Deferred Ideas (OUT OF SCOPE)
- Voice recording/transcription (Phase 2); agenda, timeline, connections, post-session (Phase 3); organizer AI (Phase 4); export, deletion, provider transparency, consent, share links (Phase 5); `local-privacy` Compose profile (v2); extra UI languages (v2).

## Phase Requirements

| ID | Requirement (REQUIREMENTS.md) | Phase 1 scope |
|---|---|---|
| CAP-02 | Patient can write a text note directly from the inbox with no form friction and have it saved as a dated note | Composer, auto-draft, offline queue + sync, dated list, `status = para levar` stored |
| PLT-01 | Installable PWA on iOS and Android (manifest, icons, service worker), full-screen from the home screen | VitePWA plugin, manifest, icons, SW registration, iOS meta tags |
| PLT-02 | All interface strings in a single PT-BR resource file so another language can be added without touching components | Typed resource module + i18n guard script |
| PLT-03 | UI follows the approved design direction (Variant D, warm paper, Castanho `#8E5238`) with the tokens from `themes/default.css` | Tokens stylesheet, shell, Inbox, Sessões (initial state), Ajustes |
| PLT-04 | Whole stack self-hosted through Docker Compose behind HTTPS on a 1 vCPU / 4 GB VPS without GPU | Multi-stage image, Compose bound to `127.0.0.1`, `.env.example`, proxy examples |
| ACC-01 | Only the owner can read or write notes — single-user, protected from public access | Bootstrap, password (Argon2id), passkey (py_webauthn + @simplewebauthn/browser), server-side session cookie, route guard |
| PRV-03 | Note bodies and transcripts encrypted at rest; all traffic uses TLS | SQLCipher file, key from env, TLS at the proxy, `--proxy-headers`, secure cookies in production |

## Project Constraints (from PROJECT.md and AGENTS rules)

- Every runtime choice must fit 1 vCPU / 3.8 GiB shared with other services: one process, one volume, no Redis, no Postgres, no local models.
- Mental-health notes are sensitive data (LGPD Art. 11): encryption at rest, TLS, least exposure (no API caching in the service worker, no bodies in logs).
- Commits in English as `guilherminol` with the global git config; planning docs tracked in git; `.planning/config.json` has `branching_strategy: phase`, `parallelization: true`.
- Node 24 portable runtime at `$GSD_ROOT/tools/node24/bin` (source `/data/OpenBot/Shared/dev-gsd/env.sh` before `node`/`npm`/`npx`).

<architectural_responsibility_map>
## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Text capture (composer, auto-draft, offline queue, sync indicator) | Browser/Client | API/Backend | Typing and draft persistence must work with zero latency and offline; the API only receives the final note |
| Note storage, dating, ordering, FTS5 | Database/Storage | API/Backend | The encrypted SQLCipher file is the single source of truth once synced |
| Authentication (password, passkey ceremonies, session) | API/Backend | Browser/Client | Secrets and verification stay server-side; the browser only runs the WebAuthn ceremonies |
| Authorization (single owner; 401 elsewhere) | API/Backend | — | Every `/api/notes*` request is gated server-side; the client guard is UX only |
| Encryption at rest and key handling | Database/Storage | API/Backend | SQLCipher opens the file with the env key; the backend never persists the key |
| PWA shell, navigation, i18n strings, design tokens | Browser/Client | CDN/Static (built SPA served by the backend) | Pure client concern; static assets precached by the service worker |
| TLS, public exposure | CDN/Static (reverse proxy on the VPS) | API/Backend | TLS terminates at the existing proxy; the app trusts forwarded headers only from `127.0.0.1` |
| Self-hosting packaging | API/Backend (Docker Compose) | CDN/Static | One image, one volume, one local port |

Security-sensitive capabilities (authentication, authorization, key handling) are assigned to the backend tier; the client never decides access.

</architectural_responsibility_map>

<research_summary>
## Summary

Phase 1 births the whole stack, so the research covered six areas: (1) how to run SQLCipher from Python inside Docker with FTS5, (2) how to implement passkeys with a password fallback on FastAPI, (3) how to build an installable PWA with Vite that stays correct offline without caching private API responses, (4) how to keep an offline-first draft and queue in IndexedDB, (5) the test tooling for both sides, and (6) how to package everything as one small Compose service behind an existing TLS proxy.

The standard approach is: SQLAlchemy 2.1 over the `sqlite+pysqlcipher` dialect with the self-contained `sqlcipher3` wheel (SQLCipher statically linked, FTS5 compiled in, manylinux_2_28 wheels for CPython 3.10–3.14, so no `libsqlcipher-dev` build step); Alembic for migrations; `py_webauthn` 3 for the server-side WebAuthn ceremonies with `@simplewebauthn/browser` 14 on the client; Argon2id via `argon2-cffi` for the backup password; an opaque server-side session token in an `HttpOnly`/`Secure`/`SameSite=Lax` cookie; `vite-plugin-pwa` 2 with Workbox (`autoUpdate`, SPA navigation fallback, `/api/` excluded, no runtime caching for API calls); `idb` 8 for the draft and the outbox; Vite 8 + React 19 + React Router 7 for the shell; Vitest 5 + Testing Library + `fake-indexeddb` for unit tests, Playwright 1.66 (with the Chromium CDP virtual authenticator for passkeys) + axe for end-to-end and accessibility; pytest 9 + httpx `TestClient` for the backend; ruff + mypy for the backend, ESLint 10 + typescript-eslint 8 + Prettier 3 for the frontend; `uv` 0.14 for Python dependency locking; a multi-stage Dockerfile (`node:24` build → `python:3.12-slim-bookworm` runtime) serving both the API and the built SPA from one uvicorn process.

**Primary recommendation:** Build one uvicorn process that serves `/api/*` and the built SPA, backed by a single SQLCipher file on a volume, with passkey-first authentication designed in from the start (even though the password path is the test-friendly one), and treat the service worker as a static-asset cache only.

Key risks and mitigations: SQLCipher build complexity (solved by the self-contained wheel — verified wheels exist for `cp312-manylinux_2_28_x86_64`); passkey `rp_id` must equal the public hostname (configured by env, asserted at startup); TypeScript must stay on 6.0.x because `typescript-eslint` 8.77 peers `>=4.8.4 <6.1.0` (TypeScript 7.1 is the current `latest`); iOS PWAs need explicit apple meta tags and a real-device check.
</research_summary>

<standard_stack>
## Standard Stack

All versions below were read from the npm registry (`dist-tags.latest`) and PyPI (`info.version`) on 2026-12-23, and the peer-dependency ranges were checked against each other.

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fastapi | 0.168.4 | HTTP API, dependency injection, cookies, static files | Owner-approved backend framework; async-ready, typed with Pydantic |
| uvicorn | 0.58.0 | ASGI server with `--proxy-headers` | Standard FastAPI server; honors `X-Forwarded-Proto` from the proxy |
| sqlcipher3 | 0.7.0 | DBAPI 2.0 module with statically linked SQLCipher 4.x + FTS5 (`SQLITE_ENABLE_FTS5`, `SQLITE_HAS_CODEC` in its `setup.py`) | Self-contained manylinux_2_28 wheels for cp310–cp314 (x86_64) — no `libsqlcipher-dev`, no build step; SQLCipher ≥ 4.7 no longer ships a system `libsqlcipher` |
| sqlalchemy | 2.1.10 | ORM/Core over the `sqlite+pysqlcipher` dialect | Docs: the dialect uses `sqlcipher3` by default in Python 3, and accepts a custom `module=` |
| alembic | 1.20.1 | Migrations (notes, FTS5 virtual table, users, credentials, sessions) | Pairs with SQLAlchemy; `env.py` reuses the app's engine factory |
| pydantic / pydantic-settings | 2.14.4 / 2.16.4 | Schemas and `.env`-driven settings with validation | FastAPI-native; validated settings fail fast at startup |
| webauthn (py_webauthn) | 3.1.0 | Server-side registration/authentication ceremonies | High-level WebAuthn library with passkey helpers (platform authenticator, resident key, user verification) |
| argon2-cffi | 25.1.0 | Argon2id password hashing for the backup password | OWASP-recommended KDF; pure wheel |
| react / react-dom | 19.3.1 | UI | Owner-approved |
| react-router-dom | 7.18.8 | Routes `/login`, `/` (Inbox), `/sessions`, `/settings` | De-facto React router; peers `react >=18` |
| vite | 8.4.5 | Build tool and dev server (proxy `/api`) | Required by `@vitejs/plugin-react` 6.4 (`vite ^8`) and `vitest` 5.1 (`vite ^8`) |
| @vitejs/plugin-react | 6.4.0 | React Fast Refresh / JSX in Vite 8 | Official Vite React plugin |
| vite-plugin-pwa | 2.0.0 | Manifest + Workbox service worker | Peers `vite ^3–^8`, `workbox-build`/`workbox-window` ^7.4.1 |
| idb | 8.0.4 | Promise wrapper over IndexedDB (draft, outbox) | Tiny, typed, 41M weekly downloads |
| @simplewebauthn/browser | 14.2.0 | `startRegistration` / `startAuthentication` in the browser | Pairs with any WebAuthn backend; 13.8M weekly downloads |
| typescript | 6.0.3 | Type checking | `typescript-eslint` 8.77 peers `>=4.8.4 <6.1.0`; 7.1.2 is `latest` but out of the lint peer range |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| zod | 4.6.7 | Runtime validation of API payloads on the client | Validate `/api` responses and env-shaped data in the SPA |
| vitest | 5.1.2 | Unit tests (jsdom) | Components, queue, draft, i18n guard |
| jsdom | 31.3.0 | DOM environment for Vitest | Unit tests |
| @testing-library/react 16.3.3, @testing-library/dom 10.4.2, @testing-library/jest-dom 8.0.0, @testing-library/user-event 14.6.15 | — | Component testing | Unit tests |
| fake-indexeddb | 6.2.9 | IndexedDB in jsdom | Unit tests of draft/outbox |
| @playwright/test | 1.66.1 | End-to-end tests incl. the Chromium CDP virtual authenticator | e2e: setup, login, passkey, offline sync, manifest/SW |
| @axe-core/playwright | 4.14.1 | Accessibility scans (WCAG 2.1 AA) | e2e a11y on every page |
| eslint 10.17.0, typescript-eslint 8.77.0, eslint-plugin-react-hooks 7.1.1, eslint-plugin-react-refresh 0.5.8, eslint-config-prettier 10.2.0, globals 17.15.1 | — | Lint | Frontend |
| prettier | 3.10.3 | Formatting | Frontend |
| @types/react 19.3.4, @types/react-dom 19.3.0, @types/node 24.19.5 | — | Types | Node 24 runtime → `@types/node` on the 24 line |
| pytest 9.2.0, httpx 0.29.0 | — | Backend tests and `TestClient` | `pytest` |
| ruff 0.17.8, mypy 2.5.0 | — | Backend lint and types | `ruff check`, `mypy app` |
| uv | 0.14.0 | Python package manager and lockfile (`uv.lock`) | `uv sync --frozen` in the image build |
| Docker images: `node:24-alpine` (build), `python:3.12-slim-bookworm` (runtime) | — | Multi-stage image | glibc 2.36 satisfies manylinux_2_28 wheels |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `sqlcipher3` 0.7.0 wheel | `sqlcipher3-binary` 0.6.0 | Same author; the self-contained binary was merged into `sqlcipher3` ≥ 0.6.2 — use `sqlcipher3` |
| `sqlcipher3` wheel | build against `libsqlcipher-dev` | Not viable: SQLCipher ≥ 4.7 no longer provides a system `libsqlcipher`; the wheel is statically linked and needs no build step |
| SQLAlchemy `pysqlcipher` dialect + Alembic | raw `sqlcipher3` with a hand-written repository and SQL migrations | Less code, but no migrations tool and the project later needs FTS queries and a growing schema; ORM + Alembic is the maintainable choice on a 1-process service |
| PostgreSQL + pgcrypto | SQLite + SQLCipher | Postgres adds a service (~tens of MB RAM, ops) for one user — rejected by D-01/D-15 |
| Server-side sessions in the encrypted DB | signed cookie session (`itsdangerous`) | Signed cookies need another secret and cannot be revoked individually; server-side sessions are revocable and need no extra secret |
| `webauthn` (py_webauthn) 3 | `fido2` (python-fido2) 2.3 | `fido2` is lower-level (CTAP/APDU); py_webauthn gives the RP-level options/verify calls the phase needs |
| React Router 7 | TanStack Router | TanStack is heavier; React Router covers 4 routes with the official React 19 peer range |
| VitePWA (Workbox) | hand-written service worker | Workbox handles precaching, revision hashing and `autoUpdate` correctly; hand-rolled SWs are the classic iOS/PWA pitfall |
| `idb` | raw IndexedDB | Raw IndexedDB is request/event-based and error-prone; `idb` is 1 kB and typed |
| Tailwind CSS | plain CSS with the design tokens | The approved sketches are plain CSS over `themes/default.css` custom properties; a utility framework would add a build dependency and a translation step from the sketches |
| TypeScript 7.1 | TypeScript 6.0.3 | `typescript-eslint` 8.77 peers `<6.1.0`; revisit when typescript-eslint supports 7 |

**Installation (after the D-11 human gate):**

```bash
# frontend/ (npm, Node 24)
npm install react@19.3.1 react-dom@19.3.1 react-router-dom@7.18.8 idb@8.0.4 @simplewebauthn/browser@14.2.0 zod@4.6.7
npm install -D vite@8.4.5 @vitejs/plugin-react@6.4.0 vite-plugin-pwa@2.0.0 typescript@6.0.3 vitest@5.1.2 jsdom@31.3.0 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @testing-library/jest-dom@8.0.0 @testing-library/user-event@14.6.15 @playwright/test@1.66.1 @axe-core/playwright@4.14.1 fake-indexeddb@6.2.9 eslint@10.17.0 typescript-eslint@8.77.0 eslint-config-prettier@10.2.0 eslint-plugin-react-hooks@7.1.1 eslint-plugin-react-refresh@0.5.8 globals@17.15.1 prettier@3.10.3 @types/react@19.3.4 @types/react-dom@19.3.0 @types/node@24.19.5
# backend/ (uv, Python 3.12)
uv add fastapi@0.168.4 uvicorn@0.58.0 sqlcipher3==0.7.0 sqlalchemy@2.1.10 alembic@1.20.1 pydantic@2.14.4 pydantic-settings@2.16.4 webauthn@3.1.0 argon2-cffi@25.1.0
uv add --dev pytest@9.2.0 httpx@0.29.0 ruff@0.17.8 mypy@2.5.0
```

</standard_stack>

<package_legitimacy>
## Package Legitimacy Audit (input for the D-11 human gate)

Checked on 2026-12-23 against the npm registry (`repository`, weekly downloads via api.npmjs.org, install scripts of the latest version) and PyPI (project URLs, wheel availability).

- **npm (30 packages):** all point to their official repositories (facebook/react, vitejs/vite, vitejs/vite-plugin-react, vite-pwa/vite-plugin-pwa, remix-run/react-router, jakearchibald/idb, MasterKale/SimpleWebAuthn, colinhacks/zod, microsoft/TypeScript, vitest-dev/vitest, jsdom/jsdom, testing-library/*, microsoft/playwright, dequelabs/axe-core-npm, dumbmatter/fakeIndexedDB, eslint/eslint, typescript-eslint/typescript-eslint, prettier/prettier, DefinitelyTyped/DefinitelyTyped). Weekly downloads range from 8.4M (`vite-plugin-pwa`) to 731M (`@types/node`). **No package declares `preinstall`, `install` or `postinstall` scripts.** `eslint-config-prettier` lists no repository field in its latest version metadata (it is the official prettier/eslint-config-prettier package; verify on npmjs.com at the gate).
- **"Too-new" flag (published less than 30 days ago, as of 2026-12-23) — `SUS` only by recency:** `@vitejs/plugin-react` 6.4.0 (12-22), `vite` 8.4.5 (12-21), `typescript-eslint` 8.77.0 (12-21), `globals` 17.15.1 (12-21), `@playwright/test` 1.66.1 (12-17), `react-router-dom` 7.18.8 (12-16), `prettier` 3.10.3 and `@types/react` 19.3.4 (12-14), `jsdom` 31.3.0 (12-13), `eslint` 10.17.0 (12-11), `@testing-library/user-event` 14.6.15 (12-10), `@simplewebauthn/browser` 14.2.0 and `eslint-config-prettier` 10.2.0 (12-08), `fake-indexeddb` 6.2.9 (12-04), `vitest` 5.1.2 (11-25), `@axe-core/playwright` 4.14.1 (11-24). Verdict: `OK` for all (official repos, massive download volume, no install scripts); recency is the only signal.
- **PyPI (14 packages):** `fastapi`, `uvicorn`, `starlette`, `pydantic`, `pydantic-settings`, `sqlalchemy`, `alembic` (official maintainers: fastapi/tiangolo, pydantic/pydantic, sqlalchemy/sqlalchemy); `sqlcipher3` 0.7.0 (coleifer/sqlcipher3; 99 wheels incl. `cp312-manylinux_2_28_x86_64`); `webauthn` 3.1.0 (duo-labs/py_webauthn); `argon2-cffi` 25.1.0 (hynek/argon2-cffi); `pytest`, `httpx`, `ruff` (astral-sh), `mypy` (python/mypy); `uv` 0.14.0 (astral-sh/uv). Verdict: `OK` for all. No `[SLOP]`, no install scripts.
- **Docker images:** `node:24-alpine` and `python:3.12-slim-bookworm` (official Docker Hub library images).

</package_legitimacy>

<architecture_patterns>
## Architecture Patterns

### System Architecture Diagram

```
 Phone (iOS / Android)                                   VPS (1 vCPU, 3.8 GiB, no GPU)
┌──────────────────────────────────┐                   ┌──────────────────────────────────────────┐
│ PWA (React + Vite)               │   HTTPS           │ existing reverse proxy (Caddy, TLS)     │
│  Inbox ── composer ── draft(IDB) │ ─────────────────▶│            │ 127.0.0.1:8080              │
│    │        │                    │                   │            ▼                              │
│    │     outbox(IDB) ── sync ────┼── /api/notes ────▶│ ┌──────────────────────────────────────┐ │
│  Sessões / Ajustes               │                   │ │ uvicorn (FastAPI)                    │ │
│    │                             │                   │ │  /api/auth/*  passkey + password     │ │
│  service worker (static only)    │◀── SPA + JSON ────│ │  /api/notes   session-gated CRUD     │ │
│  i18n/pt-BR  styles/tokens.css   │                   │ │  StaticFiles  built SPA (dist/)      │ │
└──────────────────────────────────┘                   │ │         │ SQLCipher (key from env)     │ │
                                                       │ │         ▼                              │ │
                                                       │ │  /data/between-sessions.db (FTS5)     │ │
                                                       │ └──────────────────────────────────────┘ │
                                                       │        Docker volume (bind ./data)        │
                                                       └──────────────────────────────────────────┘
            Entry points: typing (offline or online), login/setup, navigation
            Decisions:  online?  → enqueue + flush immediately   offline? → keep in outbox until `online`
                       session cookie valid? → 200   else → 401 → client redirects to /login
```

### Recommended Project Structure

```
between-sessions/
├── backend/
│   ├── pyproject.toml              # uv-managed; pinned deps; pytest/ruff/mypy config
│   ├── uv.lock                     # committed lockfile
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py                  # uses app.db.engine_factory (same key + dialect)
│   │   └── versions/0001_initial.py
│   ├── app/
│   │   ├── main.py                 # app factory; routers; SPA mount; security headers
│   │   ├── config.py               # pydantic-settings: DB_PATH, DB_KEY, ENV, APP_ORIGIN, RP_ID, SETUP_SECRET…
│   │   ├── db.py                   # engine factory (sqlite+pysqlcipher, module=sqlcipher3), session dependency
│   │   ├── models.py               # User, Credential, Session, Note (+ notes_fts)
│   │   ├── schemas.py              # Pydantic models
│   │   ├── auth/{passwords,webauthn,sessions,dependencies,router}.py
│   │   ├── notes/{repository,service,router}.py
│   │   ├── health.py               # GET /api/health
│   │   └── spa.py                  # StaticFiles mount + index.html fallback (not for /api)
│   └── tests/{conftest,test_db_encryption,test_notes,test_auth_password,test_auth_webauthn,test_sessions,test_spa}.py
├── frontend/
│   ├── package.json, package-lock.json, vite.config.ts, vitest.config.ts, playwright.config.ts
│   ├── tsconfig.json, eslint.config.js, .prettierrc, .prettierignore
│   ├── index.html                  # lang="pt-BR", theme-color, apple-* meta
│   ├── public/{pwa-192x192.png, pwa-512x512.png, maskable-512x512.png, apple-touch-icon.png, favicon.svg}
│   ├── scripts/check-i18n.mjs      # guard: no user-facing string literal in components (PLT-02)
│   └── src/
│       ├── main.tsx                # router + registerSW (virtual:pwa-register)
│       ├── app/{App.tsx,router.tsx}
│       ├── i18n/{pt-BR.ts,index.ts}          # ALL strings (D-07)
│       ├── styles/{tokens.css,base.css}      # copy of themes/default.css + base rules
│       ├── lib/{api.ts,datetime.ts,format.ts}
│       ├── features/auth/{LoginPage,RequireAuth,SettingsAuthPanel,api,webauthn}.tsx|.ts
│       ├── features/shell/{AppShell,TabBar,AppHeader}.tsx
│       ├── features/inbox/{InboxPage,NoteComposer,NoteList,NoteCard,SyncIndicator,VoiceButton}.tsx
│       ├── features/inbox/{draft.ts,queue.ts,api.ts,useNotes.ts,idb.ts}
│       ├── features/sessions/SessionsPage.tsx
│       ├── features/settings/SettingsPage.tsx
│       └── test/{setup.ts}
├── deploy/{Caddyfile.example,nginx.conf.example}
├── docker-compose.yml, Dockerfile, .dockerignore, .env.example
└── README.md, LICENSE, .gitignore, .planning/
```

### Pattern 1: SQLCipher through SQLAlchemy's `pysqlcipher` dialect with the `sqlcipher3` module
**What:** One engine factory opens the encrypted file with the key from settings; every consumer (app, Alembic, tests) goes through it.
**When to use:** All database access in the backend.
**Example:**
```python
# Source: SQLAlchemy docs — dialects/sqlite.rst ("Pysqlcipher > Driver", "Pass a custom DBAPI module to create_engine")
import sqlcipher3
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine

def engine_factory(db_path: str, key: str) -> Engine:
    engine = create_engine(
        f"sqlite+pysqlcipher://:{key}@/{db_path}",
        module=sqlcipher3,          # the dialect picks sqlcipher3 by default in Python 3; explicit is safer
        connect_args={"check_same_thread": False},
        pool_pre_ping=True,
    )
    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _rec):  # dbapi_conn is a sqlcipher3 connection; key already applied by the dialect
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys = ON")
        cur.execute("PRAGMA journal_mode = WAL")
        cur.close()
    return engine
```
Notes: the `pysqlcipher` dialect reads the password from the URL and issues `PRAGMA key`; keep `DB_KEY` a 64-hex string (`openssl rand -hex 32`) so it is URL-safe. FTS5 is compiled into the `sqlcipher3` wheel (`SQLITE_ENABLE_FTS5` in `setup.py`).

### Pattern 2: FTS5 virtual table inside the encrypted file, kept in sync by triggers
**What:** `notes_fts` (unicode61 with diacritic removal) over `notes(title, body)` with external-content triggers; Phase 3 queries it.
**When to use:** Initial Alembic migration.
**Example:**
```sql
CREATE VIRTUAL TABLE notes_fts USING fts5(title, body, content='notes', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN INSERT INTO notes_fts(rowid, title, body) VALUES (new.id, new.title, new.body); END;
CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN INSERT INTO notes_fts(notes_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body); END;
CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN INSERT INTO notes_fts(notes_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body); INSERT INTO notes_fts(rowid, title, body) VALUES (new.id, new.title, new.body); END;
```

### Pattern 3: Server-side WebAuthn ceremonies with py_webauthn (passkey-first)
**What:** Registration options require a platform authenticator, a resident key and user verification; authentication uses discoverable credentials (empty `allow_credentials`); the challenge is stored server-side (in the session row) and verified against `expected_origin`/`expected_rp_id` from settings.
**When to use:** `POST /api/auth/webauthn/register/options`, `POST /api/auth/webauthn/register/verify`, `POST /api/auth/webauthn/authenticate/options`, `POST /api/auth/webauthn/authenticate/verify`.
**Example:**
```python
# Source: Context7 / py_webauthn quick start and authentication functions (2026-12-23)
from webauthn import (
    generate_registration_options, verify_registration_response,
    generate_authentication_options, verify_authentication_response, options_to_json,
)
from webauthn.helpers.structs import (
    AuthenticatorAttachment, AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
    ResidentKeyRequirement, UserVerificationRequirement,
)

options = generate_registration_options(
    rp_id=settings.rp_id, rp_name=settings.app_name,
    user_id=user.id_bytes, user_name="owner", user_display_name="Entre Sessões",
    authenticator_selection=AuthenticatorSelectionCriteria(
        authenticator_attachment=AuthenticatorAttachment.PLATFORM,
        resident_key=ResidentKeyRequirement.REQUIRED,
        user_verification=UserVerificationRequirement.REQUIRED,
    ),
    exclude_credentials=[PublicKeyCredentialDescriptor(id=c.credential_id) for c in user.credentials],
)
session.challenge = options.challenge            # store server-side
return options_to_json(options)

verification = verify_registration_response(
    credential=payload, expected_challenge=session.challenge,
    expected_origin=settings.app_origin, expected_rp_id=settings.rp_id,
)
# persist verification.credential_id, verification.credential_public_key, verification.sign_count

auth_options = generate_authentication_options(
    rp_id=settings.rp_id, allow_credentials=[], user_verification=UserVerificationRequirement.REQUIRED,
)
result = verify_authentication_response(
    credential=payload, expected_challenge=session.challenge,
    expected_origin=settings.app_origin, expected_rp_id=settings.rp_id,
    credential_public_key=cred.public_key, credential_current_sign_count=cred.sign_count,
    require_user_verification=True,
)
```

### Pattern 4: Client-side ceremonies with `@simplewebauthn/browser`
**What:** The browser calls `startRegistration({ optionsJSON })` / `startAuthentication({ optionsJSON })` with the server's JSON and posts the result back; the JSON is consumed as-is by py_webauthn (`credential=` accepts a dict).
**When to use:** Login/setup screens and the Ajustes passkey panel.
**Example:**
```typescript
// Source: Context7 / SimpleWebAuthn README (2026-12-23)
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
const optionsJSON = await api.get('/api/auth/webauthn/register/options');   // PublicKeyCredentialCreationOptionsJSON
const attResp = await startRegistration({ optionsJSON });                   // RegistrationResponseJSON
await api.post('/api/auth/webauthn/register/verify', attResp);
const authOpts = await api.get('/api/auth/webauthn/authenticate/options');
const assertResp = await startAuthentication({ optionsJSON: authOpts, useBrowserAutofill: false });
await api.post('/api/auth/webauthn/authenticate/verify', assertResp);
```

### Pattern 5: Opaque server-side session in a secure cookie
**What:** On login (password or passkey) create a `sessions` row with a 256-bit random token (stored hashed with SHA-256), expiry 30 days; set the cookie with `httponly=True`, `samesite="lax"`, `secure=(ENV == "production")`; rotate on every login; logout deletes the row.
**When to use:** All authenticated endpoints via a `current_user` dependency.
**Example:**
```python
# Source: Context7 / FastAPI reference response.set_cookie and advanced/response-cookies (2026-12-23)
from fastapi import Response
resp = JSONResponse({"ok": True})
resp.set_cookie(key="session", value=token, max_age=30 * 24 * 3600, path="/", httponly=True, secure=settings.cookie_secure, samesite="lax")
resp.headers["Cache-Control"] = "no-store"
```

### Pattern 6: Offline-first capture: draft + outbox in IndexedDB with `idb`
**What:** A typed `idb` database with stores `draft` (key `"current"`) and `outbox` (auto-increment `id`); the composer debounces the draft; "save" writes to the outbox first (the note appears in the list instantly with a "local" mark), then flushes in order when online.
**When to use:** `features/inbox/{idb,draft,queue}.ts`.
**Example:**
```typescript
// Source: Context7 / idb API reference (openDB upgrade, createObjectStore, transaction) (2026-12-23)
import { openDB, type IDBPDatabase } from 'idb';
interface LocalDB extends DBSchema { draft: { key: string; value: Draft }; outbox: { key: number; value: OutboxItem } }
const db: Promise<IDBPDatabase<LocalDB>> = openDB('between-sessions', 1, {
  upgrade(db) {
    db.createObjectStore('draft');
    db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
  },
});
await (await db).put('draft', { body: text, updatedAt: Date.now() }, 'current');
const tx = (await db).transaction('outbox', 'readwrite'); await tx.store.add(item); await tx.done;
```

### Pattern 7: Installable PWA with Workbox (`vite-plugin-pwa`), static assets only
**What:** `registerType: 'autoUpdate'`, SPA navigation fallback, `/api/` excluded from the navigation fallback, no runtime caching of API calls; registration through the `virtual:pwa-register` module; iOS meta tags in `index.html`.
**When to use:** `vite.config.ts`, `main.tsx`, `index.html`.
**Example:**
```ts
// Source: Context7 / vite-plugin-pwa docs (auto-update, generate-sw exclude routes, pwa-minimal-requirements, development) (2026-12-23)
import { VitePWA } from 'vite-plugin-pwa';
VitePWA({
  registerType: 'autoUpdate',
  includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
  manifest: {
    name: 'Entre Sessões', short_name: 'Entre Sessões', description: 'Caderno privado entre as sessões de terapia.',
    lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#F7F4EE', theme_color: '#8E5238',
    icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  },
  workbox: { navigateFallback: '/index.html', navigateFallbackDenylist: [/^\/api\//],
             globPatterns: ['**/*.{js,css,html,woff2,png,svg}'] },
});
// main.tsx
import { registerSW } from 'virtual:pwa-register';
registerSW({ immediate: true });
```

### Pattern 8: Typed PT-BR string resource as the only source of user-facing text
**What:** `src/i18n/pt-BR.ts` exports a nested `const ptBR = {...} as const`; `src/i18n/index.ts` exports `strings`, `type Strings = typeof ptBR`, and a `type Locale = 'pt-BR'`; `scripts/check-i18n.mjs` scans `src/**/*.tsx` for JSX text nodes containing letters outside `src/i18n/` and fails.
**When to use:** Every component; the guard runs in `npm test`.

### Pattern 9: One process serving API + SPA behind the TLS proxy
**What:** FastAPI mounts `frontend/dist` with `StaticFiles(html=True)` and a fallback that returns `index.html` for any non-`/api` path; uvicorn runs with `--proxy-headers --forwarded-allow-ips 127.0.0.1`; the proxy (Caddy) terminates TLS and forwards to `127.0.0.1:8080`.
**When to use:** `app/spa.py`, `Dockerfile` CMD, `deploy/Caddyfile.example`.
**Example:**
```
# deploy/Caddyfile.example
sessoes.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

### Anti-Patterns to Avoid
- **Caching `/api/*` in the service worker:** private notes would persist in Cache Storage outside the encrypted DB — use `navigateFallbackDenylist` and no runtime caching for `/api`.
- **Basic Auth or browser dialogs for login:** D-02 forbids it; the login screen is part of the app.
- **Separate Postgres/Redis "for later":** violates D-01/D-15; the whole DB is one encrypted file.
- **Building SQLCipher from `libsqlcipher-dev`:** not viable since SQLCipher 4.7 and unnecessary with the wheel.
- **TypeScript 7 with typescript-eslint 8:** outside the lint peer range; pin 6.0.3.
- **Hard-coded PT-BR strings in components:** breaks PLT-02/D-07; the i18n guard fails.
- **Storing the DB key in the Compose file or in git:** key only in `.env` (gitignored), documented in `.env.example` (D-04).
- **Trusting `X-Forwarded-*` from anywhere:** `--forwarded-allow-ips 127.0.0.1` only, so `secure` cookies and scheme detection cannot be spoofed.

</architecture_patterns>

<dont_hand_roll>
## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| WebAuthn ceremony encoding/verification | CBOR/COSE parsing and challenge verification | `py_webauthn` + `@simplewebauthn/browser` | Attestation formats, origin/RP-id checks and sign-count handling are security-critical |
| Password hashing | PBKDF2/SHA wrappers | `argon2-cffi` `PasswordHasher` | Argon2id parameters and constant-time verification are easy to get wrong |
| Database migrations | hand-applied SQL files | Alembic | Reversible, versioned migrations; FTS5 triggers belong in a migration |
| Encryption at rest | encrypting columns with a hand-rolled AES layer | SQLCipher via `sqlcipher3` | Whole-file encryption incl. indexes and FTS; vetted C library |
| Service worker | hand-written `sw.js` with a cache list | `vite-plugin-pwa` (Workbox) | Precache manifests with revision hashes and `autoUpdate` are the common PWA pitfall |
| IndexedDB plumbing | raw `IDBDatabase` request code | `idb` | Promises, typing, version upgrades |
| Session cookies | JWT in `localStorage` | server-side opaque session in an `HttpOnly` cookie | Tokens in `localStorage` are readable by any XSS; cookies with `HttpOnly` are not |
| Date formatting | string concatenation | `Intl.DateTimeFormat('pt-BR')` | Locale rules (ordinals, month names) |

**Key insight:** everything security-related in this phase (passwords, passkeys, sessions, encryption) has a vetted library; custom code here is where privacy-first projects fail.

</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

### Pitfall 1: Wrong SQLCipher build route
**What goes wrong:** Trying `apt-get install libsqlcipher-dev` and compiling `sqlcipher3` fails or links a mismatched SQLite.
**Why it happens:** SQLCipher ≥ 4.7 dropped the system `libsqlcipher` library (per the `sqlcipher3` package description).
**How to avoid:** Install the self-contained `sqlcipher3` 0.7.0 wheel (manylinux_2_28, cp310–cp314) on `python:3.12-slim-bookworm`; assert in tests that `PRAGMA cipher_version` returns a string.
**Warning signs:** build logs compiling C, `sqlite3.h` missing, `no such module: fts5`.

### Pitfall 2: Key with URL-unsafe characters
**What goes wrong:** `sqlite+pysqlcipher://:<key>@/…` breaks when the key contains `@`, `/`, `:` or `%`.
**Why it happens:** The dialect reads the password from the URL.
**How to avoid:** Generate `DB_KEY` with `openssl rand -hex 32` (64 hex chars); validate the format in `config.py`.
**Warning signs:** `sqlite3.OperationalError: file is not a database` with the right key.

### Pitfall 3: Passkey `rp_id` mismatch
**What goes wrong:** Registration works but authentication fails, or the browser refuses the ceremony.
**Why it happens:** `rp_id` must be the exact hostname (no scheme, no port) and `origin` the exact `https://host` the page is served from; a different value between dev (`localhost`) and the VPS breaks credentials.
**How to avoid:** `RP_ID` and `APP_ORIGIN` from env; `config.py` asserts `APP_ORIGIN == f"https://{RP_ID}"` (or `http://` only when `ENV=development`); the credentials are bound to the hostname — document that changing the domain invalidates passkeys.
**Warning signs:** `SecurityError: The RP ID is not a registrable domain suffix` / `not allowed` in the console.

### Pitfall 4: `Secure` cookies on plain HTTP (or the reverse)
**What goes wrong:** In production behind HTTPS the cookie is dropped by the browser; in local development over `http://localhost` a `Secure` cookie is also dropped (except on `localhost`, which browsers treat as secure).
**Why it happens:** `secure=True` set unconditionally or never.
**How to avoid:** `cookie_secure = ENV == "production"`; run uvicorn with `--proxy-headers --forwarded-allow-ips 127.0.0.1` so the scheme is read correctly behind the proxy.
**Warning signs:** login "works" (200) but the next request is 401.

### Pitfall 5: Service worker caching API responses or serving `index.html` for `/api/*`
**What goes wrong:** Stale or private JSON in Cache Storage; API 404s replaced by the SPA shell.
**Why it happens:** Default Workbox navigation fallback catches `/api/…` and a runtime cache route is added "for offline".
**How to avoid:** `navigateFallbackDenylist: [/^\/api\//]`, no `runtimeCaching` for `/api`; e2e test asserts `caches.keys()` holds only the Workbox precache and that `/api/health` never comes from the SW.
**Warning signs:** Notes not updating; `from ServiceWorker` in the Network panel for `/api`.

### Pitfall 6: iOS PWA quirks (install, full-screen, cookies)
**What goes wrong:** No "Add to Home Screen" option, opens in Safari with URL bar, session lost.
**Why it happens:** Missing `apple-mobile-web-app-capable`, `apple-touch-icon`, `display: standalone`; cookies in standalone PWAs on iOS can be isolated per app.
**How to avoid:** Add the iOS meta tags and icons in `index.html`/manifest; use a 30-day server-side session; verify on a real iPhone (D-12).
**Warning signs:** "Add to Home Screen" creates a bookmark, not an app.

### Pitfall 7: Draft and outbox corrupting on schema change
**What goes wrong:** IndexedDB version bumps without an `upgrade` handler delete user drafts.
**Why it happens:** `openDB` version changes require a migration.
**How to avoid:** Version the `idb` schema explicitly; Phase 2 (audio chunks) will bump to version 2 with an additive `upgrade` (never delete `draft`/`outbox`).
**Warning signs:** `VersionError`, drafts missing after an update.

### Pitfall 8: Offline queue ordering and duplicate sends
**What goes wrong:** Notes synced twice or out of order when the connection returns mid-flush.
**Why it happens:** `online` event fires while a flush is already running; client retries after a timeout the server already processed.
**How to avoid:** Single in-flight flush (mutex), FIFO by `id`, idempotency key per item (`client_id` UUID stored with the note; the server rejects duplicates with 200 + existing id).
**Warning signs:** duplicated cards after a sync.

### Pitfall 9: TypeScript 7 vs the lint peer range
**What goes wrong:** `npm install` pulls `typescript@7.1.2` and typescript-eslint warns/breaks.
**Why it happens:** `typescript-eslint` 8.77 peers `>=4.8.4 <6.1.0`.
**How to avoid:** Pin `typescript@6.0.3`.
**Warning signs:** `ERESOLVE` / peer warnings during install.

### Pitfall 10: Hard-coded strings leak into components
**What goes wrong:** PT-BR literals scattered in JSX make i18n impossible later.
**How to avoid:** The `scripts/check-i18n.mjs` guard in `npm test`.
**Warning signs:** guard failure listing files.

### Pitfall 11: Login brute force and enumeration
**What goes wrong:** Unlimited password attempts; error messages reveal whether a passkey exists.
**How to avoid:** Argon2id + per-IP token bucket (5 attempts/minute, exponential backoff) in `auth/router.py`; generic error messages.
**Warning signs:** 401 storms in access logs.

### Pitfall 12: Bootstrap takeover
**What goes wrong:** On a fresh deploy someone reaches `/login` before the owner and creates the account.
**How to avoid:** Setup requires `SETUP_SECRET` from `.env` and is refused once a user exists (409).
**Warning signs:** `POST /api/auth/setup` returns 409 after the owner exists (expected).

### Pitfall 13: Migrations and the app opening the DB with different keys/dialects
**What goes wrong:** Alembic opens the file with the stdlib `sqlite3` (plaintext) and corrupts the encrypted DB.
**Why it happens:** Alembic's default `env.py` builds its own engine from `alembic.ini`.
**How to avoid:** `alembic/env.py` imports `app.db.engine_factory`; `sqlalchemy.url` stays empty; tests run migrations on a temp encrypted file.
**Warning signs:** `file is not a database`.

### Pitfall 14: Playwright without Chromium; passkeys without an authenticator
**What goes wrong:** e2e fails to launch; WebAuthn ceremony hangs in headless Chromium.
**How to avoid:** `npx playwright install chromium` (download ~170 MB); for passkeys use the Chromium DevTools `WebAuthn.enable` + `WebAuthn.addAuthenticator` (CTAP2, internal transport, resident key, user verification, automatic presence) through `context.newCDPSession(page)`; confirm the exact CDP parameter names in the DevTools protocol docs at execution time.
**Warning signs:** `browserType.launch` errors; `NotAllowedError: public-key credentials creation timed out`.

</common_pitfalls>

<code_examples>
## Code Examples

### Backend settings with fail-fast validation (pydantic-settings)
```python
# Source: project design (pydantic-settings docs for BaseSettings/env parsing are standard; verify in execution)
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    env: str = "development"            # development | production
    app_name: str = "Entre Sessões"
    db_path: str = "/data/between-sessions.db"
    db_key: str                          # 64 hex chars (openssl rand -hex 32)
    app_origin: str                      # https://sessions.example.com
    rp_id: str                           # sessions.example.com
    setup_secret: str                    # one-time owner bootstrap secret
    session_ttl_seconds: int = 30 * 24 * 3600

    @property
    def cookie_secure(self) -> bool: return self.env == "production"

@lru_cache
def get_settings() -> Settings:
    s = Settings()
    import re
    if not re.fullmatch(r"[0-9a-f]{64}", s.db_key): raise RuntimeError("DB_KEY must be 64 hex chars")
    scheme = "http" if s.env == "development" else "https"
    if s.app_origin != f"{scheme}://{s.rp_id}" and s.env == "production":
        raise RuntimeError("APP_ORIGIN must equal https://<RP_ID> in production")
    return s
```

### Argon2id hashing and verification (argon2-cffi)
```python
# Source: argon2-cffi README (PasswordHasher.hash / verify / check_needs_rehash) — well-known API; confirm in execution
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
ph = PasswordHasher()  # Argon2id defaults (time_cost 3, memory_cost 65536 KiB, parallelism 4)
def hash_password(pw: str) -> str: return ph.hash(pw)
def verify_password(hash_: str, pw: str) -> bool:
    try: return ph.verify(hash_, pw)
    except VerifyMismatchError: return False
```

### FastAPI dependency for the current owner (session cookie)
```python
# Source: project design over FastAPI Cookie/Depends (standard; see FastAPI docs on cookies and dependencies)
from fastapi import Depends, HTTPException, Request, status
def current_user(request: Request, service: SessionService = Depends(get_session_service)) -> User:
    token = request.cookies.get("session")
    if not token: raise HTTPException(status.HTTP_401_UNAUTHORIZED, "not authenticated")
    user = service.resolve(token)
    if user is None: raise HTTPException(status.HTTP_401_UNAUTHORIZED, "not authenticated")
    return user
```

### uvicorn behind the TLS proxy (production CMD)
```bash
# Source: Context7 / FastAPI deployment (Behind a TLS Termination Proxy, Behind a Proxy) (2026-12-23)
uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips 127.0.0.1
```
(uvicorn's access log never records request bodies; the app adds no body logging of its own.)

### Frontend API wrapper with cookies and typed errors
```typescript
// Source: project design (fetch standard API)
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { credentials: 'include', headers: { 'Content-Type': 'application/json', ...(init.headers || {}) }, ...init });
  if (res.status === 401) { window.dispatchEvent(new Event('auth:unauthorized')); throw new ApiError(401, 'unauthorized'); }
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
```

### Vitest config with jsdom, fake-indexeddb and jest-dom
```ts
// Source: project design (vitest config documented in the portfolio project's research; standard)
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts'], include: ['src/**/*.test.{ts,tsx}'] },
});
// src/test/setup.ts
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
```

### Playwright config against the Compose stack (or local uvicorn + preview)
```ts
// Source: project design (Playwright config; standard webServer/baseURL options)
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', fullyParallel: false, workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
```

### Passkey e2e with the Chromium virtual authenticator
```ts
// Source: Chromium DevTools Protocol WebAuthn domain (enable / addAuthenticator) — confirm parameter names at execution
const cdp = await page.context().newCDPSession(page);
await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addAuthenticator', {
  protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
  isUserVerified: true, automaticPresenceSimulation: true,
});
```
</code_examples>

<sota_updates>
## State of the Art (2025–2026)

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Build SQLCipher from `libsqlcipher-dev` | Self-contained `sqlcipher3` wheel (static SQLCipher, FTS5 in) | `sqlcipher3` 0.6.2+; SQLCipher 4.7 dropped `libsqlcipher` | No build step in Docker; `python:3.12-slim-bookworm` is enough |
| Password-only private apps | Passkeys (WebAuthn platform authenticators, discoverable credentials) | iOS 16+/Android 9+ mainstream | Passkey-first with password fallback (D-02) |
| `pysqlcipher3` SQLAlchemy dialect | `sqlite+pysqlcipher` dialect with `module=sqlcipher3` | SQLAlchemy 2.x | Documented route; no custom dialect |
| Hand-written service workers | Workbox via `vite-plugin-pwa` 2 (`autoUpdate`) | 2024–2026 | Precache + SPA fallback without SW bugs |
| TypeScript 6 with typescript-eslint 8 | TypeScript 7 (native compiler) is `latest` but outside the lint peer range | Dec 2026 | Pin TypeScript 6.0.3 for now |
| Vite 7 / Vitest 4 | Vite 8.4 / Vitest 5.1 / plugin-react 6.4 (peers `vite ^8`) | 2026 | Use the Vite 8 line |

**New tools/patterns to consider:**
- **CDP virtual authenticator in Playwright:** real passkey ceremonies in e2e without a phone.
- **`uv` lockfile in the image:** `uv sync --frozen` gives reproducible backend installs on 1 vCPU.

**Deprecated/outdated:**
- `sqlcipher3-binary` (merged into `sqlcipher3`), `pysqlcipher3` dialect, `libsqlcipher` system library, TypeScript 6.1+ for this lint setup.

</sota_updates>

<assumptions_log>
## Assumptions Log

- **A1:** `python:3.12-slim-bookworm` (glibc 2.36) satisfies the `manylinux_2_28` wheel of `sqlcipher3` 0.7.0 — verified by the wheel tags on PyPI; confirmed at execution by `pip install` in the image.
- **A2:** The `sqlite+pysqlcipher` dialect in SQLAlchemy 2.1.10 passes the URL password as the key and accepts `module=` — per the current SQLAlchemy docs; confirmed by a pytest opening a temp encrypted file.
- **A3:** The existing VPS proxy is Caddy (the portfolio project uses Caddy); the Nginx example covers other self-hosters.
- **A4:** Node 24 (portable runtime) and `node:24-alpine` for the image build are compatible with Vite 8 / Vitest 5 (their `@types/node` peer allows `>=24`).
- **A5:** Chromium's CDP `WebAuthn.addAuthenticator` supports CTAP2 internal authenticators with resident keys in Playwright 1.66 — verified at execution by the passkey e2e; the real-iPhone check remains human (D-12).
- **A6:** Network access is available in the execution environment for `npm install`, `uv sync`, `playwright install` and Docker pulls.
- **A7:** Docker is available on the execution host for `docker compose build`; the VPS deploy itself is owner-approved (D-10).
</assumptions_log>

<open_questions>
## Open Questions (RESOLVED)

1. **SQLCipher build route** — Resolved: self-contained `sqlcipher3` 0.7.0 wheel (no `libsqlcipher-dev`); FTS5 compiled in (`SQLITE_ENABLE_FTS5` in `setup.py`).
2. **SQLAlchemy/Alembic compatibility** — Resolved: `sqlite+pysqlcipher` dialect + `module=sqlcipher3`; Alembic `env.py` reuses the engine factory; a clean raw-SQL layer is the fallback if the dialect misbehaves (A2 test in Wave 1).
3. **Passkey library** — Resolved: `py_webauthn` 3.1.0 (server) + `@simplewebauthn/browser` 14.2.0 (client).
4. **CSS approach** — Resolved: plain CSS with `themes/default.css` custom properties (the sketches are plain CSS; no Tailwind).
5. **TypeScript version** — Resolved: 6.0.3 (typescript-eslint peer `<6.1.0`).
6. **Session storage** — Resolved: opaque server-side session in the encrypted DB; `HttpOnly`/`Secure`/`SameSite=Lax` cookie.
7. **Topology** — Resolved: one container/process serving API + built SPA; one volume; `127.0.0.1:8080` only.

## Open Questions (TO VERIFY AT EXECUTION)

1. **CDP virtual authenticator parameters** — confirm the exact `WebAuthn.addAuthenticator` fields in the DevTools protocol docs before writing the passkey e2e (Pitfall 14).
2. **iOS standalone PWA cookie persistence** — needs the real-iPhone check (D-12); if cookies are not shared with Safari, the server-side 30-day session is the mitigation.
3. **Vite 8 + `vite-plugin-pwa` 2.0 `virtual:pwa-register` typing** — confirm the `vite-plugin-pwa/client` types entry in `tsconfig` at execution.

</open_questions>

<environment_availability>
## Environment Availability

- **Node 24 portable:** `/data/OpenBot/Shared/dev-gsd/tools/node24/bin` via `source /data/OpenBot/Shared/dev-gsd/env.sh` (verified: `node v24.24.0`).
- **npm cache:** `$GSD_ROOT/npm-cache` (set by env.sh).
- **Python/uv:** not verified on the execution host; `uv` can be installed in an isolated dir under `/tmp/opencode` or `$GSD_ROOT/tools` if missing; the Docker image brings its own Python 3.12. Check `uv --version` at Wave 1 start.
- **Docker:** not verified on the execution host; `docker compose version` at Wave 1 start (A7).
- **Network:** registry.npmjs.org, pypi.org, gnu.org and raw.githubusercontent.com were reachable on 2026-12-23 (versions and the LICENSE were fetched).
</environment_availability>

<validation_architecture>
## Validation Architecture

### Test Framework

| Side | Framework | Config | Quick command | Full command |
|------|-----------|--------|---------------|--------------|
| Backend | pytest 9.2.0 + httpx `TestClient` | `backend/pyproject.toml` (`[tool.pytest.ini_options]`), `backend/tests/conftest.py` | `cd backend && uv run pytest tests/<file>.py -q` | `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` |
| Frontend | Vitest 5.1.2 (jsdom, fake-indexeddb, Testing Library) | `frontend/vitest.config.ts`, `frontend/src/test/setup.ts` | `cd frontend && npm run test:unit -- <file>` | `cd frontend && npm test` (= unit → build → e2e → a11y) |
| End-to-end | Playwright 1.66.1 (Chromium) + @axe-core/playwright 4.14.1 | `frontend/playwright.config.ts` | — | `cd frontend && npm run test:e2e` (needs the stack: `docker compose up` or `uvicorn` + `vite preview`) |

Estimated runtime: unit < 30 s per run; full suite ~3 min (build ~30 s, e2e ~60 s including the virtual authenticator).

### Phase Requirements → Test Map

| Req | Automated checks | Type |
|-----|------------------|------|
| CAP-02 | `test_notes.py` (create/list/date/ordering/validation), unit `NoteComposer.test.tsx`, `queue.test.ts`, `draft.test.ts`, e2e `capture.spec.ts` (online + offline sync) | unit + e2e |
| PLT-01 | e2e `pwa.spec.ts` (`/manifest.webmanifest` 200 + name/standalone; `navigator.serviceWorker.ready` resolves; apple meta tags present) | e2e |
| PLT-02 | `scripts/check-i18n.mjs` (guard) + unit `i18n.test.ts` (every key unique, no empty value) | script + unit |
| PLT-03 | unit `tokens.test.ts` (tokens.css contains the 15 palette + font + spacing vars), e2e `a11y.spec.ts` (axe) + visual human check | unit + e2e + human |
| PLT-04 | `docker compose config -q`, `docker compose build`, `docker compose up -d` + `curl /api/health`, `test_spa.py` (SPA fallback), human VPS gate | CLI + unit + human |
| ACC-01 | `test_auth_password.py`, `test_auth_webauthn.py` (options + mocked verification), `test_sessions.py` (cookie flags, 401, logout), e2e `auth.spec.ts` (setup, password login, passkey via virtual authenticator, logout, protected route) | unit + e2e + human (iPhone) |
| PRV-03 | `test_db_encryption.py` (wrong key fails; plaintext absent in file; `cipher_version`), `test_config.py` (secure cookie in production), `test_settings.py` (key format) | unit |

### Sampling Rate

- After every task commit: the quick command for the side touched (< 30 s).
- After every plan wave: both full suites.
- Before `/gsd-verify-work`: `docker compose up` + full e2e green; then the human end-of-phase check on a real phone (D-12).

### Wave 0 Gaps

Created in Plan 01-01 (Walking Skeleton): `backend/pyproject.toml`, `backend/tests/conftest.py`, `frontend/package.json`, `frontend/vitest.config.ts`, `frontend/src/test/setup.ts`, `frontend/playwright.config.ts`, `frontend/e2e/` scaffolds, `.planning/config.json` `test_command`/`build_command`.

</validation_architecture>

<security_domain>
## Security Domain

### Applicable ASVS Categories (L1)

- **V2 Authentication:** Argon2id password hashing; passkey ceremonies with UV required; secure session cookie; rate limiting on login.
- **V4 Access Control:** every `/api/notes*` endpoint gated by the session dependency; 401 otherwise; single-user enforced (no registration endpoint once the owner exists).
- **V5 Validation:** Pydantic schemas on all inputs (body length, whitespace, idempotency `client_id` UUID, timestamps ISO 8601).
- **V6 Cryptography:** SQLCipher (AES-256-CBC + HMAC, PBKDF2 for the passphrase key) at rest; TLS at the proxy; no custom crypto.
- **V7 Error/Logging:** generic auth errors; no note bodies or keys in logs.
- **V13 API:** `Origin` check on mutating methods; `Cache-Control: no-store` on API responses; security headers on the SPA (`Content-Security-Policy: default-src 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`).
- **V14 Config:** secrets only via env; `.env` gitignored; `.env.example` committed; `docker-compose.yml` binds `127.0.0.1` only.

### Known Threat Patterns for this phase

- Credential stuffing on the password login → rate limit + Argon2id + generic errors.
- Bootstrap takeover on a fresh deploy → `SETUP_SECRET` + endpoint disabled after the owner exists.
- Session fixation → new token on every login; `HttpOnly`/`SameSite`; server-side expiry; logout deletes the row.
- DB key leakage → never logged; config validated; `.env` ignored by git.
- Proxy header spoofing → `--forwarded-allow-ips 127.0.0.1` only.
- Private data in the service worker → no API caching; `navigateFallbackDenylist` for `/api/`.
- XSS via note content → React escaping (no `dangerouslySetInnerHTML`), CSP without `unsafe-inline` for scripts.
- Supply chain → pinned versions, lockfiles, D-11 human gate, no install scripts (audit above).

</security_domain>

<sources>
## Sources

### Primary (HIGH confidence)
- npm registry `dist-tags.latest`, peer dependencies and weekly downloads for 30 packages — fetched 2026-12-23.
- PyPI JSON API (`info.version`, wheel tags) for 15 packages incl. `sqlcipher3` 0.7.0 wheel list — fetched 2026-12-23.
- `sqlcipher3` PyPI description and `setup.py` compile flags (`SQLITE_ENABLE_FTS5`, `SQLITE_HAS_CODEC`) — fetched 2026-12-23.
- Context7 `/sqlalchemy/sqlalchemy` — `create_engine` `creator`/`module`, Pysqlcipher dialect and driver selection.
- Context7 `/websites/deepwiki_duo-labs_py_webauthn` — registration/authentication options and verification.
- Context7 `/masterkale/simplewebauthn` — `startRegistration`/`startAuthentication`.
- Context7 `/websites/fastapi_tiangolo` — `set_cookie`, behind a proxy, TLS termination proxy.
- Context7 `/vite-pwa/vite-plugin-pwa` — `registerType`, `navigateFallbackDenylist`, `devOptions`, manifest.
- Context7 `/jakearchibald/idb` — `openDB`, `createObjectStore`, `transaction`.

### Secondary (MEDIUM confidence)
- Chromium DevTools Protocol `WebAuthn` domain for virtual authenticators — from prior knowledge; confirm at execution.
- `argon2-cffi` `PasswordHasher` API — from prior knowledge of the README; confirm at execution.
- Docker image tags `node:24-alpine`, `python:3.12-slim-bookworm` — standard official tags; confirm at pull.

### Tertiary (LOW confidence - needs validation)
- iOS standalone PWA cookie persistence and the exact "Add to Home Screen" behavior on the owner's iPhone — real-device check (D-12).

</sources>

<metadata>
## Metadata

**Research scope:**
- Core technology: React 19 + Vite 8 PWA, FastAPI, SQLCipher via sqlcipher3, py_webauthn, Workbox
- Ecosystem: SQLAlchemy/Alembic, Argon2, idb, zod, Vitest/Playwright/axe, pytest/ruff/mypy, uv, Docker Compose
- Patterns: encrypted SQLite with FTS5, passkey-first auth with password fallback, server-side sessions, offline-first capture, static-only service worker, single-process SPA+API behind TLS
- Pitfalls: SQLCipher build route, key format, rp_id/origin, cookie flags, SW caching, iOS PWA, queue idempotency, TypeScript peer range

**Confidence breakdown:**
- Standard stack: HIGH — versions and peers verified on the registries
- Architecture: HIGH — documented routes (SQLAlchemy dialect, py_webauthn, Workbox)
- Pitfalls: MEDIUM — CDP virtual authenticator and iOS cookie persistence need execution-time confirmation
- Code examples: HIGH for Context7-sourced snippets; MEDIUM for project-designed snippets (marked)

**Research date:** 2026-12-23
**Valid until:** 2027-01-22 (30 days — fast-moving Vite/React toolchain)

</metadata>

---

*Phase: 01-foundation-text-capture*
*Research completed: 2026-12-23*
*Ready for planning: yes*
