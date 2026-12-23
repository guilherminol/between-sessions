---
phase: "01"
slug: "foundation-text-capture"
status: draft
shadcn_initialized: false
preset: none
created: "2026-12-23"
---

# Phase 01 — UI Design Contract

> Visual and interaction contract for the Phase 1 frontend (Inbox with text capture, Sessões preview, Ajustes, login/setup). Written from the approved Sketch 001 Variant D and `.planning/sketches/themes/default.css`; the UI-consideration probe ran on 2026-12-23 (11 surfaces, 51 applicable considerations).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no shadcn; the approved sketches are plain HTML + CSS) |
| Preset | not applicable |
| Component library | none — hand-ported components from Sketch 001, plain CSS over custom properties |
| Icon library | none — inline SVG glyphs only (mic, check, chevron, lock); no icon font, no external requests |
| Font | system stacks from the tokens: serif `Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif` for prompts, note titles and headings; sans `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif` for UI; mono stack reserved for the raw-transcript toggle (Phase 2) |

---

## Component Inventory

Could not enumerate: no component package is installed (`Tool: none`). The table below is a non-exhaustive list of the components this phase creates, ported from `.planning/sketches/001-direcao-visual-e-layout/index.html` (Variant D) and owned by plan 01-03 unless noted.

| Component | Import path | Notes |
|-----------|-------------|-------|
| `AppShell` | `src/features/shell/AppShell.tsx` | Header + scrollable content + bottom tab bar; applies `tokens.css` variables |
| `AppHeader` | `src/features/shell/AppHeader.tsx` | App name in serif + today's date (pt-BR) |
| `TabBar` | `src/features/shell/TabBar.tsx` | `Caderno` / `Sessões` / `Ajustes`; fixed bottom, 3 equal tabs, safe-area padding |
| `NoteComposer` | `src/features/inbox/NoteComposer.tsx` | Prompt, borderless textarea, `Salvar` + `Escrever`/`Falar nota` row (`.ed-capture`, `.ed-bar`) |
| `VoiceButton` | `src/features/inbox/VoiceButton.tsx` | Disabled in Phase 1 with the "em breve" hint (`.ed-mic`, `.voice-dot`) |
| `NoteCard` | `src/features/inbox/NoteCard.tsx` | Dated card (`.ed-note`): date + status chip, serif title, preview text, footer |
| `NoteList` | `src/features/inbox/NoteList.tsx` | Date-ordered list with empty/loading/error states |
| `SyncIndicator` | `src/features/inbox/SyncIndicator.tsx` | Chip per card: `no celular` / `sincronizando…` / none |
| `SessionsPage` | `src/features/sessions/SessionsPage.tsx` | Clean initial/preview state for Phase 3 (`.sess-header` styling) |
| `SettingsPage` | `src/features/settings/SettingsPage.tsx` | Layout hosting `SettingsAuthPanel` + privacy placeholder note |
| `SettingsAuthPanel` | `src/features/auth/SettingsAuthPanel.tsx` | Passkeys, change password, logout (plan 01-02) |
| `LoginPage` | `src/features/auth/LoginPage.tsx` | Password login, passkey button, setup flow (plan 01-02) |
| `ErrorBanner` | `src/features/shell/ErrorBanner.tsx` | Calm alert with retry (`.ed-type` button style) |
| `Button`, `TextField` | `src/components/ui/{Button,TextField}.tsx` | Primitive `.ed-type` button and bordered input styled by tokens |

---

## Spacing Scale

Declared values (multiples of 4, from `themes/default.css`):

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | 4px | Icon gaps, chip padding |
| `--space-2` | 8px | Inline gaps, chip-to-text |
| `--space-3` | 12px | Card internal padding (compact), list rhythm |
| `--space-4` | 16px | Default element spacing, screen padding |
| `--space-6` | 24px | Section breaks, composer to list |
| 32px (`calc(var(--space-6) + var(--space-2))`) | 32px | Login/setup vertical rhythm |

