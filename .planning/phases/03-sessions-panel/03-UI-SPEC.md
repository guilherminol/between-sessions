# Phase 03 — UI Design Contract

**Source of truth:** Sketch 007 (`.planning/sketches/007-painel-sessoes-fase-3/`, harness 59/59, axe 0 violations in Claro and Cacau), Sketches 001 D, 002 A, 003 A+C, 004 A, 006 C, and `03-CONTEXT.md` (D-01…D-09).

## Design System

- Tokens only: `styles/tokens.css` (Claro + Cacau blocks). No hex/rgb literal in feature CSS. New surfaces inherit `color-scheme` per appearance.
- Type: serif (`--font-serif`) for the patient's words (titles, note text, session cards, "O que ficou"); sans for the interface; mono only for the raw transcript.
- Spacing: 4/8/12/16/20/24; cards `--radius-lg` (18), inner controls `--radius-md` (12); 44 px touch targets; 24 px between sections (Ajustes rhythm, Sketch 006).
- Surfaces: `--color-surface` cards with `--color-card-border`; drawers are Sketch 002 A bottom sheets (`.vs-sheet`, `--scrim`, 22 px top radius, handle).

## Component Inventory

| # | Component | File (feature) | Surface | Notes |
|---|---|---|---|---|
| C1 | Segmented view `Pauta \| Linha do tempo` | `features/sessions/SessionsPage.tsx` | Sessões tab | `role="radiogroup"` + `role="radio"` buttons with `aria-checked`, roving tabindex, arrows apply (same as Ajustes › Aparência) |
| C2 | Agenda header `Sessão #N` + editable next date | `AgendaView.tsx` | Sessões › Pauta | date shown as text + `Editar`; edit mode shows `<input type="date">` + `Salvar data` / `Cancelar` |
| C3 | Combinados da semana checklist | `AgendaView.tsx` | Pauta | native checkboxes (`accent-color: var(--color-primary)`), `PATCH /api/commitments/{id}` on toggle |
| C4 | Agenda item card | `AgendaView.tsx` | Pauta | `<button class="ed-note agenda-item">` — the card content IS the accessible name (no `aria-label`); chips `Para levar` / `Rolou da #N-1` / `no celular` |
| C5 | `Fechar sessão` CTA | `AgendaView.tsx` | Pauta | primary button, full width, hint under it |
| C6 | Search bar + tag chips | `TimelineView.tsx`, `features/inbox/InboxPage.tsx` | Timeline, Caderno | `role="search"`, `<input type="search">` labeled, chips `aria-pressed`, `Limpar` |
| C7 | Session card (timeline) | `SessionCard.tsx` | Linha do tempo | `Sessão #N` + date + mood; triage summary; *O que ficou* (text → `Editar` → textarea → `Salvar`); commitments with checkboxes |
| C8 | Note sheet container | `features/notes/NoteSheet.tsx` | over any tab | `role="dialog" aria-modal="true" aria-labelledby`, focus trap (`useFocusTrap` from voice), Escape closes (not while saving) |
| C9 | Status pill + menu | `StatusMenu.tsx` | Note sheet top | `<button aria-haspopup="menu">` → `role="menu"` with 4 `role="menuitemradio" aria-checked`; closes on Escape/blur |
| C10 | Editable title/body | `NoteSheet.tsx` | Note sheet | view mode: serif text; `Editar` → two textareas (title ≤ 80, body ≤ 20 000) + `Salvar alterações` / `Cancelar`; `raw_transcript` never editable |
| C11 | Tag chips | reuse `features/voice/ui/TagEditor.tsx` | Note sheet | identical to the review sheet (capitalized, ✓, 10-tag limit) |
| C12 | Audio player | `AudioPlayer.tsx` | Note sheet | fetch → Blob URL → native `<audio controls>` inside a `.player` card; `Apagar só o áudio` → inline `role="alertdialog"` confirm |
| C13 | Connections block | `ConnectionsBlock.tsx` | Note sheet | list `↔ <title>` + date + "aparece nas duas folhas" + `Desvincular` |
| C14 | Delete note | `NoteSheet.tsx` | Note sheet bottom | discreet text button → `role="alertdialog"` confirm (mentions audio when kept) |
| C15 | Bottom bar | `NoteSheet.tsx` | Note sheet | `role="toolbar"`: `Texto bruto` (drawer), `Conectar` (drawer), `Pergunta IA` **disabled** with `<small>em breve</small>` and `title="Em breve (Fase 4)"` |
| C16 | Raw drawer | `RawDrawer.tsx` | drawer | mono, read-only; copy for typed notes without raw |
| C17 | Connect drawer | `ConnectDrawer.tsx` | drawer | search input + candidates (title, date, reason: `1 tag em comum` / `{n} tags em comum` / `trecho parecido`) + `Conectar` 1 tap; already linked → listed with `Desvincular` |
| C18 | Post-session flow | `features/sessions/PostSessionFlow.tsx` | over Sessões | `role="dialog"`; stepper of 3 buttons (`1 Pauta`, `2 O que ficou`, `3 Combinados`, 44 px tall, `aria-current="step"` on the active one) that jump to any step; top bar `‹ Voltar` (one step back, closes on step 1) · `Passo {step} de 3` · `Fechar` (leaves without saving); `Pular` everywhere; all navigation disabled while saving (owner decision 2026-12-24 after the real-phone check) |
| C19 | Triage 3-state per item | `PostSessionFlow.tsx` | step 1 | `role="radiogroup"` per item labelled `Destino de: {title}`; 3 `role="radio"` (`✓ Citado` / `→ Rola` / `· Não rolar`); live counter `aria-live="polite"` |
| C20 | Resonated + dictation + mood | `PostSessionFlow.tsx` | step 2 | textarea; `Ditar por voz` opens the Phase 2 `RecordingPanel` in a bottom sheet (fake mic in tests); mood pills `role="radiogroup"` single-select |
| C21 | Commitments step | `PostSessionFlow.tsx` | step 3 | list + input `Novo combinado…` + `Adicionar`; `Remover {text}` |

