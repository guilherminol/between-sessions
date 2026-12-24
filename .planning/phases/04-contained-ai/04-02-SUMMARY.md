---
phase: 04-contained-ai
plan: 02
subsystem: ui
tags: [react, typescript, vite, vitest, testing-library, zod, useSyncExternalStore, focus-trap, alertdialog, lgpd-consent, axe, tokens]

requires:
  - phase: 03-sessions-panel/03-02
    provides: "the note sheet and its ConfirmBlock/DrawerShell/useFocusTrap dialog mechanics, the Ajustes card pattern (Aparência radiogroup, Privacidade rows), lib/api.ts (apiFetch with credentials, ApiError), lib/appearance.ts (module-level external store), the typed PT-BR resource with check:i18n"
  - phase: 04-contained-ai/04-01
    provides: "the /api/ai/* contracts (status, consent, the six feature calls, the crisis shape, the 403/422/503 codes) this client types against with mocked fetch"
provides:
  - "features/ai/api.ts: zod schemas per response (aiStatusSchema, localPatternSchema, organizeSchema, tagsSchema, connectionsSchema, synthesisSchema, questionsSchema, themesSchema) and their types; getAiStatus, giveAiConsent, revokeAiConsent; organizeText(noteId, text), suggestTags(noteId), suggestConnections(noteId), localPatterns(noteId) [GET], synthesizePattern(noteId) [POST], askQuestions(noteId), groupAgendaThemes() — each returning AiOutcome<T> = {ok: true, value} | {ok: false, reason: 'consent'|'crisis'|'refused'|'error'}; runAi(request) wraps any call (403 ai_consent_required → the gate once → one retry; {crisis: true} → crisis; 422 ai_output_refused → refused; everything else → error); providerName(code) and providerBadge(code, {local, zdr})"
  - "features/ai/useAiConsent.ts: module-level store over useSyncExternalStore — AiConsentState {status, given, gateOpen, error, saving, revokedAt, opener, ensure(), accept(), decline(), revoke(), refresh()}; ensure() resolves true immediately when given, opens the gate when not (fetching the status first while unknown), resolves on accept (POST + refresh + close) or decline (no request), keeps the gate open with the error copy on a failed request; resetAiConsentForTests()"
  - "features/ai/ConsentGate.tsx: <ConsentGate /> reads gateOpen from the store and renders nothing when closed; role=alertdialog aria-modal aria-labelledby aria-describedby, 2 px primary border, eyebrow, serif title, the three facts (send / who / never), the legal line, the who-sentence following status.local, focused Entendi e autorizo + quiet Agora não, Escape = decline, useFocusTrap, focus back to the opener, aria-busy + Registrando… while saving"
  - "features/ai/CrisisBlock.tsx: <CrisisBlock headingLevel={3} /> — role=region aria-labelledby, title Um apoio agora, the factual lead, <a href=\"tel:188\">CVV · ligue 188</a> + (24 horas, todos os dias), the therapist line; no buttons"
  - "features/ai/ai.css: .ai-consent*, .ai-crisis* in tokens only (no hex/rgb literal)"
  - "i18n/pt-BR/ai.ts: consent, status, crisis, settings and providers blocks of the 04-UI-SPEC Copywriting Contract, verbatim, registered in pt-BR.ts"
  - "features/settings/AiCard.tsx: the Ajustes › IA card (title Inteligência artificial; rows Provedor de IA and Transcrição de voz with the external-ZDR / external / local badge, unknown provider code → API externa; consent row Autorizado em / Revogado em / Ainda não autorizado; hint; Revogar consentimento → inline role=alertdialog confirm → revoked + Autorizar a IA which opens the gate), mounted after Privacidade with the 24 px rhythm; <ConsentGate /> mounted in SettingsPage"
  - "Tests: api.test.ts (31), useAiConsent.test.ts (26), ConsentGate.test.tsx (14), CrisisBlock.test.tsx (7), AiCard.test.tsx (15), i18n.test.ts (ai resource) and SettingsPage.test.tsx (the card's place); frontend suite 547 passed (444 before)"
affects: [04-contained-ai/04-03, 04-contained-ai/04-04, 04-contained-ai/04-05]

