# Phase 04 — UI Design Contract

**Source of truth:** Sketch 008 (`.planning/sketches/008-ia-contida-fase-4/`, harness 71/71, axe 0 violations in Claro and Cacau), Sketches 002 A (bottom sheets), 003 A+C (note sheet), 006 C (Cacau + Ajustes), 007 (Pauta as shipped) and `04-CONTEXT.md` (D-01…D-07).

## Design System

- Tokens only: `styles/tokens.css` (Claro + Cacau blocks). No hex/rgb literal in feature CSS. Every new surface inherits `color-scheme` per appearance.
- Type: serif (`--font-serif`) for the patient's words and for the AI's text outputs (organized preview, pattern synthesis, reflective questions); sans for the interface; italic serif for a connection reason.
- Spacing: 4/8/12/16/20/24; cards `--radius-lg` (18), inner controls `--radius-md` (12); 44 px touch targets; Ajustes cards breathe with 24 px between them (Sketch 006).
- Surfaces: `--color-surface` cards with `--color-card-border`; drawers are Sketch 002 A bottom sheets (`.vs-*` classes, `--scrim`); the consent dialog is a centred card over the sheet with a **2 px `--color-primary` border** (highlighted consent, LGPD art. 11, I).
- AI affordance: the `✦` glyph (U+2726) precedes every AI-triggering button; busy buttons keep their shape and read `<verbo>…` with `aria-busy="true"`.

## Component Inventory

| # | Component | File (feature) | Surface | Notes |
|---|---|---|---|---|
| C1 | Consent gate | `features/ai/ConsentGate.tsx` | over any AI action | `role="alertdialog" aria-modal="true" aria-labelledby` + `aria-describedby`; eyebrow, serif title, three bold-lead facts, legal line; primary `Entendi e autorizo` (focused first) + quiet `Agora não`; Escape = `Agora não`; `aria-busy` while `POST /api/ai/consent`; follows the provider (external vs local copy) |
| C2 | Ajustes › IA card | `features/settings/AiCard.tsx` | Ajustes | rows `Provedor de IA` and `Transcrição de voz` with a badge (`API externa · sem retenção (ZDR)` / `API externa` / `Local · nada sai do servidor`), row `Consentimento` (`Autorizado em {date}` / `Revogado em {date}` / `Ainda não autorizado`), hint of what the AI does on demand, `Revogar consentimento` → inline `role="alertdialog"` confirm; revoked → `Autorizar a IA` opens C1 |
| C3 | AI action row | `features/notes/AiActions.tsx` | Note sheet | `✦ Organizar texto` · `✦ Sugerir tags` (secondary buttons); without consent both are `disabled` and the hint `consentDeclined` shows; `aria-busy` + `aiOrganizing…` while running |
| C4 | Organize preview | `features/notes/OrganizePreview.tsx` | Note sheet | `role="region" aria-label`; serif `textarea` (editable, ≤ 1.2 × input + 200), hint `O texto bruto nunca muda…`, `Descartar` / `Aceitar`; accept → `PATCH /api/notes/{id}` with `body` only, then the Phase 3 saved state |
| C5 | Tag suggestions | `features/notes/TagSuggestions.tsx` | Note sheet, inside the tags block | ghost chips (dashed) with `aria-label="Adicionar tag {tag}"` above/beside the patient's chips; one tap → solid chip via the existing `TagEditor` rules (capitalized, ≤ 10); `Dispensar` clears; hint `aiTagsHint` |
| C6 | Pattern radar | `features/notes/PatternRadar.tsx` | Note sheet, section `Padrões` | `aria-label="Padrões"`; local recurrences list (`aria-label="Recorrências locais"`, lines `{tag} · {n} notas em {weeks} semanas` with a `ver` link per tag and the linked note titles); `✦ Sintetizar padrão` → one serif paragraph + `Notas relacionadas:` links; synthesis stays for the sheet session only |
| C7 | Connection suggestions | `features/notes/ConnectDrawer.tsx` (section) | `+ Conectar` drawer | `✦ Sugerir conexões` above the search; `aria-label="Sugestões da IA"` list of 2–3 items (title + italic reason ≤ 140 chars + `Conectar` one tap → existing `POST /api/notes/{id}/connections`); `aiSuggestionsNone` when all are linked |
| C8 | Questions drawer | `features/notes/QuestionsDrawer.tsx` | `✦ Pergunta IA` drawer | `aria-label="Pergunta IA"`; empty state copy (`askEmptyBody`, `askContext`); `<ol aria-label="Perguntas reflexivas">` of 1–2 serif questions; `Salvas em {date} · geradas por {provider}` (`role="status"`); `✦ Gerar perguntas` / `Gerar novas perguntas`; **no chat input** |
| C9 | Crisis block | `features/ai/CrisisBlock.tsx` | replaces the result of any AI feature | `role="region" aria-labelledby`; title `Um apoio agora`; factual body with `<a href="tel:188">CVV · ligue 188</a>` (24 h, grátis, sigilo), `crisisTherapist`; never advice; shown when the backend answers `crisis: true` |
| C10 | Bottom bar `✦ Pergunta IA` | `features/notes/NoteSheet.tsx` | Note sheet | enabled only with consent (otherwise `disabled` + `consentRequired` hint); `barAskTitle` / `barAskSoon` / "em breve" removed |
| C11 | Pauta order + themes | `features/sessions/AgendaView.tsx`, `ThemeGroups.tsx` | Sessões › Pauta | `Ordem cronológica | Por tema` segmented radiogroup (same pattern as `Pauta | Linha do tempo`); `✦ Agrupar por tema` with `groupByThemeHint`; groups `aria-label="{tema}"` with serif title + count; the item card is the button (content = name) |
| C12 | AI status messages | shared strings in `ai.ts` | all | `role="status"` for busy/`accepted`; `role="alert"` for `refused` / `error` / `consentRequired`; calm, never technical |

