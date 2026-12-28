---
phase: 05-selective-sharing-privacy
plan: 04
wave: 2
depends_on: [05-01]
requirements: [SHR-03, SHR-04, ACC-02]
autonomous: true
subsystem: api
tags: [fastapi, server-rendered-html, html-escape, prefers-color-scheme, rate-limit, logging-filter, uvicorn, pytest, tdd, sharing, lgpd]

requires:
  - phase: 05-selective-sharing-privacy/05-01
    provides: "share.service.resolve / consume (the state machine and the guarded single-use UPDATE), ShareDocument (the frozen snapshot), settings.share_rate_limit_per_minute / share_base_url, the /s/{token} url shape, the public-router slot marked in main.py"
  - phase: 01-foundation-text-capture/01-02
    provides: "auth.rate_limit.RateLimiter (in-memory, exponential backoff), auth.origin.OriginCheckMiddleware (403 on cross-site mutating requests), security_headers (CSP with form-action 'self', Referrer-Policy, X-Frame-Options), spa.SPAStaticFiles, the client / raw_engine / settings fixtures and the _fresh_login_limiter autouse fixture"
provides:
  - "app.share.pages: _layout, PAGE_CSS (both token sets of tokens.css under prefers-color-scheme), PUBLIC_HEADERS, gate_page(label, token, mode, *, created_at), open_page(document, footer), open_footer(mode, expires_at), expired_page, consumed_page, revoked_page, invalid_page — html.escape on every value, no script, no external resource"
  - "app.share.public_router.router (prefix /s, no current_user): GET /s/{token} (gate or state page, 404 invalid), POST /s/{token}/open (reveals the snapshot, consumes a single_use link exactly once), GET /s/{path:path} (invalid page 404) — every answer text/html; charset=utf-8 with Cache-Control: no-store and X-Robots-Tag: noindex, nofollow; log lines share_opened / share_refused with ids and counts only"
  - "app.share.rate_limit: public_limiter, check_public_rate_limit(request, limiter=None) — 30 requests / minute / client IP (SHARE_RATE_LIMIT_PER_MINUTE), 429 {\"detail\": \"too_many_requests\"} with Retry-After"
  - "app.share.logging_filter: RedactShareTokenFilter, install_access_log_filter() (idempotent) — /s/<token> becomes /s/[redacted] on uvicorn.access; app.main installs it at import"
  - "app.spa.SPAStaticFiles: no index.html fallback under s/ (JSON 404 like api/); app.main includes the public router before mount_spa"
  - "docker-compose.yml: PUBLIC_BASE_URL (${PUBLIC_BASE_URL:-}) and SHARE_RATE_LIMIT_PER_MINUTE (${SHARE_RATE_LIMIT_PER_MINUTE:-30}) passthrough"
  - "backend/tests/test_share_public.py (25 test items: 12 page rows, 9 route rows, 4 rate-limit rows), backend/tests/test_share_logging.py (7 rows), test_spa.py (+2 rows), conftest.py autouse _fresh_public_limiter"
affects: [05-selective-sharing-privacy/05-06, 05-selective-sharing-privacy/05-07, 05-selective-sharing-privacy/05-08]
actuals:
  tokens: 15551   # chars/4 over the files actually changed (6 new files + added/removed lines of the 5 modified ones)
  tasks: 4
  commits: 0      # by design: the orchestrator commits after the wave (hard override 1)

tech-stack:
  added: []
  patterns:
    - "Server-rendered HTML from Python string templates + html.escape over one _layout(): the only unauthenticated page, no Jinja2, no JavaScript, no external resource, both token sets embedded under prefers-color-scheme"
    - "Human-click gate: GET answers metadata only (a link preview only ever GETs); the snapshot is parsed and rendered exclusively inside the POST handler after the consume guard"
    - "Public answer = Response(media_type='text/html; charset=utf-8', headers=PUBLIC_HEADERS) through one _answer(builder, status) helper; the middleware's /api no-store scope and the CSP are untouched"
    - "Namespace ownership: the public router is included before mount_spa, its catch-all answers /s/* for GET, and SPAStaticFiles refuses the fallback under s/ as defence in depth"
    - "Rate limit as the first statement of a public route: every request counts (successes too), keyed by request.client.host, refusal is a 429 JSON that still carries the public headers"
    - "Secret-in-path redaction: a logging.Filter on uvicorn.access that rewrites record.args when it has the five-arg access shape, installed once at import of app.main"

key-files:
  created:
    - backend/app/share/pages.py
    - backend/app/share/public_router.py
    - backend/app/share/rate_limit.py
    - backend/app/share/logging_filter.py
    - backend/tests/test_share_public.py
    - backend/tests/test_share_logging.py
  modified:
    - backend/app/main.py
    - backend/app/spa.py
    - backend/tests/conftest.py
    - backend/tests/test_spa.py
    - docker-compose.yml

key-decisions:
  - "The expiry in the open footer is printed as a UTC instant with the label ('27 de dez. às 22:41 (UTC)'): the server cannot know the therapist's time zone and the page carries no script to convert it, so it is labelled instead of guessed"
  - "Expired / consumed / revoked answer 200 (a calm page, the plan's 'a second POST → 200'); only an unknown or malformed link is 404 — in-app browsers render every state instead of an error sheet"
  - "The 429 of the limiter is JSON {\"detail\": \"too_many_requests\"} as the plan states, with Retry-After and the two public headers (every public answer is uncached and never indexed)"
  - "The limiter follows get_settings() lazily and syncs max_attempts on each call, so SHARE_RATE_LIMIT_PER_MINUTE is honoured without an import-time environment; the key is request.client.host (uvicorn's --proxy-headers resolves the real IP behind the local proxy), never a header read in the app"
  - "share_refused is logged for a known link in a non-active state (id and reason only); an unknown token logs nothing — no row, and logging it would be a flood vector"
  - "The pages use bare markup (<h1>, <form method=\"post\" action=…>, <button type=\"submit\">) with structural CSS selectors, which is what the plan's literal test strings prescribe"
  - "The token's date on the gate eyebrow comes from share.created_at (UTC calendar date, the same date the snapshot's subtitle carries) so the GET never parses the snapshot"