## Spacing Scale
As Sketch 007: Pauta sections stacked with 12 px (`gap: var(--space-3)`), cards 16 px inside; note sheet body 16/18 px; bottom bar 48 px buttons with 18 px safe bottom; drawers 12/16/26 px.

## Typography
`Sessão #N` 24/600 serif; section labels 12/500 uppercase tracking .06em; card titles 17/600 serif; note sheet title 24/600 serif; note text 16/1.6 serif; stepper 12/600; pills 12/600.

## Color
Status pill: `para_levar` = bordered neutral; `citado` = `--color-secondary-soft`/`--color-secondary-text`; `rola` = `--color-primary-soft`/`--color-primary-text`; `nao_rolar` = `--color-surface-subtle`/`--color-text-muted`. Triage radios checked: citado → `--color-secondary-text` bg + `--color-bg` text; rola → `--color-primary` + `--color-on-primary`; não rolar → `--color-text-muted` + `--color-bg` (all AA in both themes, see Sketch 007 harness).

## Copywriting Contract (PT-BR, every string lives in `src/i18n/pt-BR/*`)

### `notes.ts` (note sheet)
`title: 'Nota'` · `back: 'Voltar'` · `sourceVoice: 'voz'`, `sourceText: 'texto'` · `statusLabel: 'Status na pauta'` · `status: { para_levar: 'Para levar', citado: 'Citado', rola: 'Rola', nao_rolar: 'Não rolar' }` · `titleLabel: 'Título da nota'`, `bodyLabel: 'Texto da nota'` · `edit: 'Editar'`, `save: 'Salvar alterações'`, `cancel: 'Cancelar'`, `saving: 'Salvando…'`, `saveError: 'Não foi possível salvar. Tente de novo.'` · `audioSection: 'Áudio guardado'`, `audioHint: 'Carregado sob demanda; nunca fica no cache do app.'`, `eraseAudio: 'Apagar só o áudio'`, `eraseAudioBody: 'Apagar o áudio guardado desta nota? O texto continua igual.'`, `eraseAudioConfirm: 'Apagar só o áudio'`, `eraseAudioError: 'Não foi possível apagar o áudio. Tente de novo.'`, `audioError: 'Não foi possível carregar o áudio. Tente de novo.'` · `connectionsSection: 'Conexões'`, `connectionsEmpty: 'Nenhuma conexão ainda. Use Conectar na barra abaixo.'`, `unlink: 'Desvincular'`, `linkedHint: 'aparece nas duas folhas'` · `deleteNote: 'Excluir nota'`, `deleteBody: 'Excluir esta nota? Isso não dá para desfazer.'`, `deleteBodyAudio: 'Excluir esta nota? O áudio guardado também será apagado. Isso não dá para desfazer.'`, `deleteConfirm: 'Excluir'`, `deleteError: 'Não foi possível excluir. Tente de novo.'` · `barRaw: 'Texto bruto'`, `barConnect: 'Conectar'`, `barAsk: 'Pergunta IA'`, `barAskSoon: 'em breve'`, `barAskTitle: 'Em breve (Fase 4)'` · `rawTitle: 'Transcrição bruta'`, `rawHeading: 'Texto bruto · imutável'`, `rawNone: 'Esta nota foi digitada, não gravada: não há texto bruto.'`, `close: 'Fechar'` · `connectTitle: 'Conectar com outra nota'`, `connectSearchLabel: 'Buscar nota para conectar'`, `connectPlaceholder: 'Buscar por título ou trecho…'`, `connectHint: 'Sugeridas localmente: tags em comum primeiro, depois busca.'`, `connectOne: '1 tag em comum'`, `connectOther: '{n} tags em comum'`, `connectSnippet: 'trecho parecido'`, `connectAction: 'Conectar'`, `connectNone: 'Nenhuma candidata.'`, `connectError: 'Não foi possível conectar. Tente de novo.'`, `unlinkError: 'Não foi possível desvincular. Tente de novo.'`

