---
phase: 01-foundation-text-capture
plan: 01
subsystem: infra
tags: [fastapi, sqlcipher3, sqlalchemy, alembic, fts5, vite, react19, vite-plugin-pwa, workbox, docker-compose, playwright, vitest, pytest]

requires: []
provides:
  - "backend/ FastAPI 0.168 project over an SQLCipher 4.22-encrypted SQLite file (sqlcipher3 0.7.0 wheel, SQLAlchemy sqlite+pysqlcipher dialect, Alembic 0001_initial with FTS5 + triggers)"
  - "Notes API (POST/GET /api/notes, GET /api/notes/{id}) gated by the current_user dependency (development stub until plan 01-02), GET /api/health, security headers, SPA mount with index.html fallback"
  - "frontend/ Vite 8.4.5 + React 19.3.1 PWA (TypeScript 6.0.3 strict): router, typed PT-BR string module split by feature with the check-i18n guard, literal tokens.css, shell (header + bottom tabs), basic Inbox (composer, cards, disabled voice button), placeholder auth/sessions/settings files at the exact paths plans 01-02/01-03 edit"
  - "PWA manifest (Entre Sessões, pt-BR, standalone), Workbox autoUpdate SW with /api/ excluded from the navigation fallback and no runtime caching, generated icons"
  - "Dockerfile (node:24-alpine → python:3.12-slim-bookworm, non-root app, frozen installs), docker-compose.yml bound to 127.0.0.1:8080 with ./data volume and healthcheck, .dockerignore, .env.example"
  - "Test tooling: pytest 9.2 (25 tests), Vitest 5.1 (15 tests), Playwright 1.66 with the local stack runner (e2e/local-stack.ts) and e2e/skeleton.spec.ts (tracer)"
  - ".planning/config.json workflow.test_command / build_command"
affects: [01-02, 01-03, 01-04, 01-05, 02-voice-capture, 03-sessions-panel]

actuals:
  tokens: 34000
  tasks: 3
  commits: 3

tech-stack:
  added: [fastapi 0.168.4, uvicorn 0.58.0, sqlcipher3 0.7.0, sqlalchemy 2.1.10, alembic 1.20.1, pydantic 2.14.4, pydantic-settings 2.16.4, webauthn 3.1.0, argon2-cffi 25.1.0, pytest 9.2.0, httpx 0.29.0, ruff 0.17.8, mypy 2.5.0, react 19.3.1, react-router-dom 7.18.8, vite 8.4.5, vite-plugin-pwa 2.0.0, vitest 5.1.2, @playwright/test 1.66.1, typescript 6.0.3, idb 8.0.4, @simplewebauthn/browser 14.2.0, zod 4.6.7, fake-indexeddb 6.2.9, eslint 10.17.0, prettier 3.10.3]
  patterns: ["One engine factory (app/db.py) for app, Alembic and tests — never the stdlib sqlite3", "occurred_at stored as the client's ISO 8601 string with offset; ordered by julianday()", "Typed PT-BR resource split by feature + scripts/check-i18n.mjs guard", "Per-feature CSS imported by its components over tokens.css custom properties", "Playwright local stack runner (E2E_STACK=local) mirroring the Dockerfile CMD when Docker is unavailable"]

key-files:
  created:
    - backend/app/config.py
    - backend/app/db.py
    - backend/app/models.py
    - backend/app/schemas.py
    - backend/app/main.py
    - backend/app/security_headers.py
    - backend/app/spa.py
    - backend/app/health.py
    - backend/app/auth/dependencies.py
    - backend/app/notes/router.py
    - backend/alembic/env.py
    - backend/alembic/versions/0001_initial.py
    - backend/tests/conftest.py
    - frontend/vite.config.ts
    - frontend/src/i18n/index.ts
    - frontend/src/i18n/pt-BR/inbox.ts
    - frontend/src/lib/api.ts
    - frontend/src/app/router.tsx
    - frontend/src/features/inbox/queue.ts
    - frontend/src/features/shell/AppShell.tsx
    - frontend/scripts/check-i18n.mjs
    - frontend/scripts/make-icons.mjs
    - frontend/e2e/local-stack.ts
    - frontend/e2e/skeleton.spec.ts
    - Dockerfile
    - docker-compose.yml
    - .env.example
  modified:
    - .planning/config.json
    - .planning/phases/01-foundation-text-capture/01-SKELETON.md

