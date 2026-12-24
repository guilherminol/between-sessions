---
phase: 03-sessions-panel
plan: 05
subsystem: ui, testing, docs
tags: [react, playwright, axe, sessions-panel, note-sheet, post-session]

requires:
  - phase: 03-sessions-panel plans 01-04
    provides: backend contracts (notes PATCH/search, connections, audio streaming, appointments) and the note sheet, sessions panel and Caderno filter features
provides:
  - Note sheet mounted from Sessões (agenda items, timeline cards) and from the Caderno cards, with focus returned to the opener
  - Post-session flow wired in Sessões with refetch of the agenda and the timeline after saving
  - Playwright suites for the agenda, the timeline search, the note sheet (edit, tags, connections, kept audio, deletion) and the post-session flow with dictation on the fake microphone
  - axe (WCAG 2.0/2.1 A+AA) on every Phase 3 surface in Claro and Cacau with a clean console
affects: [Phase 4 organizer AI (the disabled Pergunta IA button), Phase 5 export/privacy controls]

actuals:
  tokens: 60000
  tasks: 3
  commits: 1
tech-stack:
  added: []
  patterns: ["full-card invisible button (aria-labelledby = title) keeps the article heading while the whole card opens the sheet", "useOpenNote hook: open id + focus return shared by two pages", "axe after networkidle reads the resting state"]
key-files:
  created: [frontend/src/features/notes/useOpenNote.ts, frontend/src/features/inbox/InboxPage.sheet.test.tsx, frontend/e2e/sessions.spec.ts, frontend/e2e/note-sheet.spec.ts, frontend/e2e/post-session.spec.ts, frontend/e2e/a11y-sessions.spec.ts]
  modified: [frontend/src/features/inbox/NoteCard.tsx, frontend/src/features/inbox/NoteList.tsx, frontend/src/features/inbox/InboxPage.tsx, frontend/src/features/inbox/inbox.css, frontend/src/features/sessions/SessionsPage.tsx, frontend/e2e/fixtures.ts, frontend/package.json, README.md, .planning/STATE.md, .planning/ROADMAP.md]
key-decisions:
  - "The Phase 1 inline expand toggle is gone: the card opens the note sheet where the full text lives"
  - "A local (outbox) card has no server note yet, so it is not a button"
  - "The agenda item keeps its whole card as the accessible name (an aria-label would trip label-content-name-mismatch); the Caderno card uses an invisible overlay button named after the title"
  - "The + Conectar drawer keeps tag-neighbours after the text matches when a query is typed (local ranking per D-08); the spec asserts the match comes first with its excerpt"
patterns-established:
  - "Phase 3 e2e helpers: seedNotes(request, notes), openNote(page, title), closeSheet(page), at(list, i)"
requirements-completed: [AGD-01, AGD-02, AGD-03, AGD-04, AGD-05, PST-01]
coverage:
  - id: D1
    description: "Agenda items, timeline cards and Caderno cards open the note sheet; deleting from the sheet refetches the list; focus returns to the opener"
    requirement: AGD-04
    verification:
      - kind: unit
        ref: "frontend/src/features/inbox/NoteList.test.tsx#Phase 3 wiring (plan 03-05); InboxPage.sheet.test.tsx; sessions/SessionsPage.test.tsx#without onOpenNote the page mounts its own note sheet"
        status: pass
      - kind: e2e
        ref: "playwright:e2e/sessions.spec.ts, e2e/note-sheet.spec.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "Closing a session through the UI rolls pending items, increments the number, puts the commitments on the agenda and keeps the session editable on the timeline"
    requirement: PST-01
    verification:
      - kind: e2e
        ref: "playwright:e2e/post-session.spec.ts (dictation on the fake microphone; Pular path)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Kept audio recorded with the fake mic plays in the sheet, is erased alone, and the note is deleted with confirmation (404 afterwards)"
    requirement: AGD-05
    verification:
      - kind: e2e
        ref: "playwright:e2e/note-sheet.spec.ts#kept audio plays in the sheet"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every Phase 3 surface passes axe in Claro and Cacau with a clean console"
    requirement: AGD-01
    verification:
      - kind: e2e
        ref: "playwright:e2e/a11y-sessions.spec.ts (light and dark)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Real-phone check of the panel (Android/iOS): open the sheet, hear kept audio, dictate inside the post-session flow with the screen lock, both themes"
    requirement: PST-01
    verification: []
    human_judgment: true
    rationale: "Automated suites run on Chromium with the fake microphone; the owner validates on the real device after the VPS deploy"
