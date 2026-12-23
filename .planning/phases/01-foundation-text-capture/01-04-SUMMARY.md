---
phase: 01-foundation-text-capture
plan: 04
subsystem: infra
tags: [docker, docker-compose, caddy, nginx, self-hosting, env, sqlcipher-key, production-config]

requires:
  - phase: 01-foundation-text-capture/01-01
    provides: "Dockerfile, docker-compose.yml, .dockerignore, .env.example, app/config.py, health endpoint"
  - phase: 01-foundation-text-capture/01-02
    provides: "Secure cookie in production, /api/auth/* endpoints the deploy verification uses"
provides:
  - "Production image and Compose reviewed: non-root app user, npm ci + uv sync --frozen --no-dev, PYTHONDONTWRITEBYTECODE, OCI labels, HEALTHCHECK, 127.0.0.1:${APP_PORT:-8080}:8000, read_only + tmpfs, mem_limit 512m, cpus 1.0, no-new-privileges, json-file logging rotation"
  - "backend/tests/test_production_config.py: APP_ORIGIN must equal https://RP_ID, DB_KEY 64 lowercase hex, SETUP_SECRET not empty, Secure cookies in production only, wrong key → 503 without data"
  - "deploy/Caddyfile.example and deploy/nginx.conf.example proxying only to 127.0.0.1:8080 (X-Forwarded-Proto, HSTS note, no duplicated CSP)"
  - "README: Development, Self-hosting (7 numbered steps), Privacy in this phase, License"
affects: [01-05, 02-voice-capture]

actuals:
  tokens: 6000
  tasks: 2
  commits: 1

tech-stack:
  added: []
  patterns: ["Every self-hosting step in the README is runnable without the proxy; the proxy step is the only one that needs the owner's hostname"]

key-files:
  created:
    - backend/tests/test_production_config.py
    - deploy/Caddyfile.example
    - deploy/nginx.conf.example
  modified:
    - README.md

key-decisions:
  - "D-10 honored: Tasks 1–2 (local packaging and documentation) are complete; Task 3 (VPS deploy approval) is a blocking-human gate and Task 4 (deploy) was NOT started"
  - "Forwarded-header note recorded in the README: with Docker port publishing the proxy may appear as the bridge gateway; secure cookies follow ENV=production and do not depend on it"
  - "No RP_ID/APP_ORIGIN chosen: they are fixed at deploy time with the owner's hostname"

patterns-established:
  - "Production refuses to start unless APP_ORIGIN == https://RP_ID and DB_KEY is 64 hex chars"

requirements-completed: [PLT-04, PRV-03, ACC-01]

coverage:
  - id: D1
    description: "Production image and Compose hardening (non-root, frozen installs, 127.0.0.1 only, read-only rootfs, limits, healthcheck)"
    requirement: PLT-04
    verification:
      - kind: other
        ref: "docker-compose.yml validated with PyYAML; Dockerfile greps (npm ci, uv sync --frozen --no-dev, HEALTHCHECK, USER app); docker compose build / image inspect / docker stats NOT run on this host (no Docker daemon)"
        status: unknown
    human_judgment: true
    rationale: "The execution host has no Docker daemon; the image build, non-root user, size under 300 MB and RSS are verified at the owner-approved deploy (Task 4)."
  - id: D2
    description: "Production config fails fast on unsafe settings; Secure cookies in production"
    requirement: PRV-03
    verification:
      - kind: unit
        ref: "backend/tests/test_production_config.py (15 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Caddy and Nginx examples proxy only to 127.0.0.1:8080 with X-Forwarded-Proto"
    requirement: PLT-04
    verification:
      - kind: other
        ref: "grep checks: reverse_proxy 127.0.0.1:8080, proxy_pass http://127.0.0.1:8080, X-Forwarded-Proto"
        status: pass
    human_judgment: false
  - id: D4
    description: "README self-hosting guide (7 steps), privacy note and license"
    requirement: PLT-04
    verification:
      - kind: other
        ref: "README.md ## Self-hosting, openssl rand -hex 32, docker compose up -d --build, prettier --check"
        status: pass
    human_judgment: false
  - id: D5
    description: "Deploy on the VPS behind HTTPS at the approved hostname with secure cookies and the 1 vCPU budget"
    requirement: PLT-04
    verification: []
    human_judgment: true
    rationale: "Blocked on the D-10 blocking-human checkpoint: the owner must approve the hostname (RP_ID), the directory on the VPS and who runs the deploy. Nothing on the VPS was touched."