### `sessions.ts` (agenda + timeline + post-session)
`title: 'Sessões'` · `viewLabel: 'Visão das sessões'`, `viewAgenda: 'Pauta'`, `viewTimeline: 'Linha do tempo'` · `sessionNumber: 'Sessão #{n}'` · `nextAppointment: 'Próxima consulta: {date}'`, `nextAppointmentUndated: 'Próxima consulta: a definir'`, `nextAppointmentLabel: 'Data da próxima consulta'`, `editDate: 'Editar'`, `saveDate: 'Salvar data'`, `cancelDate: 'Cancelar'` · `commitmentsTitle: 'Combinados da semana'`, `commitmentsHint: 'Marque durante a semana.'`, `commitmentsEmpty: 'Nenhum combinado para esta semana.'` · `itemsTitle: 'Para levar · {n}'`, `rolledFrom: 'Rolou da #{n}'`, `itemsHint: 'Toque num item para abrir a nota.'` · `closeSession: 'Fechar sessão'`, `closeSessionHint: 'Abre o registro pós-sessão em 3 passos curtos.'` · `searchLabel: 'Buscar nas notas'`, `searchPlaceholder: 'Buscar nas notas…'`, `filterLabel: 'Filtrar por tag'`, `clearFilter: 'Limpar'` · `sinceTitle: 'Desde a última sessão · {date}'`, `sinceTitleUndated: 'Desde a última sessão'`, `previousTitle: 'Sessões anteriores'` · `triage: { citadoOne: '{n} citado', citadoOther: '{n} citados', rolaOne: '{n} rola', rolaOther: '{n} rolam', naoRolar: '{n} não rolar' }` (joined with ` · `) · `resonatedLabel: 'O que ficou ressoando'`, `commitmentsLabel: 'Combinados'`, `edit: 'Editar'`, `save: 'Salvar'` · `mood: { mais_leve: 'Mais leve', pensativo: 'Pensativo', mexido: 'Mexido', cansado: 'Cansado' }` · `emptyTitle: 'Nada por aqui'`, `emptyBody: 'Nenhuma nota combina com a busca.'` · `loadError: 'Não foi possível carregar. Tente de novo.'`, `retry: 'Tentar de novo'` · `postSession: { title: 'Sessão #{n} · registro', back: 'Voltar', close: 'Fechar', stepOf: 'Passo {step} de 3', steps: ['Pauta', 'O que ficou', 'Combinados'], triageLabel: 'Destino de: {title}', citado: '✓ Citado', rola: '→ Rola', naoRolar: '· Não rolar', undecidedOne: '{n} sem decidir (rola sozinho)', undecidedOther: '{n} sem decidir (rolam sozinhos)', resonatedLabel: 'O que ficou ressoando', resonatedPlaceholder: 'Escreva o que ficou com você…', resonatedOptional: 'Opcional.', dictate: 'Ditar por voz', dictating: 'Gravando… pode falar', dictatingHint: 'Salvo no celular enquanto você fala.', dictationError: 'Não foi possível transcrever. Tente de novo.', moodLabel: 'Como você sai hoje?', commitmentsTitle: 'Combinados da semana', commitmentsEmpty: 'Nenhum combinado. Fica para a próxima pauta se você adicionar.', newCommitmentPlaceholder: 'Novo combinado…', addCommitment: 'Adicionar', removeCommitment: 'Remover {text}', commitmentTooLong: 'Cada combinado tem até 120 letras.', next: 'Continuar', skip: 'Pular', finish: 'Salvar e fechar a sessão', saving: 'Salvando…', saved: 'Sessão #{n} registrada.', saveError: 'Não foi possível salvar o registro. Tente de novo.' }`