## Spacing Scale
As Sketch 008: note sheet sections 16/18 px with a hairline; AI action row 8 px gaps; preview card 16 px; drawer 12/16/26 px; Ajustes cards 16 px with 24 px between them.

## Typography
Consent title 22/600 serif; note sheet title 24/600 serif; organized text 15.5/1.55 serif (textarea); synthesis 15/1.6 serif; questions 16/1.6 serif numbered; connection reason 13 italic serif; section labels 12/500 uppercase; buttons 12/600 sans; badges 11/600.

## Color
Consent border `--color-primary`; badges on `--color-secondary-soft`/`--color-secondary-text` (external) and `--color-primary-soft`/`--color-primary-text` (local); ghost chips dashed `--color-border-strong` with `--color-text`; crisis block on `--color-surface-subtle` with `--color-border-strong`; links `--color-primary-text` (AA in both themes, see Sketch 008 harness).

## Copywriting Contract (PT-BR, every string lives in `src/i18n/pt-BR/*`)

### `ai.ts` (new — foundation, plan 04-02)
`consent: { eyebrow: 'Uso de inteligência artificial', title: 'Antes de usar a IA', sendTitle: 'O que é enviado.', sendBody: 'Só o texto da nota que você escolher — nada mais sai do seu diário.', whoTitle: 'Para quem.', whoBodyExternal: '{provider}, API externa sem retenção de dados. Você pode trocar o provedor nos Ajustes.', whoBodyLocal: '{provider}, rodando no seu próprio servidor. Nada sai daqui.', neverTitle: 'O que nunca acontece.', neverBody: 'A IA não aconselha, não diagnostica e não fala sem você pedir. Ela organiza, sugere e faz perguntas.', legal: 'Consentimento específico e destacado para tratar dado sensível de saúde (LGPD, art. 11). Você pode revogar quando quiser em Ajustes › IA.', accept: 'Entendi e autorizo', decline: 'Agora não', saving: 'Registrando…', error: 'Não foi possível registrar. Tente de novo.' }` · `status: { refused: 'A resposta veio fora do combinado e não foi mostrada. Tente de novo.', error: 'Não foi possível concluir agora. Tente de novo.', consentRequired: 'Autorize o uso de IA em Ajustes › IA para usar este recurso.' }` · `crisis: { title: 'Um apoio agora', lead: 'Se você está pensando em se machucar, há gente disponível para conversar agora, de graça e em sigilo:', phone: 'CVV · ligue 188', phoneHint: '(24 horas, todos os dias).', therapist: 'Fale também com seu terapeuta ou com alguém de confiança. Este recurso não oferece aconselhamento.' }` · `settings: { title: 'Inteligência artificial', providerLabel: 'Provedor de IA', sttLabel: 'Transcrição de voz', badgeExternalZdr: 'API externa · sem retenção (ZDR)', badgeExternal: 'API externa', badgeLocal: 'Local · nada sai do servidor', consentLabel: 'Consentimento', consentGiven: 'Autorizado em {date}', consentRevoked: 'Revogado em {date}', consentNone: 'Ainda não autorizado', hint: 'A IA só roda quando você pede: organizar texto, sugerir tags e conexões, agrupar a pauta, sintetizar padrões e perguntas reflexivas. Nada é usado para treinar modelos.', revoke: 'Revogar consentimento', authorize: 'Autorizar a IA', revokeTitle: 'Revogar o uso de IA?', revokeBody: 'Os recursos ✦ ficam desativados até você autorizar de novo.', revokeConfirm: 'Revogar' }` · providers named by code: `{ groq: 'Groq API', openrouter: 'OpenRouter', 'ollama-local': 'Ollama (local)', fake: 'Teste (fake)' }`

