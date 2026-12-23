# Walking Skeleton — Between Sessions (Entre Sessões)

**Phase:** 1
**Generated:** 2026-12-23

## Capability Proven End-to-End

A patient opening the app in a phone browser can type a thought in the Inbox, tap "Salvar nota", and find it saved as a dated note after reloading — served by one uvicorn process (API + built SPA) backed by a SQLCipher-encrypted SQLite file, started with `docker compose up`.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework (frontend) | React 19.3 + Vite 8.4 (TypeScript 6.0, strict), React Router 7 | Owner-approved stack; Vite 8 satisfies `@vitejs/plugin-react` 6.4 and `vitest` 5.1 peers |
| Framework (backend) | FastAPI 0.168 + uvicorn 0.58 (Python 3.12) | Owner-approved; one ASGI process fits the 1 vCPU VPS |
| Data layer | SQLite encrypted by SQLCipher via the self-contained `sqlcipher3` 0.7 wheel, accessed through SQLAlchemy 2.1 `sqlite+pysqlcipher` (`module=sqlcipher3`) + Alembic | One encrypted file on the volume, FTS5 inside, no extra service (D-01, D-15) |
| Auth | Passkey-first (py_webauthn 3 + `@simplewebauthn/browser` 14) with Argon2id backup password; opaque server-side session in an `HttpOnly`/`Secure`/`SameSite=Lax` cookie | Biometric login on the phone with a calm in-app screen (D-02, D-03); revocable sessions without a second secret |
| Key management | `DB_KEY` (64 hex) only in the Compose `.env`; `.env.example` committed | Data survives a password change (D-04); nothing secret in git |
| Offline model | Draft + FIFO outbox in IndexedDB (`idb` 8), idempotent `client_id`, client `occurred_at` | Instant capture with no form; nothing lost offline (D-05) |
| Service worker | Workbox via `vite-plugin-pwa` 2, `autoUpdate`, precache static assets only, `/api/` excluded from navigation fallback | Installable PWA (D-08) without caching private notes (Pitfall 5) |
| Styling | Plain CSS over `themes/default.css` tokens, per-feature stylesheets; no utility framework | The approved sketches are plain CSS; 1:1 port of Variant D (D-06) |
| Strings | Typed PT-BR resource split by feature (`src/i18n/pt-BR/*.ts`) + guard script | Future i18n without touching components (D-07) |
| Deployment target | Multi-stage image (`node:24-alpine` → `python:3.12-slim-bookworm`, non-root), `docker-compose.yml` bound to `127.0.0.1:8080`, volume `./data`, behind the existing TLS reverse proxy | Self-hosted on the VPS behind Caddy (D-09); examples in `deploy/` |
| Directory layout | Monorepo: `backend/app/{auth,notes}`, `frontend/src/{app,features/<feature>,lib,i18n,styles}`, `deploy/`, `.planning/` | Feature folders keep parallel plans on disjoint files; planning stays tracked |

## Stack Touched in Phase 1

Proven on 2026-12-23 (plan 01-01). The execution host has no Docker daemon, so the
tracer ran the same uvicorn command as the Dockerfile `CMD` directly on the host
(`frontend/e2e/local-stack.ts`); the Compose build itself is verified at deploy time.

- [x] Project scaffold (framework, build, lint, test runner) — `backend/` (uv 0.13.15 lock, pytest 9.2, ruff 0.17.8, mypy 2.5) and `frontend/` (Vite 8.4.5, Vitest 5.1.2, Playwright 1.66.1 with Chromium 1260, ESLint 10.17, Prettier 3.10)
- [x] Routing — at least one real route — `/` (Inbox), `/login`, `/sessions`, `/settings` in React Router 7.18; `/sessions` served by the SPA fallback on hard reload
- [x] Database — at least one real read AND one real write — `POST /api/notes` → 201 and `GET /api/notes` on the SQLCipher 4.22.0 file (cipher_version `4.22.0 community`), FTS5 table and triggers from Alembic `0001_initial`; wrong key → `file is not a database`, `/api/health` → 503 `db: error`
- [x] UI — at least one interactive element wired to the API — the Inbox composer → `Salvar nota` → dated card (`e2e/skeleton.spec.ts`: 1 passed)
- [x] Deployment — documented local full-stack run command — `docker compose up` on `http://127.0.0.1:8080` (Dockerfile + compose written and YAML-validated; image build/inspect pending a Docker host)

### Measured on the execution host (2026-12-23)

| Metric | Value | How |
|---|---|---|
| Backend unit tests | 25 passed (`uv run pytest -q`, 9.7 s) | pytest 9.2.0 |
| Frontend unit tests | 15 passed (`npm run test:unit`) | Vitest 5.1.2 |
| Stack RSS at idle | ~27 MiB (uvicorn process, after health + notes + SPA requests) | `/proc/<pid>/status` VmRSS (stand-in for `docker stats`) |
| Frontend bundle | 410 kB JS (127 kB gzip) + 4.7 kB CSS; Workbox precache 16 entries / 436 KiB | `npm run build` |
| Docker image size / user | not measurable here (no Docker daemon) — `docker image inspect` at deploy | — |

## Out of Scope (Deferred to Later Slices)

- Voice recording and transcription (Phase 2) — the voice button exists disabled
- Agenda states, timeline, connections, post-session (Phase 3) — `status` is stored with the default `para levar`; Sessões shows a preview
- Organizer AI and reflective questions (Phase 4)
- Export, deletion, provider transparency, consent, share links (Phase 5)
- `local-privacy` Compose profile, extra languages, therapist accounts (v2)
- E-mail-based recovery, multiple users, push notifications (not planned)

## Subsequent Slice Plan

Each later phase adds one vertical slice on top of this skeleton without altering its architectural decisions:

- Phase 2: Voice capture — recorder with IndexedDB chunks, `STTProvider` (Groq default), review bottom sheet, audio discard
- Phase 3: Sessions panel — agenda triage, timeline, connections, tags, post-session flow (uses the FTS5 table)
- Phase 4: Contained AI — organizer and reflective questions behind a provider boundary configured like `STTProvider`
- Phase 5: Selective sharing and privacy controls — temporary links, export, deletion, transparency, consent
