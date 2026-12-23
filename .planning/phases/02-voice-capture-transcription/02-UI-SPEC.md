---
phase: "02"
slug: "voice-capture-transcription"
status: draft
shadcn_initialized: false
preset: none
created: "2026-12-23"
---

# Phase 02 — UI Design Contract

> Visual and interaction contract for the Phase 2 frontend: the live voice button, the recording/review bottom sheet (Sketch 002 Variant A), the tag editor, the recovery banner, the provider badge and the voice note card. Written from `.planning/sketches/002-gravacao-e-transcricao/index.html` (Variant A) over the Phase 1 tokens (`.planning/sketches/themes/default.css`); the UI-consideration probe ran on 2026-12-23 (10 surfaces, 40 applicable considerations).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | none (no shadcn; the approved sketches are plain HTML + CSS) |
| Preset | not applicable |
| Component library | none — hand-ported components from Sketch 002 Variant A, plain CSS over the Phase 1 custom properties |
| Icon library | none — inline SVG glyphs only (mic, tag, lock); the recording dot and the wave are CSS/React elements |
| Font | unchanged from Phase 1: serif `--font-serif` for the recording prompt and the clean preview; sans `--font-sans` for controls, pills and chips; **mono `--font-mono` for the raw transcript block** (reserved for this in Phase 1) |
| Motion | the recording dot blinks (`blink 1s infinite`, sketch) and the wave bars animate from real levels; both stop under `prefers-reduced-motion: reduce` (the dot becomes steady, the wave shows a static 6 px bar) |

---

## Component Inventory

Could not enumerate: no component package is installed (`Tool: none`). All components below are created by this phase unless noted; ownership follows the plans (`02-02` = engine, `02-03` = UI, `02-05` = e2e).

| Component | Import path | Notes |
|-----------|-------------|-------|
| `VoiceButton` (modified) | `src/features/inbox/VoiceButton.tsx` | Enabled: `Falar nota`, `aria-describedby` hint, calls `onStartRecording`; disabled with `unsupported` copy when `pickMimeType()` returns null |
| `VoiceSheet` | `src/features/voice/ui/VoiceSheet.tsx` | Bottom sheet over the Inbox: `.sheet` (22 px top radius, `.handle`), `role="dialog"` `aria-modal="true"`, focus trapped, Escape and backdrop close only in review state; states `recording` → `transcribing` → `review` |
| `RecordingPanel` | `src/features/voice/ui/RecordingPanel.tsx` | `.dot-live` + `Gravando áudio`, serif prompt, `Wave`, `mm:ss` timer, `Pausar`/`Retomar`, `Concluir e transcrever`, `.safe-pill`, `Descartar` text button |
| `Wave` | `src/features/voice/ui/Wave.tsx` | 7 bars (4 px wide, 8–30 px tall, Castanho) driven by `levels`; calm CSS animation when `levels` is null (AudioContext unavailable) — the spike's graceful degradation |
| `ReviewPanel` | `src/features/voice/ui/ReviewPanel.tsx` | `Prévia` + `ProviderBadge`, editable serif textarea (clean text), `Ver texto bruto` toggle → mono block (`#F4EFE6`), `TagEditor`, `Guardar áudio` switch with hint pill, `Regravar` / `Salvar na pauta` |
| `TagEditor` | `src/features/voice/ui/TagEditor.tsx` | Two chip groups (emoções / gatilhos) + free input with `Adicionar`; selected chips are `.chip` (off = `.chip.off` line-through in the sketch → production: selected = `.chip-b` filled, unselected = outline), `Remover {tag}` |
| `ProviderBadge` | `src/features/voice/ui/ProviderBadge.tsx` | Small uppercase label (`.p-badge` style, `#F5EAE4` / `#7A432C`): `Groq API` / `OpenAI` / `Local` / `Teste` |
| `RecoveryBanner` | `src/features/voice/ui/RecoveryBanner.tsx` | Calm card above the note list (`.card` on `#FFFDF9`, border `#C9AE9E`): title, body with duration and date, `Recuperar e transcrever` + `Descartar` |
| `NoteCard` (modified) | `src/features/inbox/NoteCard.tsx` | Gains a `voz` chip on the date row (when `source === 'voice'`) and a tag row (`.tag-warm` chips) under the text |
| `Button`, `TextField` | `src/components/ui/{Button,TextField}.tsx` | Reused; the tag input uses `TextField` |