Exceptions: bottom safe area (`env(safe-area-inset-bottom)`) added to the tab bar; 9–11 px odd values from the sketch are rounded to the scale above.

---

## Typography

| Role | Size | Weight | Line Height | Family |
|------|------|--------|-------------|--------|
| Display (Inbox prompt, login/setup headings) | 22px | 600 | 1.25 | serif |
| Heading (note title, panel titles) | 17px | 600 | 1.3 | serif |
| Body (note text, settings text) | 15px | 400 | 1.5 | sans |
| Label (buttons, tabs, chips, dates) | 12px | 500 | 1.4 | sans |
| Caption (hints, "em breve", counts) | 11px | 500 | 1.3 | sans, muted color |

Minimum body 15 px and label 12 px keep AA contrast and iOS legibility; nothing below 11 px.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#F7F4EE` (`--color-bg`) | App background |
| Secondary (30%) | `#FFFDF9` (`--color-surface`) and `#EFE9DF` (`--color-surface-subtle`) | Note cards, composer, tab bar, chips |
| Accent (10%) | `#8E5238` (`--color-primary`, hover `#75422C`, soft `#F5EAE4`, text `#7A432C`) | Primary buttons (`Salvar`, `Entrar`, `Criar meu acesso`), the active tab indicator, the focus ring, links |
| Secondary accent | `#3F6352` on `#EAF1EC` (`--color-secondary-*`) | Sage chips: "Para levar", connection links |
| Destructive | `#A94B3E` (`--color-danger`) | "Remover passkey", "Encerrar sessões" only |
| Text | `#26221E` (`--color-text`), muted `#6E655B` (`--color-text-muted`) | Body and captions |
| Border | `#E5DDD0` (`--color-border`) | Card borders, inputs |

Accent reserved for: primary action buttons, active tab indicator, focus ring, inline links. Never for note text, cards or backgrounds.

---

## Copywriting Contract

All copy in PT-BR, stored in `src/i18n/pt-BR/*.ts` (D-07). Tone: calm, short, no exclamation marks, no "AI" words.

| Element | Copy |
|---------|------|
| Inbox prompt | O que passou pela cabeça agora? |
| Primary CTA (Inbox) | Salvar nota |
| Secondary CTA (Inbox) | Escrever · Falar nota (em breve) |
| Empty state heading (Inbox) | Nada por aqui ainda |
| Empty state body (Inbox) | Quando um pensamento passar, escreva aqui. Ele fica guardado com a data de hoje. |
| Empty state heading (Sessões) | Suas sessões chegam na próxima fase |
| Empty state body (Sessões) | A pauta viva, a linha do tempo e o registro pós-sessão vão morar aqui. Por enquanto, há {n} nota(s) para levar. |
| Empty state heading (Ajustes › passkeys) | Nenhuma passkey cadastrada |
| Empty state body (Ajustes › passkeys) | Use a biometria do celular para entrar sem digitar a senha. |
| Login heading | Entre Sessões |
| Login CTA | Entrar · Entrar com passkey |
| Login error | Senha incorreta. · Não foi possível verificar a passkey. Tente de novo. |
| Setup heading | Criar meu acesso |
| Setup step 1 | Escolha uma senha de acesso · Confirmar senha · Continuar |
| Setup step 2 | Cadastrar uma passkey · Agora não |
| Error state (network) | Sem conexão. Sua nota está segura no celular e sincroniza sozinha quando a internet voltar. |
| Error state (generic) | Algo deu errado. Tentar de novo. |
| Sync chips | no celular · sincronizando… |
| Destructive confirmation | Remover passkey: você ainda poderá entrar com a senha. Confirmar? · Sair: encerra esta sessão neste dispositivo. · Encerrar todas as sessões: você precisará entrar de novo em todos os dispositivos. |
| Privacy placeholder (Ajustes) | Exportar, apagar e ver para onde vai cada dado chegam em uma próxima fase. |

---

## UI Considerations