patterns-established:
  - "Nothing sensitive in a GET: the gate is built from the row's metadata only; a test asserts the absence of every seeded note body, title and the opening note on the raw HTML and in og:description"
  - "Frozen on the public side: test_open_page_shows_snapshot_after_note_deleted edits and deletes notes through the owner's API after creating a link and still reads the original bodies from share.snapshot"
  - "Exactly-once under concurrency: two TestClients in two threads POST /open at a barrier; exactly one open page and one consumed page"

requirements-completed: [SHR-03, SHR-04, ACC-02]
files_modified:
  - backend/app/share/pages.py
  - backend/app/share/public_router.py
  - backend/app/share/rate_limit.py
  - backend/app/share/logging_filter.py
  - backend/app/main.py
  - backend/app/spa.py
  - docker-compose.yml
  - backend/tests/test_share_public.py
  - backend/tests/test_share_logging.py
  - backend/tests/conftest.py
  - backend/tests/test_spa.py
  - .planning/phases/05-selective-sharing-privacy/05-04-SUMMARY.md

coverage:
  - id: D1
    description: "The five page builders over one accessible layout: escaped, token-faithful (both tokens.css sets under prefers-color-scheme), script-free, resource-free, neutral gate with a real form, PUBLIC_HEADERS"
    requirement: ACC-02
    verification:
      - kind: unit
        ref: "backend/tests/test_share_public.py#test_gate_page_is_a_script_free_neutral_card, #test_gate_page_names_the_label_and_adapts_the_copy_to_a_temporary_link, #test_gate_page_escapes_every_interpolated_value, #test_gate_page_og_description_is_the_neutral_sentence, #test_open_page_renders_the_whole_snapshot_and_the_footer, #test_open_page_escapes_and_skips_what_is_absent, #test_state_pages_render_their_sentence_and_never_a_note[expired|consumed|revoked|invalid], #test_page_headers_constant, #test_page_css_embeds_both_token_sets_under_the_color_scheme_queries (12 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The public router: GET /s/{token} gates without a note, POST /s/{token}/open reveals the frozen snapshot and consumes a single-use link exactly once (also under two concurrent opens), hours24 opens until expiry, revoked / expired / invalid pages, the public headers, the Origin check, /s/ never the SPA"
    requirement: SHR-03
    verification:
      - kind: integration
        ref: "backend/tests/test_share_public.py#test_get_answers_the_neutral_gate_with_the_public_headers, #test_post_open_reveals_the_snapshot_and_consumes_a_single_use_link_once, #test_hours24_link_opens_until_it_expires_and_the_get_still_gates, #test_revoked_link_is_refused_on_get_and_post, #test_expired_link_is_refused_on_get_and_post, #test_open_page_shows_snapshot_after_note_deleted, #test_unknown_or_malformed_links_answer_the_invalid_page, #test_cross_site_open_is_refused_by_the_origin_check_and_consumes_nothing, #test_two_concurrent_opens_of_a_single_use_link_yield_one_open_and_one_consumed (9 tests)"
        status: pass
      - kind: integration
        ref: "backend/tests/test_spa.py#test_share_paths_never_receive_the_spa, #test_spa_fallback_refuses_paths_under_share (with a built dist)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Per-IP rate limit of the public routes: 30 requests / minute then 429 too_many_requests with Retry-After, GET and POST on one budget, per client IP, SHARE_RATE_LIMIT_PER_MINUTE honoured"
    requirement: ACC-02
    verification:
      - kind: integration
        ref: "backend/tests/test_share_public.py#test_public_routes_are_rate_limited, #test_public_post_open_counts_towards_the_same_budget, #test_public_rate_limit_is_per_client_ip, #test_public_rate_limit_follows_the_configured_budget (4 tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Access-log redaction: /s/<token> becomes /s/[redacted] on uvicorn.access (suffix and other lines untouched), install idempotent, installed by app.main at import, no token or note text in any log"
    requirement: ACC-02
    verification:
      - kind: unit
        ref: "backend/tests/test_share_logging.py#test_access_log_line_redacts_the_share_token, #test_access_log_filter_keeps_the_rest_of_the_line_and_other_paths, #test_access_log_filter_leaves_records_it_does_not_shape_check_alone, #test_installed_filter_redacts_what_caplog_sees_from_the_access_logger, #test_install_access_log_filter_is_idempotent, #test_app_main_installs_the_filter_at_import, #test_a_share_request_never_reaches_the_log_with_its_token (7 tests)"
        status: pass
    human_judgment: false
  - id: D5
    description: "docker-compose.yml passes PUBLIC_BASE_URL (empty = APP_ORIGIN) and SHARE_RATE_LIMIT_PER_MINUTE (default 30) from .env"
    requirement: SHR-03
    verification:
      - kind: other
        ref: "grep -n 'PUBLIC_BASE_URL\\|SHARE_RATE_LIMIT_PER_MINUTE' docker-compose.yml → 2 lines (the passthrough with the explanatory comment)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Plan-level verification: full backend suite, ruff check, ruff format --check, mypy app, alembic heads"
    verification:
      - kind: other
        ref: "cd backend && .venv/bin/pytest -q (run exactly as written, twice, both to completion): exit 1 on ONE row outside this plan's files — tests/test_shares.py::test_privacy_scaffold_answers_404_not_500, plan 05-01's pin of the empty privacy scaffold against sibling plan 05-05's delivered routes (05-05 reports the same row); every other test passed"
        status: fail
      - kind: other
        ref: "cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads → All checks passed! · 103 files already formatted · Success: no issues found in 67 source files · 0007_shares (head)"
        status: pass
    human_judgment: true
    rationale: "The binding full-suite gate is red only on a pre-existing assertion in tests/test_shares.py (outside <files_boundary>, not modified per hard override 2) that necessarily fails once plan 05-05 fills the privacy scaffold; this plan's 34 new tests and every pre-existing row not owned by 05-05 are green. The orchestrator applies 05-05's proposed one-line resolution (or deletes the row) and re-runs."