### `notes.ts` (additions; `barAskTitle` and `barAskSoon` removed)
`aiOrganize: '✦ Organizar texto'`, `aiOrganizing: 'Organizando…'`, `aiTags: '✦ Sugerir tags'`, `aiTagging: 'Sugerindo…'`, `aiTagsHint: 'Sugestões da IA · toque para adicionar.'`, `aiAddTag: 'Adicionar tag {tag}'`, `aiDismiss: 'Dispensar'`, `aiPreviewTitle: 'Texto organizado'`, `aiPreviewBadge: 'prévia · editável'`, `aiPreviewLabel: 'Texto organizado (prévia editável)'`, `aiPreviewHint: 'O texto bruto nunca muda. Aceitar atualiza só o texto limpo desta nota.'`, `aiAccept: 'Aceitar'`, `aiDiscard: 'Descartar'`, `aiAccepted: 'Texto atualizado. O texto bruto continua igual.'`, `aiDiscarded: 'Prévia descartada. Nada mudou na nota.'`, `aiTooLong: 'Esta nota é longa demais para organizar agora.'` · `radarTitle: 'Padrões'`, `radarLocalLabel: 'Recorrências locais'`, `radarSynthesize: '✦ Sintetizar padrão'`, `radarSynthesizing: 'Sintetizando…'`, `radarRelated: 'Notas relacionadas:'`, `radarTagWeeksOne: '{tag} · {n} nota em {weeks} semanas'`, `radarTagWeeksOther: '{tag} · {n} notas em {weeks} semanas'`, `radarLinkedToOne: 'Conectada a {n} nota'`, `radarLinkedToOther: 'Conectada a {n} notas'`, `radarSee: 'ver'`, `radarNothing: 'Ainda sem recorrências para mostrar.'` · `aiConnect: '✦ Sugerir conexões'`, `aiConnecting: 'Sugerindo…'`, `aiSuggestions: 'Sugestões da IA'`, `aiSuggestionsAbout: 'sobre as candidatas locais'`, `aiSuggestionsNone: 'Tudo que a IA encontrou já está conectado.'` · `askTitle: 'Pergunta IA'`, `askLabel: 'Perguntas reflexivas'`, `askEmptyBody: 'Uma ou duas perguntas curtas e abertas sobre esta nota, feitas sob demanda. Elas ficam salvas aqui para você reler depois.'`, `askGenerate: '✦ Gerar perguntas'`, `askRegenerate: 'Gerar novas perguntas'`, `askGenerating: 'Gerando…'`, `askSaved: 'Salvas em {date} · geradas por {provider}'`, `askContext: 'Nada é enviado sem este toque. Contexto: esta nota, suas conexões e tags recentes.'`