duration: 12min
completed: 2026-12-23
status: halted
---

# Phase 1: Foundation & Text Capture — Plan 01-04 Summary

**Self-hosting package ready and documented (hardened image and Compose on 127.0.0.1, production-config refusals tested, Caddy/Nginx examples, README guide) — halted at the D-10 checkpoint before any change on the VPS**

## Performance

- **Duration:** 12 min (Tasks 1–2)
- **Started:** 2026-12-23T14:12:00Z
- **Completed:** 2026-12-23T14:30:00Z (halted)
- **Tasks:** 2 of 4 (Task 3 = blocking-human gate D-10; Task 4 = deploy, not started)
- **Files modified:** 4

## Accomplishments

- 15 new tests prove the production refusals (origin/key/secret), Secure cookies only in production and the 503-without-data behaviour with a wrong key (backend suite: 72 passed).
- Caddy and Nginx examples proxy only to `127.0.0.1:8080`; README `Self-hosting` walks clone → `.env` with generated keys → `docker compose up -d --build` → proxy block → create access → backup → update.
- Nothing on the VPS was changed; no `RP_ID` chosen yet.

## Task Commits

1. **Task 1–2: Production tests, proxy examples, README** — `facd1ca` (feat)

## Files Created/Modified

- `backend/tests/test_production_config.py` — production config refusals
- `deploy/Caddyfile.example`, `deploy/nginx.conf.example` — proxy examples
- `README.md` — Development, Self-hosting, Privacy in this phase, License
- (unchanged from plan 01-01, reviewed) `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.env.example`

## Decisions Made

- Pause exactly at Task 3 as instructed (D-10): deploy only after the owner approves hostname, directory and executor.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Docker not available on the execution host**
- **Issue:** `docker compose config/build/up`, `docker image inspect` and `docker stats` cannot run here.
- **Fix:** compose file validated with PyYAML (structure, limits, ports, logging); Dockerfile verified by review and greps; the same `CMD` was already proven on the host by plans 01-01 to 01-03. Image size, non-root runtime and RSS are checked at deploy time.
- **Committed in:** facd1ca

---

**Total deviations:** 1 auto-fixed (blocking, environmental)
**Impact on plan:** Packaging complete; verification of the image deferred to Task 4.

## Issues Encountered

- Acceptance greps that expect a single-space form (`--forwarded-allow-ips 127.0.0.1`, `"display": "standalone"`) do not match the exec-form `CMD` JSON array or the minified manifest; the behaviour is the intended one.

## User Setup Required

Yes — the D-10 checkpoint (Task 3) needs from the owner:
1. the hostname to use (becomes `RP_ID` and `APP_ORIGIN=https://<RP_ID>`; passkeys are bound to it);
2. the directory on the VPS and confirmation that DNS points to the server;
3. who runs the deploy steps (the agent over SSH with the owner watching, or the owner following the README);
4. whether to deploy now or after the end-of-phase check.

## Next Phase Readiness

- Once approved, Task 4 deploys with exactly those steps and verifies `https://<RP_ID>/api/health`, CSP + HSTS, 403 on a wrong setup secret, `Secure`/`HttpOnly`/`SameSite=lax` cookie and `docker stats` under 200 MiB.

---
*Phase: 01-foundation-text-capture*
*Halted at: 2026-12-23 (D-10 checkpoint, Task 3)*
