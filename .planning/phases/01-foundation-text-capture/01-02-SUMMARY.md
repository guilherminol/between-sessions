---
phase: 01-foundation-text-capture
plan: 02
subsystem: auth
tags: [argon2id, py_webauthn, passkey, webauthn, sessions, cookies, rate-limit, csrf, react-router, testing-library, playwright-cdp]

requires:
  - phase: 01-foundation-text-capture/01-01
    provides: "current_user dependency on every notes route, users/credentials/sessions tables, placeholder auth files, lib/api.ts, i18n module"
provides:
  - "Backend access control: owner bootstrap (SETUP_SECRET + Argon2id), password login with generic errors and a 5/min rate limit, py_webauthn passkey registration/login (platform authenticator, resident key, UV required), opaque server-side sessions in an HttpOnly/SameSite=Lax/Secure cookie, Origin check on mutating methods"
  - "Alembic 0002_webauthn: users.webauthn_user_id + webauthn_challenges (single-use ceremony challenges)"
  - "Auth API: GET /api/auth/status, POST setup/login/logout/password, GET/DELETE credentials, WebAuthn register/authenticate options/verify"
  - "Frontend: LoginPage (setup → optional passkey, password + passkey login), RequireAuth guard (status + auth:unauthorized), SettingsAuthPanel (passkeys, password, Sair / Encerrar todas as sessões with clearLocalData), typed auth API, PT-BR strings"
  - "E2E with the Chromium virtual authenticator (WebAuthn.addVirtualAuthenticator) and axe on the login screens; shared fixtures (resetStack, cdpAuthenticator, loggedInPage)"
affects: [01-03, 01-05, 03-sessions-panel, 05-privacy-controls]

actuals:
  tokens: 18000
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns: ["SessionService is the only writer of the session cookie", "Single-use WebAuthn challenges in a dedicated table behind an opaque HttpOnly cookie", "Error kinds mapped once in the API layer and translated through i18n in the screens", "E2E stack on http://localhost:8080 (WebAuthn needs a domain RP ID) with the venv's uvicorn spawned directly"]

key-files:
  created:
    - backend/app/auth/passwords.py
    - backend/app/auth/sessions.py
    - backend/app/auth/webauthn.py
    - backend/app/auth/rate_limit.py
    - backend/app/auth/origin.py
    - backend/app/auth/router.py
    - backend/alembic/versions/0002_webauthn.py
    - backend/tests/test_auth_password.py
    - backend/tests/test_auth_webauthn.py
    - backend/tests/test_sessions.py
    - backend/tests/test_rate_limit.py
    - frontend/src/features/auth/webauthn.ts
    - frontend/src/features/auth/LoginPage.test.tsx
    - frontend/src/features/auth/RequireAuth.test.tsx
    - frontend/src/features/auth/SettingsAuthPanel.test.tsx
    - frontend/e2e/auth.spec.ts
    - frontend/e2e/a11y-auth.spec.ts
  modified:
    - backend/app/auth/dependencies.py
    - backend/app/main.py
    - backend/app/models.py
    - backend/tests/conftest.py
    - frontend/src/features/auth/LoginPage.tsx
    - frontend/src/features/auth/RequireAuth.tsx
    - frontend/src/features/auth/SettingsAuthPanel.tsx
    - frontend/src/features/auth/api.ts
    - frontend/src/i18n/pt-BR/auth.ts
    - frontend/e2e/fixtures.ts
    - frontend/e2e/local-stack.ts
    - frontend/e2e/skeleton.spec.ts
    - frontend/playwright.config.ts
    - frontend/package.json

key-decisions:
  - "Challenges live in a webauthn_challenges table (token hash + kind + challenge + 5 min expiry) behind an opaque HttpOnly wu_challenge cookie instead of the session row: the authentication ceremony has no session yet"
  - "Login answers 401 `Senha incorreta.` for a wrong password and for a missing owner (dummy Argon2 verify keeps timing flat); 429 + Retry-After after 5 failures per IP with exponential backoff capped at 30 s"
  - "GET /api/auth/status is anonymous and reports setup_required / has_password / has_passkey / authenticated so the login screen knows which buttons to show; no secret or name is exposed"
  - "The CDP command is WebAuthn.addVirtualAuthenticator({ options }) (not addAuthenticator); the stack runs on http://localhost:8080 because Chromium rejects IP-address RP IDs"
  - "Removing the last passkey is allowed (password remains); removing the password is never offered (D-03)"
  - "Logging out from Ajustes clears the local draft and outbox (clearLocalData) so no note text stays on a shared device"