### `sessions.ts` (additions)
`orderLabel: 'Ordem da pauta'`, `orderChrono: 'Ordem cronológica'`, `orderTheme: 'Por tema'`, `groupByTheme: '✦ Agrupar por tema'`, `grouping: 'Agrupando…'`, `groupByThemeHint: 'Só visual: nenhuma nota é alterada.'`, `themesHint: 'Temas sugeridos pela IA · toque num item para abrir a nota.'`, `themeCountOne: '{n} nota'`, `themeCountOther: '{n} notas'`, `themesEmpty: 'Não deu para agrupar agora. Tente de novo.'`

## UI Considerations

1. **Nothing AI runs without a tap** (AIS-04): every `✦` button is the only trigger; no suggestion, synthesis or question appears on open.
2. **Consent before the first AI call** (D-06, PRV-05): the client calls the endpoint, receives 403 `ai_consent_required`, opens C1 and retries once after acceptance; `Agora não` leaves every `✦` disabled with `status.consentRequired`; the gate never opens for a non-AI action.
3. **Busy states**: `aria-busy="true"` + `<verbo>…` text, button keeps its size; the sheet's other controls stay usable; closing the sheet aborts nothing on the server (the answer is simply dropped).
4. **Preview before mutation** (D-04): the organized text is a comparable, editable card; only `Aceitar` calls `PATCH /api/notes/{id}` with `body`; `raw_transcript` is never sent.
5. **Suggestions are per tap** (D-04): tags and connections accept in one tap through the existing endpoints; `Dispensar` clears; nothing is remembered across sheets except the questions saved on the note (D-05).
6. **Radar local first** (D-03): the local recurrences (SQL) render on open with links; `✦ Sintetizar padrão` is the only AI call; the synthesis disappears when the sheet closes.
7. **Crisis** (D-07): when the backend answers `crisis: true`, the feature's result area shows C9 only — no questions, no synthesis, no advice; the `tel:188` link is the only action.
8. **Refused output**: `AIOutputRefused` → `status.refused`; the raw output is never displayed nor logged.
9. **Themes never write** (D-04): `✦ Agrupar por tema` is a view state; the chronological order is one tap away; every agenda item appears in exactly one group.
10. **Transparency in Ajustes** (PRV-04): provider name + external/local (+ ZDR) for AI and for transcription, consent state and the revoke action, all on one card.
11. **Both themes**: every surface and state (busy, refused, crisis, revoked) uses tokens and passes axe in Claro and Cacau.

## Accessibility Contract

- Consent gate and revoke confirm: `role="alertdialog"` + `aria-modal="true"` + `aria-labelledby` (+ `aria-describedby` for the gate); focus trap (`useFocusTrap`), focus lands on the primary action; Escape = decline/cancel; focus returns to the opener.
- Drawers: `role="dialog" aria-label` (Sketch 002 A mechanics); the questions list is an `<ol>` with `aria-label`; suggestion lists have `aria-label`.
- Busy buttons: `aria-busy="true"`; results: `role="status"`; errors: `role="alert"`.
- Agenda items and group cards: the card is the button, content = accessible name (no `aria-label`); segmented controls: `role="radiogroup"` + `role="radio"` + `aria-checked`, roving tabindex, arrows apply.
- Ghost chips: `aria-label="Adicionar tag {tag}"` (the `+` is decorative through CSS).
- Touch targets ≥ 44 px; contrast AA in both themes (tokens); `tel:188` is a real link.

## Registry Safety

No new dependencies (see `04-RESEARCH.md` § 3): React 19, react-router, zod, idb, FastAPI, SQLAlchemy, Alembic, pydantic, `openai` 3.58.0 (already locked), cryptography. Native `<textarea>`, `<ol>`, `<a href="tel:">`.

## Checker Sign-Off

- Every surface in `04-CONTEXT.md` D-03…D-07 maps to C1–C12 and to e2e coverage in `04-05-PLAN.md`; D-01/D-02 are backend contracts in `04-01-PLAN.md`; D-06 spans C1, C2 and the consent gate of every endpoint.
- Strings: 100 % in `src/i18n/pt-BR` (`check:i18n` is a hard gate in `npm test`); `✦` and `›` are inside string literals, never JSX text.