duration: 60min
completed: 2026-12-26
status: complete
---

# Phase 5: Selective Sharing & Privacy Controls — Plan 05-04 (public therapist page) Summary

**The therapist's public page served by the backend as script-free server-rendered HTML over one accessible layout that follows the system appearance: a neutral `GET /s/{token}` gate (no note, a real `<form method="post">`), the human-click `POST /s/{token}/open` that reveals the frozen snapshot and consumes a `single_use` link exactly once, expired / consumed / revoked / invalid pages, a 30/min per-IP budget, `/s/` kept out of the SPA, the token redacted from the uvicorn access log, and the two compose env keys.**

## Performance

- **Duration:** ≈ 60 min (two full-suite runs of ~8 min each included; about 1 min lost to one SIGTERM'd `mypy` and its retry)
- **Started:** 2026-12-26T21:22:41Z
- **Completed:** 2026-12-26T22:20Z
- **Tasks:** 4
- **Files modified:** 12 (6 created incl. two test files, 5 modified + this SUMMARY)

## Accomplishments

- `app/share/pages.py`: `_layout(title, body, *, description)` (charset, viewport, `robots`, `color-scheme`, `og:title` / neutral `og:description`, the embedded `PAGE_CSS`, one `<main class="pub">`), the `.pub*` rules of Sketch 009 with the 19 `--color-*` tokens of `tokens.css` under `@media (prefers-color-scheme: light)` and `(dark)` (the test reads `tokens.css` and asserts each value in its block), `gate_page`, `open_page` (+ `_note`, `open_footer`), `expired_page`, `consumed_page`, `revoked_page`, `invalid_page`, `PUBLIC_HEADERS`. Every interpolated value goes through `html.escape`; `grep -c "<script" pages.py` → 0.
- `app/share/public_router.py`: `GET /s/{token}` (limiter → `resolve` → gate / state page / 404), `POST /s/{token}/open` (limiter → `resolve` → `consume` for `single_use` → `ShareDocument.model_validate_json(share.snapshot)` → `open_page`), `GET /s/{path:path}` → invalid page 404; `_answer(builder, status)` and `_openable(db, token)` helpers; no `current_user`, no cookie; log lines `share_opened id=… mode=… notes=…` and `share_refused id=… reason=…`.
- `app/share/rate_limit.py`: `public_limiter` (`RateLimiter(30, 60)`), `check_public_rate_limit(request)` → 429 `{"detail": "too_many_requests"}` + `Retry-After` + the public headers; the first statement of both routes.
- `app/share/logging_filter.py`: `RedactShareTokenFilter` (`TOKEN_PATH = ^/s/[^/\s?]+`, rewrites `record.args` only for the five-arg access shape) and the idempotent `install_access_log_filter()`; `main.py` calls it at import, right after the logger setup.
- `app/spa.py`: the mount answers the JSON 404 instead of `index.html` for `s` / `s/*` too; `main.py` includes the public router before `mount_spa` at the slot 05-01 marked.
- `docker-compose.yml`: `PUBLIC_BASE_URL: ${PUBLIC_BASE_URL:-}` and `SHARE_RATE_LIMIT_PER_MINUTE: ${SHARE_RATE_LIMIT_PER_MINUTE:-30}` next to the `LLM_*` lines, with the comment "empty = APP_ORIGIN; the public share page lives at /s/".
- Tests: `test_share_public.py` 25 items, `test_share_logging.py` 7, `test_spa.py` +2; `conftest.py` autouse `_fresh_public_limiter` beside `_fresh_login_limiter`.
- No new package (**D-11 informational checkpoint: `05-RESEARCH.md` § 3 lists none and none was installed**).

## TDD evidence (RED → GREEN → REFACTOR)

No commit was made by this executor (hard override 1: the orchestrator commits each plan after the wave), so the RED → GREEN → REFACTOR record lives here. Every run's full output is kept under `/tmp/opencode/p5-exec/05-04/` (the log names below). Excerpts are verbatim. The plan's `-q` on top of the project's `addopts = "-q"` reads as `-qq` and hides the count line, so each GREEN has one supplementary run with the same tests and the count visible (`-o addopts=''`).

### Task 1 — The five page builders over one accessible layout

**RED** (`task1-red.log`, `cd backend && .venv/bin/pytest tests/test_share_public.py -q -k page`, 21:29:31Z), exit 1 — 12 failed, each inside the test body (the modules under test are imported in the bodies, so nothing fails at collection):

```
FFFFFFFFFFFF                                                             [100%]
>       from app.share.pages import gate_page
E       ModuleNotFoundError: No module named 'app.share.pages'
tests/test_share_public.py:104: ModuleNotFoundError
>       from app.share import pages
E       ImportError: cannot import name 'pages' from 'app.share' (…/app/share/__init__.py). Did you mean: 'tags'?
FAILED tests/test_share_public.py::test_gate_page_is_a_script_free_neutral_card
FAILED tests/test_share_public.py::test_gate_page_names_the_label_and_adapts_the_copy_to_a_temporary_link
FAILED tests/test_share_public.py::test_gate_page_escapes_every_interpolated_value
FAILED tests/test_share_public.py::test_gate_page_og_description_is_the_neutral_sentence
FAILED tests/test_share_public.py::test_open_page_renders_the_whole_snapshot_and_the_footer
FAILED tests/test_share_public.py::test_open_page_escapes_and_skips_what_is_absent
FAILED tests/test_share_public.py::test_state_pages_render_their_sentence_and_never_a_note[expired_page-…]
FAILED tests/test_share_public.py::test_state_pages_render_their_sentence_and_never_a_note[consumed_page-…]
FAILED tests/test_share_public.py::test_state_pages_render_their_sentence_and_never_a_note[revoked_page-…]
FAILED tests/test_share_public.py::test_state_pages_render_their_sentence_and_never_a_note[invalid_page-…]
FAILED tests/test_share_public.py::test_page_headers_constant - ModuleNotFoun...
FAILED tests/test_share_public.py::test_page_css_embeds_both_token_sets_under_the_color_scheme_queries
EXIT=1
```

Semantic assessment: the 12 target tests executed and failed for the planned reason — the builders, `PUBLIC_HEADERS` and `PAGE_CSS` do not exist; no collection, fixture or import-time fault of the test module itself.

**GREEN** (`task1-green.log`, same command): `............  [100%]`, `EXIT=0`; supplementary count (`task1-green-count.log`): `12 passed in 0.03s`. The first run after writing `pages.py` was `...........F`: the one failure was a fault in my own test — `_colors(PAGE_CSS)` returns a dict keyed by token name, so it can never count 38 declarations; the assertion was corrected to count occurrences (`len(re.findall(...)) == 2 * len(light)`), which is the intent ("every colour token exactly twice and none outside the blocks") and is stronger, not weaker. Three CSS lines of the string constant exceeded 100 columns and were split.

**REFACTOR**: the one-note helper is `_note(note)` (the single place a note renders); the plan's `_layout(title, body, *, description)` is the one document builder. Still `12 passed` (`task1-refactor.log`). Second gate (`task1-gate2.log` / `task1-gate2-mypy.log`): `All checks passed!` · `97 files already formatted` · `mypy app` was `Terminated` (exit 143) after 7 s — the box's reaper, no diagnostics — and on the retry (override 4, 30 s pause) `Success: no issues found in 63 source files`.

### Task 2 — The public router, `/s/` out of the SPA, `main.py` include

**RED** (`task2-red.log`, `cd backend && .venv/bin/pytest tests/test_share_public.py tests/test_spa.py tests/test_security_headers.py -q`, 21:37:37Z), exit 1 — `............FFFFFFFFF....FF.....`: the 12 page rows pass, **11 failed**, 9 pre-existing pass:

```
E       assert 404 == 200                                   (× 6: no /s/ route exists)
E            +  where False = <built-in method startswith of str object>('text/html')
E              where <…> = 'application/json'.startswith   (the JSON 404 instead of the page)
E       AssertionError: /s/not-a-token
E       AssertionError: /s/
E            +  where 200 = <starlette.responses.FileResponse object>.status_code
E               assert 200 == 404                           (s/whatever still gets the index.html fallback)
E           assert all(<generator …>)  → False             (the concurrency row: both answers 404)
FAILED tests/test_share_public.py::test_get_answers_the_neutral_gate_with_the_public_headers
FAILED tests/test_share_public.py::test_post_open_reveals_the_snapshot_and_consumes_a_single_use_link_once
FAILED tests/test_share_public.py::test_hours24_link_opens_until_it_expires_and_the_get_still_gates
FAILED tests/test_share_public.py::test_revoked_link_is_refused_on_get_and_post
FAILED tests/test_share_public.py::test_expired_link_is_refused_on_get_and_post
FAILED tests/test_share_public.py::test_open_page_shows_snapshot_after_note_deleted
FAILED tests/test_share_public.py::test_unknown_or_malformed_links_answer_the_invalid_page
FAILED tests/test_share_public.py::test_cross_site_open_is_refused_by_the_origin_check_and_consumes_nothing
FAILED tests/test_share_public.py::test_two_concurrent_opens_of_a_single_use_link_yield_one_open_and_one_consumed
FAILED tests/test_spa.py::test_share_paths_never_receive_the_spa - AssertionE...
FAILED tests/test_spa.py::test_spa_fallback_refuses_paths_under_share - Asser...
EXIT=1
```

Semantic assessment: valid RED — every target failed on its own assertion for the planned behaviour (no route, a JSON 404 where HTML is due, the SPA fallback still answering under `/s/`); no load or fixture fault.

**GREEN** (`task2-green.log`, same command): `................................  [100%]`, `EXIT=0`; supplementary count (`task2-green-count.log`): `32 passed in 30.91s`. The first run after the implementation was `............FFF..F.FF.....F.....` (7 failed) — all seven were faults in my tests, not in the code: (a) three assertions used the selector string `pub__note` / `pub__body`, which the stylesheet legitimately contains as `.pub__note {` — changed to the attribute form `class="pub__note"` (the intent, "no note section", is unchanged); (b) my seed assumed `POST /api/notes` strips the title line from the body, while the service stores the whole text (`body=payload.body`, `title=_first_line_title(...)`) — the seed and the `_shown()` expectation now post and assert exactly what the app stores; (c) `FileResponse` streams and has no `.body` — the fallback assertion reads its `.path` instead. No assertion was weakened.

**REFACTOR**: `_answer(builder, status)` and the state lookup folded into `_openable(db, token)` (both routes shared the same six lines); still `32 passed in 23.18s` (`task2-refactor.log`). Second gate (the full chain, `task2-full-verify.log`, run exactly as written, 21:43:59Z → 21:51:18Z, completed without a kill): `pytest -q` exit 1 with **one** failure, `FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500` — plan 05-01's `assert privacy_router.router.routes == []` against sibling 05-05's just-landed routes (`Left contains 3 more items, first extra item: APIRoute(path='/api/data', name='get_summary', methods=['GET'])`); 499 tests were collected at that moment. The chain stops at pytest's exit, so its other parts were run on their own (`task2-gate2-rest.log`): `All checks passed!` · `100 files already formatted` · `Success: no issues found in 65 source files`.

### Task 3 — Rate limit per IP + access-log redaction

**RED** (`task3-red.log`, `cd backend && .venv/bin/pytest tests/test_share_public.py tests/test_share_logging.py tests/test_rate_limit.py -q`, 21:53:16Z), exit 1 — `.....................FFFFFFFFFFF....`: 25 passed, **11 failed**:

```
E       AssertionError: assert 200 == 429                  (× 4: the 31st request is not refused)
E            +  where <Response [200 OK]> = get('/s/lGQXIru-wUvT_6KR100G2f9HpbWssbks5D1oJi23waU')
E       ModuleNotFoundError: No module named 'app.share.logging_filter'   (× 7, inside the test bodies)
FAILED tests/test_share_public.py::test_public_routes_are_rate_limited - asse...
FAILED tests/test_share_public.py::test_public_post_open_counts_towards_the_same_budget
FAILED tests/test_share_public.py::test_public_rate_limit_is_per_client_ip - ...
FAILED tests/test_share_public.py::test_public_rate_limit_follows_the_configured_budget
FAILED tests/test_share_logging.py::test_access_log_line_redacts_the_share_token
FAILED tests/test_share_logging.py::test_access_log_filter_keeps_the_rest_of_the_line_and_other_paths
FAILED tests/test_share_logging.py::test_access_log_filter_leaves_records_it_does_not_shape_check_alone
FAILED tests/test_share_logging.py::test_installed_filter_redacts_what_caplog_sees_from_the_access_logger
FAILED tests/test_share_logging.py::test_install_access_log_filter_is_idempotent
FAILED tests/test_share_logging.py::test_app_main_installs_the_filter_at_import
FAILED tests/test_share_logging.py::test_a_share_request_never_reaches_the_log_with_its_token
EXIT=1
```

Semantic assessment: valid RED — the limiter rows fail on `200 == 429`, the logging rows on the missing module, all inside the test bodies.

**GREEN** (`task3-green.log`, same command): `....................................  [100%]`, `EXIT=0`; supplementary count (`task3-green-count.log`): `36 passed in 43.85s`. The first run after the implementation was `.........................FFFF..F....` (5 failed): the rate-limit rows and the idempotency / import rows passed, and the five failures were two fixture faults of mine — the access-line format paired `HTTP/%s` with the plan's `"HTTP/1.1"` protocol argument (rendering `HTTP/HTTP/1.1`; the filter had already produced `/s/[redacted]`), and a single-key dict passed *unwrapped* to `LogRecord`, which trips a CPython quirk (`args[0]` on a dict → `KeyError: 0`; `Logger` always wraps arguments in a tuple). Both fixtures were corrected; the expected line is byte-identical to uvicorn's.

**REFACTOR** (`task3-refactor.log`): the autouse `_fresh_public_limiter` sits beside `_fresh_login_limiter` (added in GREEN, as the fixture cannot exist before `rate_limit.py`); a speculative `rate_limited_response()` helper nothing called was removed. The second gate's first `mypy app` found one error in my GREEN — `logging_filter.py:30: error: No overload variant of "sub" of "Pattern" matches argument types "str", "object"` (mypy does not keep the `isinstance` narrowing of the indexed expression `args[PATH_ARG]`); fixed by binding `path = args[PATH_ARG]` first, a behaviour-neutral change. Still `36 passed in 53.26s`. Second gate (`task3-gate2.log`): `All checks passed!` · `103 files already formatted` · `Success: no issues found in 67 source files`.

### Task 4 — Compose env passthrough + SUMMARY + D-11 record

`docker-compose.yml` gained the two passthrough lines (grep: `PUBLIC_BASE_URL: ${PUBLIC_BASE_URL:-}` and `SHARE_RATE_LIMIT_PER_MINUTE: ${SHARE_RATE_LIMIT_PER_MINUTE:-30}`). The binding chain and its verbatim output are under "Final verify" below; this document is the rest of the task.

## Final verify (Task 4, verbatim)

`cd backend && .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads` — run exactly as written (`task4-final-verify.log`, 22:02:39Z → 22:10:45Z, completed without a kill; the project's `addopts = "-q"` makes the plan's `-q` hide the dots and the totals):

```
=== attempt 1 START 2026-12-26T22:02:39Z ===
CMD: .venv/bin/pytest -q && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/mypy app && .venv/bin/alembic heads
…
FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500 - Asse...
CHAIN_EXIT=1 END 2026-12-26T22:10:45Z
FINAL_EXIT=1
```

The chain stops at pytest's exit, so its remaining parts were run on their own, same tree (`task4-final-verify-rest.log`):

```
--- ruff check app tests
All checks passed!
RUFF_CHECK_EXIT=0
--- ruff format --check app tests
103 files already formatted
RUFF_FORMAT_EXIT=0
--- mypy app attempt 1 START: 2026-12-26T22:10:59Z
Success: no issues found in 67 source files
MYPY_EXIT=0 END: 2026-12-26T22:11:04Z
--- alembic heads
0007_shares (head)
ALEMBIC_EXIT=0 END: 2026-12-26T22:11:05Z
```

Supplementary run of the same suite with the totals visible (`task4-final-count.log`, `.venv/bin/pytest -o addopts='' -q -rfEs`, 22:11:24Z → 22:19:52Z, completed without a kill):

```
.F..................s................................................... [ 98%]
......                                                                   [100%]
FAILED tests/test_shares.py::test_privacy_scaffold_answers_404_not_500 - Asse...
SKIPPED [1] tests/test_stt_convert.py:91: ffmpeg not installed on this host
1 failed, 508 passed, 1 skipped, 47 warnings in 501.14s (0:08:21)
```

510 tests: **508 passed, 1 failed (the sibling-owned row, Deviation 1), 1 skipped (pre-existing)**. The plan's other `<verification>` greps: `grep -rn "<script" backend/app/share/pages.py` → nothing; `grep -n "mount_spa" backend/app/main.py` → `104: app.include_router(public_router.router)` above `106: mount_spa(app, settings.static_dir)`.

## Files Created/Modified

- `backend/app/share/pages.py` — `_layout`, `PAGE_CSS` (the `.pub*` rules with both token sets), `PUBLIC_HEADERS`, the PT-BR copy, `gate_page`, `_note`, `open_page`, `open_footer`, `expired_page`, `consumed_page`, `revoked_page`, `invalid_page`.
- `backend/app/share/public_router.py` — `router` (`GET /{token}`, `POST /{token}/open`, `GET /{path:path}`), `_answer`, `_openable`, `STATE_PAGES`, the two log lines.
- `backend/app/share/rate_limit.py` — `public_limiter`, `check_public_rate_limit`.
- `backend/app/share/logging_filter.py` — `RedactShareTokenFilter`, `install_access_log_filter`.
- `backend/app/main.py` — the import-time `install_access_log_filter()` and `app.include_router(public_router.router)` before `mount_spa`.
- `backend/app/spa.py` — the JSON 404 (no fallback) for `s` / `s/*`; docstring.
- `docker-compose.yml` — the two env passthrough lines with their comment.
- `backend/tests/test_share_public.py` — 25 items (12 page rows, 9 route rows incl. the frozen-snapshot and the concurrent-open rows, 4 rate-limit rows).
- `backend/tests/test_share_logging.py` — 7 rows.
- `backend/tests/test_spa.py` — `test_share_paths_never_receive_the_spa` (with a built dist) and `test_spa_fallback_refuses_paths_under_share` (the mount's own refusal, through a minimal scope).
- `backend/tests/conftest.py` — the autouse `_fresh_public_limiter` beside `_fresh_login_limiter`.

## Decisions Made

Listed in the frontmatter (`key-decisions`). The three the next plans will notice:

- **A UTC-labelled expiry.** "Este link expira em 27 de dez. às 22:41 (UTC)." — the server knows no therapist time zone and the page has no script; a labelled instant beats a guessed zone. A server-side `TIMEZONE` setting would be the honest upgrade if the owner wants local time here.
- **State pages answer 200; only an unknown or malformed link is 404.** The plan's own "a second POST → 200 with `Este resumo já foi aberto`" set the rule; in-app browsers then render every state instead of an error sheet, and crawlers see nothing to index either way (`noindex`).
- **The token date on the gate comes from `share.created_at`**, so a `GET` never even parses the snapshot (pitfall 2 of `05-RESEARCH.md` § 5 taken literally). It is the same UTC calendar date the snapshot's subtitle carries (the 05-01 note about 21:00–24:00 Brasília time applies to it unchanged).

## Deviations from Plan

**1. [Boundary / gate — reported, not fixed; hard overrides 2 and 5] The binding full-suite gate cannot pass while `tests/test_shares.py::test_privacy_scaffold_answers_404_not_500` stays as it is.**
- **Found during:** Task 2 (second `<automated>` command) and Task 4 (the final chain), on every full run.
- **Issue:** the row pins the *empty* privacy scaffold (`privacy_router.router.routes == []`, `GET /api/data == 404`). Sibling plan 05-05 has now delivered its four `/api/data` routes (`app/privacy/router.py` shows `M`, `tests/test_privacy.py` untracked), so the assertion is necessarily false: `Left contains 4 more items, first extra item: APIRoute(path='/api/data', name='get_summary', methods=['GET'])`. The file is plan 05-01's, outside both plans' `<files_boundary>`; 05-05's SUMMARY reports the same row and proposes the resolution (keep its two still-true assertions — the prefix and the `main.py` include — or delete the row, since `test_privacy.py` covers the routes).
- **Not caused by this plan:** this plan's 34 new tests pass, and every pre-existing row not owned by 05-05 passes (508 passed on the final tree).
- **Resolution for the orchestrator:** apply 05-05's one-line change (or delete the row) and re-run `cd backend && .venv/bin/pytest -q`; the rest of the chain is green verbatim above.

**Resolution (orchestrator, after both executors returned — approved deviation, plan gap):** plan 05-01's scaffold test pinned the privacy router as *empty* (`routes == []`, `GET /api/data` → 404) and plan 05-05 fills it, so the two plans could not both be green. The orchestrator evolved that one test in `tests/test_shares.py` to the delivered state: `test_privacy_router_is_wired_and_answers_json` keeps 05-01's prefix and `main.py` include assertions, asserts the router carries routes (05-05), and that `GET /api/data` answers 200 JSON (never a 500, never the SPA). No production change. Full backend suite on the quiet box: **509 passed, 1 skipped, 0 failed** (510 tests); `ruff check app tests`, `ruff format --check app tests`, `mypy app` clean; `alembic heads` → `0007_shares (head)`.

**2. [Environment — override 4] `mypy app` was SIGTERM'd once** (`Terminated`, exit 143, 7 s, no diagnostics) during Task 1's second gate while the sibling executor ran; the identical command passed on the retry after the 30 s pause. Both full-suite runs (Task 2's and Task 4's, ~8 min each) and the supplementary count run completed without a kill. (`/tmp` is mounted `noexec` here, so the retry wrapper is invoked through `bash`.)

**3. [Rule 1 — faults in my own tests, corrected before GREEN; the code was never bent]**
- Task 1: `_colors(PAGE_CSS)` is a dict keyed by token name and cannot count 38 declarations — the assertion now counts occurrences (`2 * len(light)`), the stated intent and a stronger check.
- Task 2: three assertions used the selector strings `pub__note` / `pub__body`, which the stylesheet legitimately contains as `.pub__note {` — changed to the attribute form `class="pub__note"`; the seed assumed `POST /api/notes` strips the title line from the body while the service stores the whole text (`body=payload.body`, `title=_first_line_title(...)`) — the seed and its `_shown()` expectation now post and assert exactly what the app stores; `FileResponse` streams and has no `.body` — the fallback assertion reads its `.path`.
- Task 3: the access-line fixture paired `HTTP/%s` with the plan's `"HTTP/1.1"` protocol argument (rendering `HTTP/HTTP/1.1`); a single-key dict passed unwrapped to `LogRecord` trips a CPython quirk (`args[0]` on a dict → `KeyError: 0` — `Logger` always wraps arguments in a tuple). Both fixtures corrected; the expected line is byte-identical to uvicorn's.

**4. [Rule 1 — bug in my own GREEN, caught by the gate] `mypy app` rejected `logging_filter.py:30`** (`No overload variant of "sub" of "Pattern" matches argument types "str", "object"`: mypy does not keep the `isinstance` narrowing of the indexed expression `args[PATH_ARG]`). Fixed by binding `path = args[PATH_ARG]` first — behaviour-neutral, proven by the 36-test gate.

**5. [Design — within the plan's discretion]** collected under Decisions Made: the UTC-labelled expiry; 200 for the state pages and 404 for the invalid page; the 429 as JSON with `Retry-After` and the two public headers; the limiter following `get_settings()` lazily (syncing `max_attempts` per call, so `SHARE_RATE_LIMIT_PER_MINUTE` is honoured without an import-time environment) and keyed by `request.client.host`; `share_refused` logged for a known link only (an unknown token has no row and logging it would be a flood vector); bare markup with structural CSS (what the plan's literal test strings prescribe); `open_footer()` living in `pages.py` so the therapist-facing copy stays in one module; the REFACTOR adding `_openable()` next to the plan's `_answer()`.

**6. [Plan text — informational]** the plan's "no `http://` / `https://://` resource" was read as `https://`; "`gate_page(document-ish metadata, token, mode, single=True)`" is `gate_page(label, token, mode, *, created_at=None)` with `single` derived from the mode; "`_note(section)`" is `_note(note)`. Nothing in the deliverable differs from the plan's must_haves.

---

**Total deviations:** 1 reported gate/boundary (not auto-fixable under the boundary), 1 environmental, 2 classes of corrected own-test faults, 1 design set, 1 textual. **Impact on plan:** the deliverable is exactly the plan's; the only open item is the one-line test change owned by the orchestrator (already proposed by 05-05).

## Issues Encountered

- `ruff check app tests` was momentarily red during Task 2's GREEN on five `E501` lines of `tests/test_privacy.py` — the sibling's freshly written file; left alone per the boundary rule, formatted by the sibling within the minute, and green on every later run.
- The plan's `-q` on top of the project's `addopts = "-q"` reads as `-qq` and prints neither the dots nor the totals; each GREEN above therefore has one supplementary run with the count visible (`-o addopts=''`), same tests, same tree.

## Known Stubs

None (`grep -n "TODO\|FIXME\|placeholder\|coming soon\|not available"` over the six new source/test files → nothing).

## User Setup Required

None — no external service, no mandatory key. Two optional keys below.

## Packages (D-11 informational checkpoint)

**Pinned package list: none new.** `05-RESEARCH.md` § 3 lists no npm or PyPI dependency and none was installed: stdlib `html.escape`, `logging`, `re` (and `threading` in the tests); the installed FastAPI 0.168.4 (`Response`, `HTTPException`), Starlette 1.11.2, SQLAlchemy 2.1.10; `pytest`. No Jinja2 (the HTML is Python string templates). `pyproject.toml`, `uv.lock`, `package.json` and the lockfile are untouched.

## Hand-off contract

### The public contract (what the therapist's browser meets)

| Route | Request | Success | Errors |
|---|---|---|---|
| `GET /s/{token}` | — (no cookie read, none set) | **200** `text/html; charset=utf-8` — the neutral gate of an active link (`<h1>Resumo para a sessão</h1>`, `De {label or Anônimo}`, `Resumo pré-sessão · {date}`, one sentence by mode, `<form method="post" action="/s/{token}/open"><button type="submit">Abrir resumo</button></form>`, footer), or the expired / consumed / revoked page (`<h1>Este link expirou</h1>` · `Este resumo já foi aberto` · `Este link foi revogado`, one sentence, no content) | **404** the invalid page (`Link inválido`) for an unknown or malformed token; **429** JSON |
| `POST /s/{token}/open` | empty body (the form); a browser sends `Origin` = the page's origin and `Sec-Fetch-Site: same-origin` | **200** the open page: the opening note when present, one `<section class="pub__note">` per note (`<h2>` title, date · tags, serif body), `Combinados da semana` `<ol>`, the footer (`Link de leitura única · aberto agora. …` or `Este link expira em {date} (UTC). …`). A `single_use` link is consumed by this call, exactly once | 200 state page (consumed / expired / revoked — nothing revealed), 404 invalid, **403** `{"detail": "origin not allowed"}` from the Origin middleware on a cross-site POST (before anything is consumed), 429 |
| `GET /s/{path:path}` | — | — | **404** the invalid page: `/s/`, `/s/anything`, `/s/{token}/extra`, `/s/{token}/open` via GET |

- **Headers on every public answer** (the 429 included): `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, plus the global `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` and the unchanged CSP (`form-action 'self'` lets the form through). The page itself carries `<meta name="robots" content="noindex, nofollow">`, `<meta name="color-scheme" content="light dark">`, `lang="pt-BR"`; no `Set-Cookie` ever. The 429 adds `Retry-After`.
- **Rate limit:** every request under `/s/` counts, per client IP, 30 per minute (`SHARE_RATE_LIMIT_PER_MINUTE`); the 31st answers `429 {"detail": "too_many_requests"}`. In memory, per process, never reset except by a restart.
- **Logs:** `share_opened id=%d mode=%s notes=%d`, `share_refused id=%d reason=%s` (`between_sessions`); the uvicorn access line reads `/s/[redacted]` (and `/s/[redacted]/open`). The token and the content appear in no log.
- **The frozen snapshot is the only source:** the open page never reads `notes`; the gate never parses `snapshot`.

### Deploy notes (the plan's Task 4 record)

- **`/s/` needs no new proxy rule**: both examples forward every path to the one process (`deploy/Caddyfile.example`: `reverse_proxy 127.0.0.1:8080`; `deploy/nginx.conf.example`: `location / { proxy_pass … }`).
- **The uvicorn access log is kept, redacted by the app** — the owner still sees method, status and client per request; `/s/<token>` never reaches it. **One note for the deploy docs (plan 05-08 owns `README.md` / `deploy/*`, outside this boundary):** nginx's *own* `access.log` still records the request line, token included (Caddy logs nothing unless `log` is enabled) — add `location /s/ { access_log off; proxy_pass http://127.0.0.1:8080; … }` or drop `$request` from the nginx log format so the proxy log matches the app's.
- **Client IP:** uvicorn runs `--proxy-headers --forwarded-allow-ips 127.0.0.1` and nginx sends `X-Forwarded-For`, so `request.client.host` — the limiter's key — is the real address behind the proxy; the app itself reads no header for it.
- **Box budget (D-12):** no new service, model or worker; the pages are strings rendered inside the same uvicorn process, the limiter is a dict, the filter is one regex per access line; the container stays read-only with `/data` writable.
- **Env keys for the VPS `.env`:** `PUBLIC_BASE_URL` — optional, empty (default) builds links on `APP_ORIGIN`, a trailing slash is ignored; `SHARE_RATE_LIMIT_PER_MINUTE` — default `30`. Compose passes both (`docker-compose.yml` lines 31–32). The `.env.example` rows and the `/s/` proxy note belong to plan 05-08's docs task.

### Hand-off for plan 05-08 (e2e on the local stack)

- **The stack's limiter is process-wide and never reset:** a spec that loads `/s/…` more than 30 times within a minute from the single stack address gets 429. Raise `SHARE_RATE_LIMIT_PER_MINUTE` in `stackEnv` (`e2e/local-stack.ts`) or budget the `/s/` navigations across the specs.
- **Opening the link:** `page.click('button[type="submit"]')` performs the real form POST (with `Origin` and `Sec-Fetch-Site: same-origin`). `page.request.post('/s/<token>/open')` also passes — the middleware only refuses a *present* foreign `Origin` or `Sec-Fetch-Site: cross-site`.
  - **Correction (orchestrator, Phase 5 wave 3, 2026-12-28):** in a real browser that form POST carried `Origin: null`, not the page's origin — the page is served with `Referrer-Policy: no-referrer`, and the Fetch standard serializes `Origin` as `null` on a non-CORS request under that policy — so the middleware refused it (403) and `Abrir resumo` never worked from a browser; the API path passed because `fetch()` defaults to mode `cors`. Found by 05-08's `share.spec` (h)/(h3); fixed in commit `49457e2` (`Origin: null` accepted only together with `Sec-Fetch-Site: same-origin`, five backend rows in `test_share_public.py`).
- **How to expire a share in the e2e** (the plan's requested note): update `expires_at` in the stack's DB file through the backend venv with the stack's environment — timestamps are naive UTC in the file, so any past instant expires the link:

  ```python
  # backend/.venv/bin/python, with the stack's DB_PATH / DB_KEY in the environment
  from sqlalchemy import text
  from app.config import get_settings
  from app.db import engine_factory
  s = get_settings()
  engine = engine_factory(s.db_path, s.db_key)
  with engine.begin() as conn:
      conn.execute(text("UPDATE shares SET expires_at = '2000-01-01 00:00:00' WHERE id = :id"), {"id": share_id})
  engine.dispose()
  ```

  `GET /api/shares` gives the `id`; the same `raw_engine` pattern the backend tests use.
- **The states to walk:** gate (`GET`) → `Abrir resumo` → open page; a second submit or a reload → `Este resumo já foi aberto`; `DELETE /api/shares/{id}` → `Este link foi revogado` on the next `GET`; expired as above → `Este link expirou`; `/s/` and `/s/anything` → 404 `Link inválido`.
- **Both color schemes on the standalone page:** the tokens are embedded under `prefers-color-scheme`, so with `page.emulateMedia({ colorScheme: 'dark' })` `getComputedStyle(document.body).backgroundColor` is `rgb(35, 23, 20)` (#231714) and the button `rgb(227, 167, 91)` (#E3A75B); in light `rgb(247, 244, 238)` (#F7F4EE) and `rgb(142, 82, 56)` (#8E5238).
- **Headers to assert in the e2e:** `cache-control: no-store` and `x-robots-tag: noindex, nofollow` on every `/s/` answer; no `set-cookie`.
- **The log check of `05-VALIDATION.md`** (owner greps the logs after one shared link): the stack's uvicorn access log carries `GET /s/[redacted] HTTP/1.1" 200` and never the token — assertable on the stack's log file from the spec.
- **PWA:** `/^\/s\//` is already in `navigateFallbackDenylist` (plan 05-03), so the owner's own browser (service worker present) gets the real page, not the app shell.

For **05-06**: nothing new — the link is the `url` of `createShare` (`{share_base_url}/s/{token}`), and the therapist's page is entirely server-side. For **05-07**: a revoke takes effect on the very next request of the link (the state is read per request, nothing cached).

## TDD Gate Compliance

No commit was made by this executor (hard override 1: the orchestrator commits each plan after the wave), so the `test(05-04)` → `feat(05-04)` → `refactor(05-04)` sequence is the orchestrator's to write; the RED → GREEN → REFACTOR evidence above is the durable record. No production line preceded its failing test: `pages.py` was written after the 21:29 RED, the router / `spa.py` / `main.py` after the 21:37 RED, and `rate_limit.py` / `logging_filter.py` / the `main.py` call / the fixture after the 21:53 RED (the log timestamps above are the record).

## Self-Check

- Files: the 11 code/test/config files of `files_modified` exist on disk (`[ -f ]` on each); this SUMMARY is the 12th. `git status --short` shows them as ` M` / `??`; nothing else of this plan's is in the tree (the other entries belong to sibling 05-05 and were not touched).
- Gates on the final tree: `test_share_public.py` + `test_share_logging.py` + `test_rate_limit.py` → 36 passed; `test_share_public.py` + `test_spa.py` + `test_security_headers.py` → 32 passed; `ruff check app tests` → All checks passed; `ruff format --check app tests` → 103 files already formatted; `mypy app` → no issues in 67 source files; `alembic heads` → `0007_shares (head)`; full suite 508 passed / 1 failed (sibling row) / 1 skipped.
- Acceptance criteria, re-run: `pages.py` has `def gate_page`, `def open_page`, `def expired_page`, `def consumed_page`, `def revoked_page`, `def invalid_page`, `X-Robots-Tag`, `prefers-color-scheme`; the gate test asserts no `<script` and no seeded note body; `public_router.py` contains `"/{token}/open"` (2) and `X-Robots-Tag` (1); `spa.py` line 32 mentions `s/`; `main.py` includes the public router (line 104) above `mount_spa` (line 106); `logging_filter.py` contains `[redacted]`; `main.py` line 40 is `install_access_log_filter()`; `rate_limit.py` contains `RateLimiter(`; `docker-compose.yml` contains both keys.
- No git write command was run; no file outside `<files_boundary>` was modified; no package was installed.

## Self-Check: PASSED (with the plan-level pytest gate reported as red on one sibling-owned row — see Deviation 1)

---
*Phase: 05-selective-sharing-privacy*
*Completed: 2026-12-26*
