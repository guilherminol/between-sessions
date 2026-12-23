---
phase: "01"
slug: "foundation-text-capture"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-23"
---

# Phase 01 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `01-RESEARCH.md` (Validation Architecture) and plans `01-01`…`01-05`. Backend commands run from `backend/` with `uv run …`; frontend commands run from `frontend/` after `source /data/OpenBot/Shared/dev-gsd/env.sh >/dev/null 2>&1` (Node 24 isolated).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Backend: pytest 9.2.0 + httpx `TestClient` (+ ruff 0.17.8, mypy 2.5.0) · Frontend: Vitest 5.1.2 (jsdom 31.3.0, fake-indexeddb 6.2.9, Testing Library 16.3.3) · E2E: Playwright 1.66.1 (Chromium, CDP virtual authenticator) + @axe-core/playwright 4.14.1 · guard script `frontend/scripts/check-i18n.mjs` |
| **Config file** | none — Wave 0 (`backend/pyproject.toml`, `backend/tests/conftest.py`, `frontend/vitest.config.ts`, `frontend/src/test/setup.ts`, `frontend/playwright.config.ts` created in plan 01-01) |
| **Quick run command** | Backend: `cd backend && uv run pytest tests/<file>.py -q` · Frontend: `cd frontend && npm run test:unit -- <file>` |
| **Full suite command** | Backend: `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` · Frontend: `cd frontend && npm test` (= `test:unit` → `build` → `test:e2e` → `test:a11y`) |
| **Estimated runtime** | Unit < 30 s per side; full suite ~3–4 min (backend ~20 s, frontend build ~30 s, e2e ~90 s with the virtual authenticator) |

---

## Sampling Rate

- **After every task commit:** the quick command of the side touched (`uv run pytest tests/<file>.py -q` or `npm run test:unit -- <file>`), < 30 s
- **After every plan wave:** both full suites; after Wave 2 also `docker compose config -q && docker compose build`
- **Before `/gsd-verify-work`:** `docker compose up -d` + `E2E_BASE_URL=http://127.0.0.1:8080 npm run test:e2e` green, then the human end-of-phase check on a real phone (D-12)
- **Max feedback latency:** 30 seconds per task; 4 minutes per wave

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | — (package gate, D-11) | T-01-01, T-01-SC | install only the approved pinned list | checkpoint humano `blocking-human` | — | — | ⬜ pending |
| 01-01-02 | 01 | 1 | PRV-03, CAP-02 | T-01-04, T-01-05 | encrypted DB with env key; wrong key fails; FTS5 inside; validation | unit | `cd backend && uv run pytest tests/test_db_encryption.py tests/test_notes.py tests/test_health.py -q` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-01-03 | 01 | 1 | PLT-01, PLT-02, PLT-03 | T-01-07 | i18n guard; tokens literal; manifest present; no API caching | unit + script | `cd frontend && npm run test:unit -- src/i18n src/styles src/lib && node scripts/check-i18n.mjs` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-01-04 | 01 | 1 | CAP-02, PLT-04, PRV-03 | T-01-06, T-01-07 | compose binds 127.0.0.1; SPA fallback not for /api; security headers | CLI + e2e | `docker compose config -q && docker compose build && docker compose up -d && curl -fsS http://127.0.0.1:8080/api/health` · `cd frontend && npm run test:e2e -- e2e/skeleton.spec.ts` | ❌ W0 | ⬜ pending |
| 01-02-01 | 02 | 2 | ACC-01, PRV-03 | T-01-01, T-01-02, T-01-03 | Argon2id; HttpOnly/Secure/Lax cookie; bootstrap disabled after owner; rate limit; 401 elsewhere | unit | `cd backend && uv run pytest tests/test_auth_password.py tests/test_auth_webauthn.py tests/test_sessions.py -q` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-02-02 | 02 | 2 | ACC-01 | T-01-02 | login/setup screens; 401 → /login; passkey panel | unit | `cd frontend && npm run test:unit -- src/features/auth && node scripts/check-i18n.mjs` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-02-03 | 02 | 2 | ACC-01 | T-01-02 | real ceremonies via CDP virtual authenticator; a11y on login | e2e + a11y | `cd frontend && npm run test:e2e -- e2e/auth.spec.ts e2e/a11y-auth.spec.ts` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-03-01 | 03 | 2 | PLT-03, PLT-02 | — | shell per Sketch 001 D; no hard-coded strings | unit + a11y | `cd frontend && npm run test:unit -- src/features/shell src/features/inbox src/features/sessions src/features/settings && node scripts/check-i18n.mjs` · `npm run test:e2e -- e2e/a11y-shell.spec.ts` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-03-02 | 03 | 2 | CAP-02 | T-01-08 | FIFO flush with mutex; idempotent `client_id`; client date kept | unit + e2e | `cd frontend && npm run test:unit -- src/features/inbox/queue src/features/inbox/draft` · `cd backend && uv run pytest tests/test_notes_idempotency.py -q` · `npm run test:e2e -- e2e/capture.spec.ts` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-03-03 | 03 | 2 | PLT-01 | T-01-07 | manifest + SW; `/api/` not cached; iOS meta | e2e | `cd frontend && npm run test:e2e -- e2e/pwa.spec.ts` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-04-01 | 04 | 2 | PLT-04, PRV-03 | T-01-04, T-01-06 | non-root image; key only in `.env`; `127.0.0.1` only; healthcheck; CSP | CLI + unit | `docker compose config -q && docker compose build && docker image inspect between-sessions:local --format '{{.Config.User}}'` · `cd backend && uv run pytest tests/test_security_headers.py -q` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-04-02 | 04 | 2 | PLT-04 | T-01-06 | proxy examples forward to 127.0.0.1:8080 only; README self-hosting steps | unit + CLI | `cd backend && uv run pytest tests/test_spa.py -q` · `grep -n "127.0.0.1:8080" deploy/Caddyfile.example deploy/nginx.conf.example` | ❌ W0 (criado na tarefa) | ⬜ pending |
| 01-04-03 | 04 | 2 | PLT-04 (D-10) | — | owner approval before touching the VPS | checkpoint humano `blocking-human` | — | — | ⬜ pending |
| 01-04-04 | 04 | 2 | PLT-04, PRV-03 | T-01-06 | HTTPS reachable; secure cookie in production | CLI externa | `curl -fsS https://<RP_ID>/api/health` · `curl -sI -X POST https://<RP_ID>/api/auth/login … | grep -i 'set-cookie: session=.*Secure.*HttpOnly.*SameSite=lax'` | — | ⬜ pending |
| 01-05-01 | 05 | 3 | CAP-02, PLT-01, ACC-01, PRV-03 | — | both full suites green on the Compose stack | full suite | `cd backend && uv run pytest -q && uv run ruff check app tests && uv run mypy app` · `cd frontend && npm test` | ✅ (Wave 0 + plans 02–04) | ⬜ pending |
| 01-05-02 | 05 | 3 | ACC-01, PLT-01, CAP-02 (D-12) | — | install, passkey, offline→sync on a real phone | checkpoint humano `human-verify` (fim de fase) | — | — | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Created in plan 01-01 (Tasks 2–4) — nothing else may reference a test file before it exists:

- [ ] `backend/pyproject.toml` (pinned deps, `[tool.pytest.ini_options]`, ruff, mypy) + `uv.lock`
- [ ] `backend/tests/conftest.py` — app fixture on a temp encrypted DB with a test key, `TestClient`
- [ ] `backend/tests/test_db_encryption.py`, `test_health.py`, `test_notes.py` — PRV-03, CAP-02
- [ ] `frontend/package.json` (scripts `test`, `test:unit`, `test:e2e`, `test:a11y`, `lint`, `format:check`, `typecheck`, `check:i18n`) + `package-lock.json`
- [ ] `frontend/vitest.config.ts` + `frontend/src/test/setup.ts` (jsdom, jest-dom, `fake-indexeddb/auto`)
- [ ] `frontend/playwright.config.ts` (`baseURL` from `E2E_BASE_URL`, default `http://127.0.0.1:8080`) + `npx playwright install chromium`
- [ ] `frontend/scripts/check-i18n.mjs` — PLT-02 guard
- [ ] `frontend/e2e/skeleton.spec.ts` — tracer smoke (type → save → reload → dated note)
- [ ] `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore` — stack for e2e (`127.0.0.1:8080`)
- [ ] `.planning/config.json` — `workflow.test_command` = `cd frontend && npm test`, `workflow.build_command` = `docker compose build`

Created in later plans (tests of the task itself, no MISSING sentinel):

- [ ] `backend/tests/test_auth_password.py`, `test_auth_webauthn.py`, `test_sessions.py` — plan 01-02 (ACC-01)
- [ ] `frontend/src/features/auth/*.test.tsx`, `frontend/e2e/auth.spec.ts`, `e2e/a11y-auth.spec.ts` — plan 01-02
- [ ] `frontend/src/features/{shell,inbox,sessions,settings}/*.test.tsx`, `src/features/inbox/{queue,draft}.test.ts`, `backend/tests/test_notes_idempotency.py`, `frontend/e2e/{capture,pwa,a11y-shell}.spec.ts` — plan 01-03
- [ ] `backend/tests/test_security_headers.py`, `test_spa.py` — plan 01-04

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Passkey with the phone biometric (Face ID / fingerprint) | ACC-01, D-12 | Headless Chromium uses a virtual authenticator; real platform authenticators need a device | On the iPhone: Add to Home Screen → open → register passkey → log out → "Entrar com passkey" → biometric prompt |
| PWA install and full-screen on iOS and Android | PLT-01, D-12 | Installability prompts and standalone mode are OS UI | "Add to Home Screen" creates an app icon; it opens full-screen without the URL bar |
| Offline capture and sync on a real phone | CAP-02, D-12 | Airplane mode + cellular reconnect cannot be simulated faithfully | Airplane mode → write a note → "no celular" mark → back online → "sincronizado" and the note persists after reload |
| Visual fidelity to Sketch 001 Variant D (warm paper, serif titles, Castanho buttons, calm spacing) | PLT-03 | jsdom/axe cannot judge aesthetics | Compare Inbox, Sessões and Ajustes at 390×844 with `.planning/sketches/001-direcao-visual-e-layout/index.html` (Variant D) |
| Session persists in the installed iOS PWA | ACC-01 | iOS may isolate cookies per installed web app | Log in inside the installed app, close it for an hour, reopen → still logged in |
| HTTPS, proxy and deploy on the VPS | PLT-04, D-10 | Production infrastructure owned by the owner | Owner-approved steps in plan 01-04 Task 3; verify `https://<RP_ID>/api/health` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30 s per task
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