actuals:
  tokens: 40000
  tasks: 3
  commits: 1

tech-stack:
  added: []
  patterns:
    - "Outcome wrapper: runAi(request) turns every AI call into {ok, value | reason}; a 403 ai_consent_required asks the store's ensure() once and retries exactly once after acceptance; the crisis marker is an internal exception class mapped to reason 'crisis'"
    - "Consent store as a module-level external store (useSyncExternalStore like lib/appearance.ts): the gate and the Ajustes card read the same state; ensure() returns a Promise<boolean> resolved by accept/decline; the opener element is kept for focus return"
    - "ConsentGate reads gateOpen from the store, so it is mounted once per surface (<ConsentGate />) and renders nothing when closed — reusable by the note sheet and the Pauta without touching their files"
    - "Highlighted consent: role=alertdialog + aria-modal + aria-labelledby/describedby, 2 px --color-primary border, focus trap reused from features/voice/ui/useFocusTrap, Escape = decline, focus back to the opener"
    - "Provider transparency: providerBadge(code, {local, zdr}) → the three badge strings, unknown code falls back to the neutral external badge"

key-files:
  created:
    - frontend/src/features/ai/api.ts
    - frontend/src/features/ai/api.test.ts
    - frontend/src/features/ai/useAiConsent.ts
    - frontend/src/features/ai/useAiConsent.test.ts
    - frontend/src/features/ai/ConsentGate.tsx
    - frontend/src/features/ai/ConsentGate.test.tsx
    - frontend/src/features/ai/CrisisBlock.tsx
    - frontend/src/features/ai/CrisisBlock.test.tsx
    - frontend/src/features/ai/ai.css
    - frontend/src/i18n/pt-BR/ai.ts
    - frontend/src/features/settings/AiCard.tsx
    - frontend/src/features/settings/AiCard.test.tsx
  modified:
    - frontend/src/i18n/pt-BR.ts
    - frontend/src/i18n/i18n.test.ts
    - frontend/src/features/settings/SettingsPage.tsx
    - frontend/src/features/settings/SettingsPage.test.tsx
    - frontend/src/features/settings/settings.css

key-decisions:
  - "ensure() fetches the status while consent is unknown (given === null) and only then decides: a known-given user never sees the gate, a known-declined user sees it at once"
  - "The 403 inside runAi opens the gate through ensure() (one gate per ask, a 403 while it is already open never opens a second one) and retries once; a decline answers 'consent'"
  - "The crisis shape is detected on the raw response before the schema parse (one internal AiCrisis exception), so every feature call keeps a plain value schema"
  - "Mounting: SettingsPage mounts <AiCard /> and <ConsentGate />; the note sheet (04-03) and the Pauta (04-04) mount their own <ConsentGate /> — the store guarantees one open gate at a time"
  - "Dates in the card are pt-BR (Intl.DateTimeFormat('pt-BR'))"

patterns-established:
  - "Every AI feature: const ai = useAiConsent(); ai.ensure() before the call (or rely on runAi's 403 path), then switch on outcome.reason → CrisisBlock / status.refused (role=alert) / status.error (role=alert)"
  - "Dialog mechanics: role=alertdialog + aria-modal + aria-labelledby (+ aria-describedby when there are facts), useFocusTrap, Escape = the quiet action, focus back to the opener"
  - "Strings: every PT-BR string in src/i18n/pt-BR/ai.ts, ✦ and › inside literals only (check:i18n is a hard gate)"

requirements-completed: [AIS-04, PRV-04, PRV-05]