---

## Spacing Scale

Declared values (multiples of 4, from `themes/default.css`); no new tokens.

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | 4px | Wave bar gaps, chip icon gap |
| `--space-2` | 8px | Chip gaps, button row gap (sketch `gap: 8px`) |
| `--space-3` | 12px | Sheet inner padding (sketch `padding: 12px 18px 18px` → `--space-3 --space-4+2`), raw block padding |
| `--space-4` | 16px | Sheet horizontal padding, panel sections |
| `--space-6` | 24px | Wave top/bottom margin (sketch `margin: 10px 0` → 12 px rounded to the scale) |

Exceptions: the sheet handle is 38×4 px (sketch) — a 4 px height is on the scale; safe-area bottom padding is added to the sheet (`env(safe-area-inset-bottom)`), matching the tab bar rule from Phase 1.

---

## Typography

| Role | Size | Weight | Line Height | Family |
|------|------|--------|-------------|--------|
| Recording prompt (serif, centered) | 16px | 400 | 1.35 | serif |
| Timer | 13px | 600 | 1.4 | sans, `--color-text-muted` |
| Sheet label (`Gravando áudio`, `Prévia`) | 11–12px | 600–700 | 1.4 | sans; `Prévia` is uppercase with `letter-spacing: 0.05em` in Castanho text |
| Clean preview (editable) | 15.5px | 400 | 1.5 | serif (`.ed-text` body role, serif like the note title/text of Variant D) |
| Raw transcript block | 12px | 400 | 1.5 | **mono**, `--color-text-muted` on `#F4EFE6` |
| Chips and pills | 11px | 500–600 | 1.3 | sans |
| Buttons | 12.5px | 600 | 1.4 | sans (`.ed-type` / `.btn-br` from the sketch) |

Minimum 11 px (chips, pills); nothing below.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#F7F4EE` (`--color-bg`) | Inbox behind the dimmed backdrop |
| Secondary (30%) | `#FFFDF9` (`--color-surface`) sheet, `#F4EFE6`/`#F3EEE5` (surface-subtle family) raw block and safe pill | Sheet surface, raw transcript block, pills |
| Accent (10%) | `#8E5238` (`--color-primary`, text `#7A432C`) | Wave bars, `Concluir e transcrever`, `Salvar na pauta`, `Prévia` label, selected chips (`.chip-b` on `#F5EAE4`) |
| Recording live | `#B84237` (sketch `.dot-live`; maps to `--color-danger` `#A94B3E` in production) | Recording dot only — signals "listening", not an error |
| Secondary accent | `#3F6352` on `#EAF1EC` (`--color-secondary-*`) | Saved-card `Para levar` chip (Phase 1 rule) |
| Destructive | `#A94B3E` (`--color-danger`) | `Descartar` (recording and recovery), `Remover {tag}` hover |
| Text | `#26221E`, muted `#6E655B` (`--color-text`, `--color-text-muted`) | Timer, hints, raw transcript |
| Border | `#E5DDD0` (`--color-border`) | Sheet top border (`#DFD5C7` in the sketch rounds to the token), recovery banner border |

Accent reserved for: the primary action of each sheet state, the wave, selected chips. The red dot is the only red on screen while recording.

---

## Copywriting Contract

All copy in PT-BR, stored in `src/i18n/pt-BR/voice.ts` (new) and `src/i18n/pt-BR/inbox.ts` (changed keys), following D-07. Tone: calm, short, no exclamation marks, no "AI" words, no technical jargon ("chunks" → "partes").