key-decisions:
  - "occurred_at is stored as the exact ISO 8601 string the client sent (offset preserved) and ordered with julianday(), so the client's wall time survives sync and instants still sort correctly"
  - "Alembic runs inside the app lifespan; a wrong DB_KEY is caught and /api/health reports 503 db=error instead of exiting (plan 01-05 requirement satisfied early)"
  - "OpenAPI docs endpoints disabled on a private app (less surface behind the CSP)"
  - "uv 0.13.15 (host version) generates backend/uv.lock and the Dockerfile copies ghcr.io/astral-sh/uv:0.13.15 to match"
  - "eslint-plugin-react-hooks 7.1.1 flat.recommended; rules-of-hooks off for e2e/** (Playwright fixtures)"
  - "E2E_STACK=local runner: the same uvicorn CMD as the Dockerfile runs on the host when Docker is unavailable; E2E_STACK=external targets the Compose stack"

patterns-established:
  - "Engine factory in app/db.py is the only way to open the encrypted file"
  - "Strings only from src/i18n; components carry no user-facing literals (guard in npm test)"
  - "Tokens only: component CSS uses var(--…) and never a palette hex"
  - "API access through lib/api.ts (credentials: 'include', ApiError, auth:unauthorized on 401)"
  - "Commits as guilherminol via global git config, no co-authorship (D-13)"

requirements-completed: [CAP-02, PLT-01, PLT-02, PLT-03, PLT-04, PRV-03]

coverage:
  - id: D1
    description: "SQLCipher-encrypted SQLite with FTS5 behind SQLAlchemy/Alembic (wrong key refused, plaintext absent, culpa matches Culpa)"
    requirement: PRV-03
    verification:
      - kind: unit
        ref: "backend/tests/test_db_encryption.py#test_wrong_key_cannot_open_the_file"
        status: pass
      - kind: unit
        ref: "backend/tests/test_db_encryption.py#test_fts5_matches_without_diacritics_inside_the_encrypted_file"
        status: pass
    human_judgment: false
  - id: D2
    description: "Notes API: create with client date, 422 on blank body, idempotent client_id, 10,000-char emoji/diacritics round-trip, ordering"
    requirement: CAP-02
    verification:
      - kind: unit
        ref: "backend/tests/test_notes.py (8 tests, 25 passed in the suite)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Typed PT-BR resource split by feature with the i18n guard; tokens.css literal copy"
    requirement: PLT-02
    verification:
      - kind: unit
        ref: "frontend/src/i18n/i18n.test.ts + node scripts/check-i18n.mjs (exit 0)"
        status: pass
      - kind: unit
        ref: "frontend/src/styles/tokens.test.ts#declares the 27 variables"
        status: pass
    human_judgment: false
  - id: D4
    description: "App shell (header + bottom tabs) and Inbox composer → Salvar nota → dated card after reload"
    requirement: PLT-03
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/NoteComposer.test.tsx (2 tests)"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/skeleton.spec.ts (1 passed against the local stack at http://127.0.0.1:8080)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Installable PWA manifest, icons and Workbox service worker that never caches /api"
    requirement: PLT-01
    verification:
      - kind: other
        ref: "npm run build → dist/manifest.webmanifest (standalone, pt-BR) and dist/sw.js with NavigationRoute denylist [/^\\/api\\//] and no runtime caching"
        status: pass
    human_judgment: false
  - id: D6
    description: "Self-contained Docker Compose package (non-root image, 127.0.0.1:8080 only, ./data volume, healthcheck) serving SPA + API from one process"
    requirement: PLT-04
    verification:
      - kind: other
        ref: "docker-compose.yml validated with PyYAML; same uvicorn CMD proven on the host (health 200, /sessions fallback, /api/unknown JSON 404, CSP + no-store headers, RSS ~27 MiB)"
        status: pass
    human_judgment: true
    rationale: "The execution host has no Docker daemon: docker compose build/up, docker image inspect (user app, < 300 MB) and docker stats could not run; they are checked at the owner-approved VPS deploy (plan 01-04, D-10)."