coverage:
  - id: D1
    description: "Typed AI client with the runAi outcome wrapper and the seven calls over the 04-01 contracts"
    requirement: AIS-04
    verification:
      - kind: unit
        ref: "frontend/src/features/ai/api.test.ts (31 tests: status parse, 204 consent/revoke, each call's path/method/schema, 403 → consent + one retry, crisis, 422 refused, other errors, 403 while the gate is open)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Consent store + highlighted ConsentGate + CrisisBlock"
    requirement: PRV-05
    verification:
      - kind: unit
        ref: "frontend/src/features/ai/useAiConsent.test.tsx (26 tests: unknown → null, ensure given/declined/unknown, accept path, decline path, failed request keeps the gate open, revoke, refresh)"
        status: pass
      - kind: unit
        ref: "frontend/src/features/ai/ConsentGate.test.tsx (14) and CrisisBlock.test.tsx (7)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Ajustes › IA transparency card with the consent row and the revoke confirm"
    requirement: PRV-04
    verification:
      - kind: unit
        ref: "frontend/src/features/settings/AiCard.test.tsx (15 tests: provider row + badges, transcription row, consent states, revoke → confirm → revoked → Autorizar a IA opens the gate) and SettingsPage.test.tsx (the card after Privacidade)"
        status: pass
    human_judgment: false

duration: 70min
completed: 2026-12-24
status: complete
---

# Phase 4: Contained AI — Plan 04-02 (frontend foundation) Summary

The frontend has the foundation every AI feature shares: one typed client whose every call answers an outcome (`ok`, `consent`, `crisis`, `refused`, `error`), a consent store that shows the highlighted LGPD gate on the first AI tap and records the choice on the server, the `CrisisBlock` with the CVV 188, and the Ajustes › IA card with the provider transparency and the one-tap revocation.

## Performance