patterns-established:
  - "Every cookie is written by SessionService.set_cookie (HttpOnly, SameSite=Lax, Path=/, Max-Age 30 d, Secure when ENV=production)"
  - "OriginCheckMiddleware refuses cross-origin POST/PUT/PATCH/DELETE (APP_ORIGIN + dev origins in development)"
  - "Auth screens map ApiError status → error kind → i18n copy; alerts use role=alert"
  - "E2E: resetStack() for a fresh database, cdpAuthenticator(page) before passkey ceremonies, loggedInPage(browser) for specs that need a session"

requirements-completed: [ACC-01, PRV-03]

coverage:
  - id: D1
    description: "Owner bootstrap on an empty database (SETUP_SECRET, Argon2id, cookie, disabled afterwards with 409)"
    requirement: ACC-01
    verification:
      - kind: unit
        ref: "backend/tests/test_auth_password.py#test_setup_creates_owner_sets_cookie_and_disables_itself"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/auth.spec.ts (steps 1–3 and 8)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Password login: generic 401, rate limit 5/min with Retry-After, session rotation, cookie flags (Secure in production)"
    requirement: ACC-01
    verification:
      - kind: unit
        ref: "backend/tests/test_auth_password.py, test_rate_limit.py, test_sessions.py"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/auth.spec.ts#five wrong passwords in a minute hit the calm rate limit"
        status: pass
    human_judgment: false
  - id: D3
    description: "Passkey registration and login (platform authenticator, resident key, UV) through the Chromium virtual authenticator"
    requirement: ACC-01
    verification:
      - kind: unit
        ref: "backend/tests/test_auth_webauthn.py (options shape, single-use challenge, settings origin/rp_id, clone detection)"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/auth.spec.ts (steps 5–6: Cadastrar passkey, Sair, Entrar com passkey)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every notes route refuses without a session (401); RequireAuth redirects to /login; Origin check 403"
    requirement: ACC-01
    verification:
      - kind: unit
        ref: "backend/tests/test_rate_limit.py#test_cross_origin_mutation_is_403, test_auth_password.py#test_status_on_empty_database"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/auth.spec.ts (step 7: stranger 401 and redirect)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Login, setup and Ajustes access screens follow the UI-SPEC copy and states and pass axe (WCAG 2.0/2.1 A+AA)"
    requirement: ACC-01
    verification:
      - kind: unit
        ref: "frontend/src/features/auth/*.test.tsx (19 tests)"
        status: pass
      - kind: e2e
        ref: "frontend/e2e/a11y-auth.spec.ts (2 tests, violations = [])"
        status: pass
    human_judgment: false
  - id: D6
    description: "Passkey with the phone biometric (Face ID / fingerprint) and cookie persistence in the installed iOS PWA"
    requirement: ACC-01
    verification: []
    human_judgment: true
    rationale: "A virtual authenticator cannot prove the real platform authenticator UX or iOS cookie persistence (D-12, end-of-phase human check)."

duration: 41min
completed: 2026-12-23
status: complete
---

# Phase 1: Foundation & Text Capture — Plan 01-02 Summary

**Owner-only access: bootstrap with a setup secret, Argon2id password login with generic errors and rate limit, passkey login through py_webauthn (proven with the Chromium virtual authenticator), opaque secure sessions behind every notes route, and a calm login/setup screens plus the Ajustes access panel**

## Performance

- **Duration:** 41 min
- **Started:** 2026-12-23T12:31:30Z
- **Completed:** 2026-12-23T13:12:30Z
- **Tasks:** 3
- **Files modified:** 35

## Accomplishments

- Backend: 52 tests green (27 new) across password, WebAuthn, sessions and rate limit; ruff/mypy clean; Alembic `0002_webauthn` applied through the same engine factory.
- Frontend: 19 new unit tests (34 total), i18n guard clean, lint/format/typecheck clean; `npm test` green end to end (unit → build → 5 e2e incl. a11y).
- E2E proved: setup 403/201/409, wrong-password alert, login, passkey registration + login with the virtual authenticator, logout, stranger 401, HttpOnly cookie unreadable by scripts.

## Task Commits

1. **Task 1: Backend access control** — `3d2378a` (feat)
2. **Task 2: Access screens** — `6ea56c7` (feat)
3. **Task 3: E2E access + a11y** — `9efea08` (test)

## Files Created/Modified