| Element | Copy |
|---------|------|
| Voice button (Inbox) | Falar nota |
| Voice button hint (aria-describedby) | Grave uma nota falando. O áudio fica seguro no celular enquanto você grava. |
| Voice button unsupported | Falar nota (neste navegador não é possível) |
| Sheet recording label | Gravando áudio |
| Recording prompt | Pode falar, eu organizo depois |
| Safe pill | Salvo no celular · {n} partes |
| Recording buttons | Pausar · Retomar · Concluir e transcrever · Descartar |
| Discard confirmation (recording) | Descartar esta gravação? O áudio salvo no celular será apagado. |
| Limit reached (auto finish) | Limite de 10 minutos. Vamos transcrever. |
| Microphone denied | Não consegui acessar o microfone. Permita o acesso nas configurações do navegador e tente de novo. |
| Recording unsupported | Este navegador não consegue gravar áudio. Você ainda pode escrever a nota. |
| Transcribing state | Transcrevendo… · Seu áudio está seguro no celular. |
| Review label | Prévia |
| Clean preview label | Nota limpa · editável |
| Raw toggle | Ver texto bruto · Ocultar texto bruto |
| Raw block heading | Transcrição bruta |
| Tags label | Tags (opcional) |
| Tag groups | Emoções · Gatilhos |
| Suggested emotion chips | ansiedade · culpa · tristeza · raiva · alívio · gratidão · cansaço · esperança |
| Suggested trigger chips | trabalho · família · relacionamento · sono · dinheiro · saúde |
| Tag input | Digitar uma tag… · Adicionar |
| Tag limits | Até 10 tags por nota. · Cada tag tem até 40 letras. |
| Keep audio switch | Guardar áudio |
| Keep audio hints | Áudio será apagado ao salvar. · Áudio guardado com a nota, criptografado. |
| Review buttons | Regravar · Salvar na pauta · Salvando… |
| Save error (network) | Sem conexão. A nota está segura no celular e sincroniza sozinha quando a internet voltar. |
| Save error (generic) | Não foi possível salvar. Tente de novo. |
| Transcribe error | Não foi possível transcrever este áudio. Tente de novo. |
| Transcribe timeout | A transcrição demorou demais. Tente de novo. |
| Empty transcript | Não ouvimos fala neste áudio. Quer gravar de novo? |
| Provider badge title | Quem transcreve seu áudio |
| Provider badge labels | Groq API · OpenAI · Local · Teste |
| Recovery banner (one) | Uma gravação ficou salva no celular |
| Recovery banner (many) | {n} gravações ficaram salvas no celular |
| Recovery banner body | {duration} gravados em {date}. |
| Recovery banner buttons | Recuperar e transcrever · Descartar |
| Recovery progress | Transcrevendo gravação recuperada… |
| Note card voice chip | voz |
| Note card tags label (aria) | Tags |

---

## UI Considerations

Applicable state considerations resolved: 30 covered, 10 backstop, 0 unresolved — 40 raised by the probe on 10 surfaces (2026-12-23). Element kinds: the recording and review sheets and the tag editor are `form`; the recovery banner and note card tags are `list-collection`; the voice button is `interactive-control`; the wave, badge and raw block are `media`/`static-content`.