- **Duration:** 70 min (subagent; verified and summarized in the orchestrator's turn)
- **Completed:** 2026-12-24
- **Tasks:** 3
- **Files modified:** 17 (12 created, 5 modified)

## Accomplishments

- `features/ai/api.ts`: the seven calls and `runAi` — a 403 `ai_consent_required` opens the gate once and retries exactly once after acceptance; `{crisis: true}` → `crisis`; 422 `ai_output_refused` → `refused`; everything else → `error`. **No new package** (D-11: zod was already in).
- `useAiConsent()` + `<ConsentGate />`: the highlighted dialog (2 px primary border, three facts, legal line, focused `Entendi e autorizo`, Escape = `Agora não`, focus back to the opener, `Registrando…` while saving, error copy that never fakes an "authorized" state), reading the store so it mounts once per surface.
- `CrisisBlock`: the factual CVV block (`Um apoio agora`, `tel:188`, therapist line) and nothing else.
- Ajustes › IA card: provider and transcription rows with badges (external ZDR / external / local, neutral fallback), consent row, hint, inline revoke confirm, `Autorizar a IA`.
- Gates: `npx vitest run` → **547 passed** (444 before); `tsc --noEmit`, `eslint .`, `prettier --check .`, `check:i18n` clean; 0 hex/rgb literals in `ai.css` and `settings.css`.

## TDD evidence (RED → GREEN → REFACTOR)

**Task 1 — API client + runAi + strings.** RED (`/tmp/opencode/04-02-red-task1.log`): `TypeError: Cannot read properties of undefined (reading 'status')` — `Test Files 2 failed (2)`, `Tests 3 failed | 4 passed (7)`. GREEN: `api.test.ts` + `i18n.test.ts` pass. REFACTOR: one `parseWith(schema)` helper and one `postFeature` path shared by the six POST calls.

**Task 2 — Consent store + ConsentGate + CrisisBlock.** RED (`/tmp/opencode/04-02-red-task2.log`): `TransformPluginContext.error` (the modules did not exist) — `Test Files 4 failed (4)`, `Tests no tests`. GREEN: `useAiConsent.test.ts`, `ConsentGate.test.tsx`, `CrisisBlock.test.tsx` pass; CSS literal grep 0. REFACTOR: the gate's trap wiring reuses `useFocusTrap`; the store exposes plain actions that never change identity.

**Task 3 — Ajustes › IA card.** RED (`/tmp/opencode/04-02-red-task3.log`): `TestingLibraryElementError: Unable to find role="heading" and name "Ajustes"` — `Test Files 2 failed | 1 passed (3)`, `Tests 2 failed | 6 passed (8)`. GREEN: `AiCard.test.tsx` + `SettingsPage.test.tsx` pass; `check:i18n`, tsc, eslint, prettier clean. REFACTOR: a small `Row` helper inside the card.

## Files Created/Modified

- `frontend/src/features/ai/api.ts` (+ test) — the typed client, the outcome wrapper, the seven calls, `providerName`/`providerBadge`.
- `frontend/src/features/ai/useAiConsent.ts` (+ test) — the store (`useSyncExternalStore`), `ensure/accept/decline/revoke/refresh`, the opener for focus return.
- `frontend/src/features/ai/ConsentGate.tsx` (+ test) — the highlighted consent dialog.
- `frontend/src/features/ai/CrisisBlock.tsx` (+ test) — the factual CVV block.
- `frontend/src/features/ai/ai.css` — `.ai-consent*`, `.ai-crisis*` in tokens.
- `frontend/src/i18n/pt-BR/ai.ts` — `consent`, `status`, `crisis`, `settings`, `providers`; `pt-BR.ts` registers it; `i18n.test.ts` asserts it.
- `frontend/src/features/settings/AiCard.tsx` (+ test) — the transparency card with revoke; `SettingsPage.tsx` (+ test) mounts `<AiCard />` and `<ConsentGate />`; `settings.css` the card styles.

## Decisions Made

- `ensure()` resolves the unknown state by fetching the status first; a known-given user never sees the gate.
- The crisis marker is detected on the raw body before the schema parse, so the feature schemas stay plain.
- `<ConsentGate />` reads the store: mount one per surface (Ajustes now; the note sheet and the Pauta in 04-03/04-04).

## Deviations from Plan

- The plan listed `ConsentGate` props (`open`, `onAccept`, `onDecline`, `status`); implemented as a store-reading component with no props so a surface only has to mount it — simpler for plans 04-03/04-04.
- The store exposes `accept()`, `refresh()` and `saving`/`revokedAt`/`opener` beyond the plan's five names, for the card's revoked state and the gate's busy copy.

## Hand-off for 04-03 / 04-04

```ts
import { useAiConsent } from '@/features/ai/useAiConsent';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { CrisisBlock } from '@/features/ai/CrisisBlock';
import {
  runAi, organizeText, suggestTags, suggestConnections,
  localPatterns, synthesizePattern, askQuestions, groupAgendaThemes,
  type AiOutcome, type AiRefusal,
} from '@/features/ai/api';

const ai = useAiConsent();
// ai.given: boolean | null (null = unknown) — disable ✦ buttons with strings.ai.status.consentRequired when false
// ai.ensure(): Promise<boolean> — call before the request (or rely on runAi's 403 path)
const outcome: AiOutcome<OrganizeResult> = await organizeText(noteId, text);
// outcome.ok ? outcome.value : outcome.reason ('consent' | 'crisis' | 'refused' | 'error')
```

- `OrganizeResult {body}`, `TagsResult {tags}`, `ConnectionsResult {suggestions: [{note_id, reason}]}`, `LocalPatternsResult {local: LocalPattern[]}` with `LocalPattern {kind: 'tag'|'linked', tag, count, weeks, note_ids}`, `SynthesisResult = LocalPatternsResult & {synth, note_ids}`, `QuestionsResult {questions: string[1..2]}`, `ThemesResult {groups: [{title, note_ids}]}`.
- `localPatterns(noteId)` is the GET (no consent, no provider call: the radar on open); `synthesizePattern(noteId)` the POST.
- Render: `reason === 'crisis'` → `<CrisisBlock />`; `'refused'` → `strings.ai.status.refused` in `role="alert"`; `'error'` → `strings.ai.status.error` in `role="alert"`; `'consent'` → nothing more (the gate was declined; the buttons stay disabled with `strings.ai.status.consentRequired`).
- Mount `<ConsentGate />` once in `NoteSheet` (04-03) and in `AgendaView`/`SessionsPage` (04-04).
- `strings.ai` keys: `consent.{eyebrow,title,sendTitle,sendBody,whoTitle,whoBodyExternal,whoBodyLocal,neverTitle,neverBody,legal,accept,decline,saving,error}`, `status.{refused,error,consentRequired}`, `crisis.{title,lead,phone,phoneHref,phoneHint,therapist}`, `settings.{…}`, `providers.{groq,openrouter,'ollama-local',fake}`; `providerName(code)`, `providerBadge(code, {local, zdr})` from `api.ts`.