- `backend/app/auth/passwords.py`, `sessions.py`, `webauthn.py`, `rate_limit.py`, `origin.py`, `router.py` — Argon2id, sessions, ceremonies, throttle, CSRF, endpoints
- `backend/app/auth/dependencies.py` — real `current_user` (cookie → session → user), `optional_user`
- `backend/app/models.py`, `backend/alembic/versions/0002_webauthn.py` — `webauthn_user_id`, `webauthn_challenges`
- `backend/tests/test_auth_password.py`, `test_auth_webauthn.py`, `test_sessions.py`, `test_rate_limit.py` — 27 tests
- `frontend/src/features/auth/LoginPage.tsx`, `RequireAuth.tsx`, `SettingsAuthPanel.tsx`, `api.ts`, `webauthn.ts`, `auth.css` — screens and API
- `frontend/src/i18n/pt-BR/auth.ts` — all access copy from the Copywriting Contract
- `frontend/e2e/fixtures.ts`, `local-stack.ts`, `auth.spec.ts`, `a11y-auth.spec.ts` — fixtures and specs

## Decisions Made

- Single-use WebAuthn challenges in their own table behind an opaque short-lived cookie (the authentication ceremony has no session row).
- `GET /api/auth/status` is anonymous (drives which login buttons exist); error responses stay generic.
- E2E base URL `http://localhost:8080` (WebAuthn needs a domain RP ID); CDP command `WebAuthn.addVirtualAuthenticator`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] WebAuthn challenge storage**
- **Found during:** Task 1
- **Issue:** the plan stored challenges on the session row, but the authentication ceremony happens before any session exists.
- **Fix:** `webauthn_challenges` table (token hash, kind, challenge, 5 min expiry) + HttpOnly `wu_challenge` cookie; single use, deleted on verify.
- **Files modified:** backend/app/models.py, alembic/versions/0002_webauthn.py, app/auth/router.py
- **Verification:** test_auth_webauthn.py#test_challenge_is_single_use
- **Committed in:** 3d2378a

**2. [Rule 1 - Bug] Challenge mismatch in the first implementation**
- **Issue:** the row stored random bytes instead of the ceremony's challenge → every verify failed (caught by the e2e, not by the unit tests that mock the library).
- **Fix:** `_issue_challenge` now receives the challenge from py_webauthn; a warning-level log names the library error (no secrets).
- **Committed in:** 9efea08

**3. [Rule 3 - Blocking] CDP and RP ID facts differ from the research notes**
- **Issue:** `WebAuthn.addAuthenticator` does not exist (it is `WebAuthn.addVirtualAuthenticator` with `{ options }`), and Chromium rejects RP ID `127.0.0.1` ("invalid domain").
- **Fix:** fixtures use the real command (confirmed against the protocol's WebAuthn.pdl); default base URL `http://localhost:8080` in Playwright and the local stack; server still binds 127.0.0.1:8080.
- **Committed in:** 9efea08

**4. [Rule 1 - Bug] E2E stability**
- **Fix:** local stack spawns the venv's uvicorn directly (no `uv run` wrapper) and waits for the old process to exit before restarting; `loggedInPage()` resets the stack; rate-limit test clears the setup cookie.
- **Committed in:** 9efea08

**5. [Rule 3 - Blocking] `set-state-in-effect` (react-hooks 7) and 429 header loss**
- **Fix:** status/credentials loading uses promise callbacks; `Retry-After` returned via `JSONResponse` (an `HTTPException` drops injected headers); `Sair` lives in Ajustes (spec corrected); `test:a11y` lists only existing specs until plan 01-03 adds `a11y-shell`.
- **Committed in:** 6ea56c7, 9efea08

---

**Total deviations:** 5 auto-fixed (1 missing critical, 2 bugs, 2 blocking)
**Impact on plan:** No scope creep; the plan's acceptance greps for `WebAuthn.addAuthenticator` are replaced by the real command name.

## Issues Encountered

- The built SPA must be rebuilt (`npm run build`) before running Playwright directly — `npm test` does this; a stale `dist` shows old screens.

## User Setup Required

None — `SETUP_SECRET` already documented in `.env.example`.

## Next Phase Readiness

- Notes routes are private by default; plan 01-03's offline capture and plan 01-05's combined flow can build on `loggedInPage()` and `resetStack()`.
- Human check pending (D-12): Face ID on the owner's iPhone and cookie persistence in the installed PWA.

---
*Phase: 01-foundation-text-capture*
*Completed: 2026-12-23*