| Category | Element(s) | Status | Resolution / Reason |
|----------|------------|--------|---------------------|
| error | voice-button | ✅ covered | When `pickMimeType()` returns null the button is disabled with `aria-disabled="true"` and the unsupported copy; `Escrever` stays available |
| loading | voice-button | ✅ covered | While the microphone permission prompt is pending the button shows a disabled `Falar nota` with `aria-busy="true"`; it never shows a spinner |
| long-text | voice-button | 🧪 backstop | `Falar nota` fits on one line at 320 px next to `Escrever` and `Salvar nota` (Phase 1 layout kept) |
| empty | recording-sheet | ✅ covered | At 00:00 the timer reads `00:00`, the safe pill reads `Salvo no celular · 0 partes` until the first chunk lands, and `Concluir e transcrever` is disabled until at least one chunk exists |
| loading | recording-sheet | ✅ covered | The sheet opens in a `starting` state with the prompt visible and `aria-busy="true"` until `getUserMedia` resolves; nothing is recorded before that |
| error | recording-sheet | ✅ covered | Microphone denied shows the denied copy with a `Fechar` button; `MediaRecorder` errors show the unsupported copy; both leave the Inbox usable |
| partial | recording-sheet | ✅ covered | `Pausar` freezes the timer and the wave (bars at 6 px, 45 % opacity like the sketch `.paused`); `Retomar` continues the same recording and chunk chain |
| overflow | recording-sheet | ✅ covered | At 10:00 the recording stops by itself with the limit copy and moves to the transcribing state — never a hard error |
| zero-one-many | recording-sheet | ✅ covered | The safe pill counts 0, 1 or many parts with the same sentence (`{n} partes`); the count updates on every persisted chunk |
| populated | recording-sheet | ✅ covered | With real levels the 7 bars animate between 8 and 30 px; the dot blinks; the timer shows `mm:ss` |
| long-text | recording-sheet | 🧪 backstop | The serif prompt fits on one line at 320 px; the pill and label share one row without wrapping |
| loading | transcribing-state | ✅ covered | `Transcrevendo…` with `Transcrevendo…` body copy, `aria-live="polite"`, the provider badge visible, buttons disabled |
| error | transcribing-state | ✅ covered | Failure shows the transcribe error (or timeout) copy with `Tentar de novo` and `Descartar`; the recording stays `ready` in IndexedDB and reappears in the recovery banner |
| partial | transcribing-state | ✅ covered | Network loss during upload returns the recording to the recovery queue with the network banner copy; nothing is deleted |
| empty | review-sheet | ✅ covered | An empty transcript is refused before review with the empty-transcript copy and `Regravar`; the review never opens on a blank note |
| loading | review-sheet | ✅ covered | `Salvar na pauta` shows a disabled `Salvando…` while in flight; `Regravar` is disabled meanwhile |
| error | review-sheet | ✅ covered | Network failure keeps the review open, queues the note in the outbox and shows the network copy; a 4xx/5xx shows the generic copy with the sheet still open |
| partial | review-sheet | ✅ covered | The clean text is editable; the raw block is read-only; tags and keep-audio are optional; `Salvar na pauta` is enabled whenever the clean text has one non-blank character |
| long-text | review-sheet | 🧪 backstop | A 10-minute transcript (~ 1 500 characters) scrolls inside the serif textarea at 390 px; the sheet grows to 90 % of the viewport and scrolls |
| overflow | review-sheet | 🧪 backstop | With 10 tags the chips wrap to several rows inside the sheet without horizontal scroll |
| zero-one-many | review-sheet | ✅ covered | 0, 1 or 10 tags save the same way; the counter is not shown (the limit copy appears only when reached) |
| populated | review-sheet | ✅ covered | The saved card in the list shows the `voz` chip, the title and the tags |
| long-text | raw-transcript-block | 🧪 backstop | A long raw transcript wraps in the mono block at 12 px with no horizontal scroll at 320 px |
| empty | tag-editor | ✅ covered | No tags selected renders the two chip groups and the input; nothing is required |
| error | tag-editor | ✅ covered | An 11th tag, a 41-character tag, a blank tag or a duplicate shows the limit copy in a `role="alert"` line and is not added |
| zero-one-many | tag-editor | ✅ covered | One or many selected chips render filled (`.chip-b`) with `Remover {tag}`; the same chip in both groups toggles once |
| overflow | tag-editor | 🧪 backstop | Ten selected chips wrap inside the sheet with 6 px gaps at 320 px |
| long-text | tag-editor | 🧪 backstop | A 40-character tag ellipsizes inside its chip and shows the full name in `title` |
| populated | tag-editor | ✅ covered | The owner's existing tags (from `GET /api/tags`) appear first in their group, ordered by use |
| empty | recovery-banner | ✅ covered | With no interrupted or queued recordings no banner renders and the Inbox is unchanged |
| loading | recovery-banner | ✅ covered | During recovery the banner shows the progress copy and disables both buttons |
| error | recovery-banner | ✅ covered | Offline recovery keeps the banner, shows the network copy and offers `Tentar de novo`; `Descartar` asks for confirmation |
| zero-one-many | recovery-banner | ✅ covered | One recording uses the singular title; several use `{n} gravações…`; each row has its own duration, date and buttons |
| long-text | recovery-banner | 🧪 backstop | `12 min 34 s gravados em 22 de dez.` fits one row at 320 px |
| populated | provider-badge | ✅ covered | `Groq API`, `OpenAI`, `Local` or `Teste` render from the server-reported provider; the badge never guesses |
| long-text | provider-badge | 🧪 backstop | The longest label (`Groq API`) fits the pill on one line at 320 px |
| populated | note-card-voice | ✅ covered | A voice note shows the `voz` chip on the date row and its tags as `.tag-warm` chips under the text |
| overflow | note-card-voice | 🧪 backstop | Ten tags wrap to extra rows inside the card at 390 px without horizontal scroll |
| zero-one-many | note-card-voice | ✅ covered | A voice note with no tags shows only the `voz` chip; a text note shows neither |
| unclassified | wave | ✅ covered | Manual review: with `levels === null` (AudioContext unavailable or reduced motion) the bars play the calm CSS animation at 45 % opacity — the degrade path of D-09; with levels they follow the voice |