duration: 120min
completed: 2026-12-24
status: complete
---

# Phase 3: Sessions Panel — Plan 03-05 Summary

**The panel works as one product end to end: cards open the note sheet, closing a session rolls the agenda and refreshes everything, kept audio and dictation run through the Phase 2 engine, and every Phase 3 surface is axe-clean in both themes.**

## TDD evidence
- **Task 1 (wiring) RED** — `npx vitest run src/features/inbox/NoteList.test.tsx src/features/inbox/InboxPage.sheet.test.tsx src/features/sessions/SessionsPage.test.tsx` → `Tests 5 failed | 20 passed (25)`: `a synced card is one button …`, `without onOpenNote nothing is a button`, `opens the sheet from a synced card and closes it with focus back on the card`, `a deletion from the sheet closes it and refetches the list`, `without onOpenNote the page mounts its own note sheet …`. **GREEN** → `Tests 25 passed (25)`; whole unit suite `53 files, 427 passed`.
- **Task 2 (e2e) RED** — first runs: `sessions.spec.ts` 1 failed (agenda item accessible name is the whole card, not the title), `post-session.spec.ts` 1 failed (the dictation sheet is a second dialog; step 3 lists commitments without checkboxes), `note-sheet.spec.ts` 2 failed (sheet title is an h3; `Rola` also matches `Não rolar`; the fake raw transcript differs from the sketch; local ranking keeps tag-neighbours after text matches). **GREEN** → `sessions` 2/2, `post-session` 2/2, `note-sheet` 2/2 (kept audio recorded on the fake mic, played through the Blob URL player, erased alone; note deleted → API 404).
- **Task 3 (axe + full suites) RED** — one dark run flagged `aria-prohibited-attr` on the Caderno right after navigation; a probe with `networkidle` could not reproduce it (resting state). **GREEN** — `a11y-sessions.spec.ts` 2/2 twice in a row (Claro and Cacau: agenda, timeline, sheet, raw drawer, connect drawer, edit mode, 3 flow steps, Caderno with the filter bar), clean console.

## Final suites (after the last change)
- `cd frontend && npm test` exit 0: Vitest 53 files / 427 passed · build ok · Playwright 44 e2e passed (8.2 min) · axe 18 passed (3.1 min) · wrong-key 503; `check:i18n` ok, `eslint .` ok, `prettier --check .` ok, `tsc --noEmit` ok.
- `cd backend && pytest` 202 passed, 1 skipped (ffmpeg not on this host); `ruff check app tests` and `ruff format --check app tests` clean; `mypy app` clean (43 files); `alembic heads` → `0004_sessions_panel (head)`.

## Deviations
1. The Phase 1 inline expand (`Mostrar a nota inteira`) was replaced by the sheet instead of being kept alongside it: the full text lives in the sheet, so the toggle would be redundant.
2. Agenda items keep their card as the accessible name (the UI spec's "no aria-label" rule); the Caderno card uses an invisible full-card button named after the title. Both are axe-clean.
3. `+ Conectar` candidates keep tag-neighbours after text matches when a query is typed (backend behaviour of plan 03-01, consistent with D-08 local ranking); the e2e asserts the match comes first with its excerpt.
4. The a11y spec waits for `networkidle` before each axe run; one earlier dark run flagged a transient `aria-prohibited-attr` that no probe reproduced on the resting state.
5. D-11: no new package (informational).
6. The docs fix `para_lever` → `para_levar` (commit `bd65b8a`) was applied before the wave-1 executors reached those files.

## Not verified here (owner gate after the VPS deploy)
Real phone: open the sheet and hear kept audio, dictate inside the post-session flow with the screen lock (auto-pause), both themes under Samsung Internet's forced dark mode, migration `0004_sessions_panel` on the production database (additive: three tables, two nullable columns; proven on a populated Phase 2 database locally).