duration: 24min
completed: 2026-12-23
status: complete
---

# Phase 1: Foundation & Text Capture — Plan 01-01 Summary

**Walking Skeleton: FastAPI over an SQLCipher-encrypted SQLite with FTS5 behind a Vite 8 + React 19 PWA with typed PT-BR strings, Sketch 001 Variant D shell and a self-hosted Compose package, proven end to end (note typed → encrypted file → dated card after reload)**

## Performance

- **Duration:** 24 min
- **Started:** 2026-12-23T12:06:11Z
- **Completed:** 2026-12-23T12:30:00Z
- **Tasks:** 3 (Task 1, the D-11 package gate, was approved by the owner before this run)
- **Files modified:** 97 (3864 insertions, excluding lockfiles and icons)

## Accomplishments

- Backend scaffold: pinned uv project (43 packages as approved), `engine_factory` over `sqlite+pysqlcipher` + `module=sqlcipher3`, Alembic `0001_initial` (users, credentials, sessions, notes, `notes_fts` with `unicode61 remove_diacritics 2` + triggers), notes API gated by `current_user`, `/api/health`, security headers, SPA mount — 25 tests green, ruff/mypy clean.
- Frontend scaffold: pinned Vite 8 + React 19 project (no `^`), typed PT-BR resource in six feature files + guard, literal `tokens.css`, shell and basic Inbox ported from Variant D, PWA manifest + Workbox SW (no `/api` caching), generated icons, unit tests, lint/format/typecheck clean, build green.
- Tracer proven on the host with the Dockerfile CMD: `e2e/skeleton.spec.ts` passes (type, save, reload, dated card); `/api/health` → `{"status":"ok","db":"ok"}`, `/sessions` → SPA, `/api/unknown` → JSON 404, CSP + `no-store` present, RSS ~27 MiB.
- Packaging: multi-stage `Dockerfile` (non-root `app`, `npm ci`, `uv sync --frozen --no-dev`), `docker-compose.yml` on `127.0.0.1:${APP_PORT:-8080}:8000` with `./data:/data`, `read_only`, `mem_limit: 512m`, healthcheck; `.env.example` documents `openssl rand -hex 32`; `.planning/config.json` points at `cd frontend && npm test` and `docker compose build`.

## Task Commits

1. **Task 2: Backend scaffold** — `cfe9aec` (feat)
2. **Task 3: Frontend scaffold** — `81c3d58` (feat)
3. **Task 4: Tracer + Compose package + SKELETON/config** — `db04196` (feat)

## Files Created/Modified

- `backend/app/config.py`, `db.py`, `models.py`, `schemas.py`, `main.py`, `security_headers.py`, `spa.py`, `health.py` — settings, engine factory, ORM, schemas, app factory, headers, SPA, health
- `backend/app/auth/dependencies.py` — `current_user` (development stub; plan 01-02 replaces it)
- `backend/app/notes/repository.py`, `service.py`, `router.py` — notes CRUD, idempotent create, router
- `backend/alembic/env.py`, `backend/alembic/versions/0001_initial.py` — migrations through the engine factory
- `backend/tests/*` — encryption, health, notes, SPA, headers (25 tests)
- `frontend/vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html` — tooling
- `frontend/src/i18n/**` — PT-BR strings; `frontend/scripts/check-i18n.mjs` — guard
- `frontend/src/lib/api.ts`, `datetime.ts` — fetch wrapper, pt-BR dates
- `frontend/src/features/shell/*`, `inbox/*`, `sessions/*`, `settings/*`, `auth/*` — shell, Inbox skeleton, placeholders
- `frontend/e2e/local-stack.ts`, `global-setup.ts`, `global-teardown.ts`, `fixtures.ts`, `skeleton.spec.ts` — tracer
- `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.env.example` — Compose package
- `.planning/config.json`, `01-SKELETON.md` — commands and measured numbers