Applicable state considerations resolved: 40 covered, 11 backstop, 0 unresolved — 51 raised by the probe on 11 surfaces (2026-12-23). Element kinds: composer and login are `form`; the note list, sync chip and passkey list are `list-collection`; the tab bar is `nav`; icons are `media`; the voice button and the settings panel are `interactive-control`; the header, sessions preview and banner are `static-content`.

| Category | Element(s) | Status | Resolution / Reason |
|----------|------------|--------|---------------------|
| empty | inbox-composer | ✅ covered | `Salvar nota` stays disabled until the body has at least one non-whitespace character; the prompt is always visible above the empty textarea |
| loading | inbox-composer | ✅ covered | During an online save the button shows a disabled `Salvando…` label until the request settles; offline saves never block |
| error | inbox-composer | ✅ covered | On network failure the text is kept, the calm network banner appears and the note moves to the outbox with the `no celular` chip |
| partial | inbox-composer | ✅ covered | A non-empty draft is restored into the composer on reopen; a whitespace-only draft is discarded |
| long-text | inbox-composer | 🧪 backstop | A 10,000-character note without line breaks wraps inside the textarea and the card with no horizontal scroll at 390 px |
| empty | inbox-note-list | ✅ covered | Zero notes render the `Nada por aqui ainda` heading and body from the Copywriting Contract |
| loading | inbox-note-list | ✅ covered | While notes load the list region carries `aria-busy="true"` and no spinner; the composer stays usable |
| error | inbox-note-list | ✅ covered | A failed `GET /api/notes` shows the banner with `Tentar de novo` and keeps the last rendered list |
| populated | inbox-note-list | 🧪 backstop | With 20 notes the dated cards read as a calm list at 390 px with 12 px gaps and serif titles |
| partial | inbox-note-list | ✅ covered | Outbox notes render in date order with synced notes, marked `no celular`, using their client date |
| overflow | inbox-note-list | ✅ covered | Card previews clamp at 3 lines with an ellipsis and expand on tap |
| zero-one-many | inbox-note-list | ✅ covered | One note renders one card; the header shows no counts in Phase 1 |
| loading | tab-bar | ✅ covered | Tabs are synchronous client-side navigation; no loading state is rendered |
| error | tab-bar | ✅ covered | A failing API call inside a tab never hides or disables the tabs; the error stays in the page body |
| overflow | tab-bar | 🧪 backstop | Three tabs fit at 320 px with equal widths and no horizontal scroll |
| long-text | tab-bar | ✅ covered | Tab labels come from i18n and ellipsize on one line (`text-overflow: ellipsis`) |
| empty | login-form | ✅ covered | `Entrar` is disabled until the password is non-empty; `Entrar com passkey` is enabled whenever a passkey exists |
| loading | login-form | ✅ covered | Submit shows a disabled `Entrando…` label while in flight |
| error | login-form | ✅ covered | Wrong password shows `Senha incorreta.` in a `role="alert"` line; passkey failure shows its own copy |
| partial | login-form | ✅ covered | Setup step 1 enables `Continuar` only when password and confirmation match; step 2 offers `Agora não` |
| long-text | login-form | 🧪 backstop | Error copy wraps inside the 360 px form column |
| loading | sessions-preview | ✅ covered | Static copy renders immediately; the count appears when the request settles and the sentence reads with or without it |
| error | sessions-preview | ✅ covered | If the count fails the static copy remains and no banner is shown on this tab |
| overflow | sessions-preview | 🧪 backstop | Long static copy wraps within the content padding at 320 px |
| long-text | sessions-preview | 🧪 backstop | A three-digit count does not break the sentence layout |
| empty | sync-indicator | ✅ covered | Synced notes show no chip; the chip exists only for `no celular` and `sincronizando…` |
| loading | sync-indicator | ✅ covered | `sincronizando…` is shown while the outbox item is in flight |
| error | sync-indicator | ✅ covered | On a failed sync the chip returns to `no celular` and the network banner appears |
| populated | sync-indicator | ✅ covered | After sync the chip disappears and the card keeps the client date |
| partial | sync-indicator | ✅ covered | A note with an already-synced `client_id` is never re-queued |
| overflow | sync-indicator | ✅ covered | Chip text is short fixed i18n copy with `white-space: nowrap` |
| zero-one-many | sync-indicator | ✅ covered | With 5 queued notes each card shows its own chip; no global indicator in Phase 1 |
| loading | voice-button | ✅ covered | The button is disabled with `aria-disabled="true"` and the `em breve` hint; no loading state |
| error | voice-button | ✅ covered | The disabled button never shows an error and is not activated by keyboard |
| long-text | voice-button | 🧪 backstop | `Falar nota (em breve)` fits on one line at 320 px next to `Escrever` |
| empty | settings-auth-panel | ✅ covered | No passkey registered shows the heading and body from the Copywriting Contract plus `Cadastrar passkey` |
| loading | settings-auth-panel | ✅ covered | The credential list shows `Carregando…` with `aria-busy="true"` |
| error | settings-auth-panel | ✅ covered | Failures show inline `role="alert"` copy under the panel |
| populated | settings-auth-panel | ✅ covered | Each credential row shows a name and `Remover`; the password row offers `Alterar senha` |
| partial | settings-auth-panel | ✅ covered | Removing the last passkey is allowed (password remains); removing the password is never offered |
| overflow | settings-auth-panel | 🧪 backstop | Long credential names ellipsize in their row |
| zero-one-many | settings-auth-panel | ✅ covered | Copy is identical with zero, one or many passkeys (no plural forms) |
| long-text | settings-auth-panel | 🧪 backstop | Dates and counts fit the row without wrapping |
| unclassified | app-header | ✅ covered | Manual review: the header renders the app name in serif and today's date via `Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })`; no other state applies |
| loading | error-banner | ✅ covered | The banner is never shown during loading, only after a failure |
| error | error-banner | ✅ covered | `role="alert"` banner with the contract copy and `Tentar de novo`; dismissed on the next success |
| long-text | error-banner | 🧪 backstop | Banner copy wraps; the icon keeps its 20 px box |
| empty | pwa-icons | ✅ covered | The manifest lists 192, 512 and maskable 512 PNGs and `apple-touch-icon.png`; every file exists in `public/` |
| loading | pwa-icons | ✅ covered | Icons are static precached assets; no loading state |
| error | pwa-icons | ✅ covered | A missing icon makes the manifest fetch fail in `e2e/pwa.spec.ts` |
| populated | pwa-icons | 🧪 backstop | Icons render crisply at the iOS sizes and on the Android splash |

<!-- Status vocabulary (locked by probe-core projectTruths):
     ✅ covered   → a plain truth string lifted into must_haves.truths
     🧪 backstop  → a flat scalar { statement, verification: backstop }; at verify time, no explicit
                    evidence → insufficient_spec → human_needed (never a silent pass, #1154)
     ⚠ unresolved → an explicit planner assumption (surfaced, never silently dropped)
     Rows are REPLACED (not appended) on a probe re-run — idempotent. -->

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| none | none | not required (no third-party UI registry; all components are hand-ported from the approved sketches) |

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS — every state has specific PT-BR copy in the contract
- [ ] Dimension 2 Visuals: PASS — surfaces map to Sketch 001 Variant D classes
- [ ] Dimension 3 Color: PASS — 60/30/10 with Castanho reserved for primary actions, active tab and focus
- [ ] Dimension 4 Typography: PASS — 4 roles, minimum 11 px, serif/sans from the tokens
- [ ] Dimension 5 Spacing: PASS — 4/8/12/16/24 scale, safe-area exception documented
- [ ] Dimension 6 Registry Safety: PASS — no registry
- [ ] Dimension 7 Inventory Provenance: PASS — "Could not enumerate" line present (no component package)

**Approval:** pending