### `inbox.ts` (additions)
`searchLabel: 'Buscar nas notas'`, `searchPlaceholder: 'Buscar nas notas…'`, `filterLabel: 'Filtrar por tag'`, `clearFilter: 'Limpar'`, `noResultsTitle: 'Nada por aqui'`, `noResultsBody: 'Nenhuma nota combina com a busca.'`

## UI Considerations

1. **Tapping an agenda item opens the note sheet** (D-03): the Pauta never shows a status control; the only hint is `itemsHint`.
2. **Pending items roll automatically**: the agenda lists `para_levar` first (date desc) then `rola` items with the chip `Rolou da #N-1`; after `Salvar e fechar a sessão` the agenda shows `Sessão #N+1` with the new commitments and the rolled items.
3. **Search is server-side** (`GET /api/notes?q=&tag=`), debounced 250 ms, with `Limpar`; the tag chips come from `GET /api/tags` (most used first, max 12 chips).
4. **Note sheet editing is explicit**: `Editar` → textareas → `Salvar alterações`; leaving with unsaved edits asks nothing (the button pair is the only exit besides `Voltar`, which discards — say so in `title`).
5. **Audio player**: native `<audio controls>` with the Blob URL; the card shows `Áudio guardado` + hint; `Apagar só o áudio` with a confirm that names the consequence.
6. **Deletion**: discreet text button at the bottom of the sheet; the confirm dialog mentions the kept audio when present.
7. **Pergunta IA**: disabled with "em breve" — never hidden, never enabled (Phase 4).
8. **Post-session**: every step has `Pular`; `Pular` on the last step finishes; the counter uses PT-BR plurals; dictation reuses the recorder UI (auto-pause copy stays). Navigation never loses an answer: `‹ Voltar` goes back one step (and closes the flow on step 1), the stepper buttons jump straight to any step, `Fechar` (top right, discreet) leaves without saving from any step; a step change scrolls back to the top. Any media failure of the kept-audio player shows `audioError` instead of a silent broken `<audio>` (the CSP carries `media-src 'self' blob:` for it).
9. **Timeline editing**: `Editar` on a session card turns *O que ficou* into a textarea and shows `Salvar`; commitments checkboxes stay toggleable.
10. **Empty states**: agenda without items (`Nada por aqui` + body), search without results, timeline without sessions (only *Desde a última sessão*).
11. **Both themes**: all states verified by axe in Claro and Cacau (e2e), including the drawers and the dialogs.

## Accessibility Contract

- Segmented controls and triage groups: `role="radiogroup"` + `role="radio"` + `aria-checked`, roving tabindex, arrows/Home/End apply (copy from `AppearanceCard`).
- Cards that open the sheet: content = accessible name; **no `aria-label`** (axe `label-content-name-mismatch`).
- Menus: `aria-haspopup="menu"`, `role="menu"`, `role="menuitemradio"`; Escape closes and returns focus.
- Confirmations: `role="alertdialog"` + `aria-labelledby`, buttons `Excluir`/`Cancelar` or `Apagar só o áudio`/`Cancelar`.
- Live regions: triage counter `aria-live="polite"`; dictation state `role="status"`; saved toast `role="status"`.
- Focus: the sheet and the flow trap focus (`useFocusTrap`); drawers trap focus; focus returns to the opener on close.
- Touch targets ≥ 44 px; contrast AA in both themes (tokens).
- Disabled `Pergunta IA` keeps `aria-disabled` and an accessible "em breve".

## Registry Safety

No new dependencies (see `03-RESEARCH.md` § 3): React 19, react-router, zod, idb, FastAPI, SQLAlchemy, Alembic, pydantic, cryptography only. Native `<audio>`, `<input type="date">`, `<input type="search">`.

## Checker Sign-Off

- Every surface in `03-CONTEXT.md` D-01…D-09 maps to C1–C21 and to e2e coverage in `03-05-PLAN.md`.
- Strings: 100% in `src/i18n/pt-BR` (`check:i18n` is a hard gate in `npm test`).