## Decisions Made

- `occurred_at` kept as the client's ISO string with offset and ordered with `julianday()`.
- Migrations run in the app lifespan; a wrong key logs and keeps serving so `/api/health` answers 503 `db: error` (needed by plan 01-05).
- `uv` 0.13.15 (host) generates the lockfile and the Dockerfile copies the same uv version.
- Playwright `E2E_STACK=local` runner (default) starts the Dockerfile CMD on the host; `E2E_STACK=external` targets Compose.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Docker is not available on the execution host**
- **Found during:** Task 4 (tracer)
- **Issue:** no `docker` binary, socket or sudo; `docker compose build/up/inspect/stats` cannot run here.
- **Fix:** wrote the Dockerfile/compose per plan, validated `docker-compose.yml` with PyYAML, and proved the tracer with the identical uvicorn command through `frontend/e2e/local-stack.ts` (Playwright global setup). Image build, `docker image inspect` (user `app`, size) and `docker stats` remain **unverified** until the VPS deploy gate (D-10).
- **Files modified:** frontend/e2e/local-stack.ts, global-setup.ts, global-teardown.ts, playwright.config.ts
- **Verification:** skeleton e2e 1 passed; curl checks on http://127.0.0.1:8080
- **Committed in:** db04196

**2. [Rule 3 - Blocking] uv 0.13.15 instead of 0.14.0**
- **Issue:** the host has uv 0.13.15 and global tool installs are not allowed.
- **Fix:** lockfile generated with 0.13.15; Dockerfile copies `ghcr.io/astral-sh/uv:0.13.15`.
- **Committed in:** cfe9aec, db04196

**3. [Rule 1 - Bug] Prettier lowercased the hex values in `tokens.css`**
- **Fix:** `src/styles/tokens.css` added to `.prettierignore` and restored byte-identical to `themes/default.css` lines 1-34.
- **Committed in:** 81c3d58

**4. [Rule 1 - Bug] `inbox.css` was not imported (unstyled composer)**
- **Fix:** `InboxPage.tsx` imports `./inbox.css`; section `aria-label` removed to disambiguate the textarea locator.
- **Committed in:** db04196

**5. [Rule 2 - Missing] `HEAD /api/health` returned 404**
- **Fix:** added `@router.head("/health")` so `curl -I` shows the headers.
- **Committed in:** db04196

**6. [Rule 3 - Blocking] Tooling fixes to make the approved toolchain work**
- pytest `pythonpath = ["."]` (non-package uv project), Alembic `path_separator = os`, Vitest `@` alias, `vi.fn(async …)` (Vitest 5 has no `asyncMock`), `react-hooks` flat config (`set-state-in-effect` honored in `useNotes`, `rules-of-hooks` off for Playwright fixtures), `@eslint/js` not used (not in the approved list), layout routes render `<Outlet />`.
- **Committed in:** cfe9aec, 81c3d58, db04196

---

**Total deviations:** 6 auto-fixed (2 blocking environment, 2 bugs, 1 missing, 1 tooling group)
**Impact on plan:** Functionally equivalent skeleton; the only unverified items are the Docker image build/size/user and `docker stats`, deferred to the deploy gate.

## Issues Encountered

- The built `manifest.webmanifest` is minified (`"display":"standalone"`, no space), so the plan's literal `grep '"display": "standalone"'` needs the no-space form.
- uvicorn `--forwarded-allow-ips 127.0.0.1` is kept as approved; with Docker's port publishing the proxy may appear as the bridge gateway IP inside the container — to confirm at deploy (the app sets `Secure` from `ENV`, so cookies do not depend on it).

## User Setup Required

None — the local `.env` (development, random keys) was created from `.env.example` and is gitignored. Docker build/inspect must run on a Docker host (VPS deploy gate).

## Next Phase Readiness

- Plans 01-02, 01-03 and 01-04 have every path they edit in place; `npm test` and `uv run pytest` are green; the local stack runner lets every later e2e run without Docker.
- Human check (D-12) still pending: visual fidelity on a real phone.

---
*Phase: 01-foundation-text-capture*
*Completed: 2026-12-23*