<!-- Status vocabulary (locked by probe-core projectTruths):
      ✅ covered   → a plain truth string lifted into must_haves.truths
      🧪 backstop  → a flat scalar { statement, verification: backstop }; at verify time, no explicit
                     evidence → insufficient_spec → human_needed (never a silent pass, #1154)
      ⚠ unresolved → an explicit planner assumption (surfaced, never silently dropped)
      Rows are REPLACED (not appended) on a probe re-run — idempotent. -->

---

## Accessibility Contract

| Surface | Role / semantics | Focus | Live region |
|---------|------------------|-------|-------------|
| `VoiceSheet` | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` = the state heading | Focus moves to the first control on open; trapped inside; returns to `VoiceButton` on close | `aria-live="polite"` on the state heading (`Gravando áudio` → `Transcrevendo…` → `Prévia`) |
| `Wave` | `aria-hidden="true"` (decorative) | — | The timer is the accessible equivalent |
| Timer | `role="timer"`, `aria-label="Tempo de gravação"` | — | Updates every second are **not** announced (`aria-live="off"`) |
| Safe pill | text | — | `aria-live="polite"` announces only the first chunk and then every 5th (`Salvo no celular · 5 partes`) |
| Raw toggle | `button` with `aria-expanded` and `aria-controls="raw-transcript"` | — | — |
| Chips | `button` with `aria-pressed` (selected) and `aria-label="Remover {tag}"` when selected | — | — |
| Keep-audio switch | `role="switch"`, `aria-checked`, `aria-describedby` = the hint pill | — | — |
| `RecoveryBanner` | `role="status"` | Buttons reachable in order | Announced when it appears |
| `ProviderBadge` | text with `title` = `Quem transcreve seu áudio` | — | — |

Keyboard: every sheet action is a native `button`; Escape closes only in review state (a recording is never dropped by a key); the backdrop is not clickable while recording.

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| none | none | not required (no third-party UI registry; all components are hand-ported from the approved sketches) |

---

## Checker Sign-Off

- [ ] Dimension 1 Copywriting: PASS — every state has specific PT-BR copy in the contract (voice.ts + inbox.ts)
- [ ] Dimension 2 Visuals: PASS — surfaces map to Sketch 002 Variant A classes (`.sheet`, `.handle`, `.dot-live`, `.waves`, `.safe-pill`, `.chip`, `.chip-b`, `.card`)
- [ ] Dimension 3 Color: PASS — 60/30/10 with Castanho reserved for the wave, the primary action of each state and selected chips; red dot only while recording
- [ ] Dimension 4 Typography: PASS — serif for the patient's words, sans for controls, mono for the raw transcript; minimum 11 px
- [ ] Dimension 5 Spacing: PASS — 4/8/12/16/24 scale; handle and safe-area exceptions documented
- [ ] Dimension 6 Registry Safety: PASS — no registry
- [ ] Dimension 7 Inventory Provenance: PASS — "Could not enumerate" line present (no component package)

**Approval:** pending
