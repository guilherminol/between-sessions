/**
 * Step 2 of the share sheet (Sketch 009, C4–C6): the therapist's document itself — fetched from
 * the server (`previewShare`) on entry and after every `Editar seleção` — with the editable opening
 * note, the on-demand `✦ Sintetizar abertura` behind the Phase 4 consent door, the three validity
 * modes and the optional alias (D-02, SHR-02).
 *
 * Nothing here writes a note: the opening is preview text the user keeps, edits or erases in the
 * intro field (D-02). The AI runs only after a tap, through `useAiAction` (consent door → request →
 * outcome), and renders like every Phase 4 ✦ feature (CrisisBlock, AiActionStatus, the Ajustes hint).
 * The eyebrow and the byline are the document's own: what the frozen snapshot and the public page
 * show (T-05-18).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { useAiConsent } from '@/features/ai/useAiConsent';
import { AiActionStatus } from '@/features/notes/AiActionStatus';
import { type AiAction, useAiAction } from '@/features/notes/useAiAction';
import { radioTabIndex, useRadioGroupKeys } from '@/features/sessions/useRadioGroupKeys';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import {
  type ShareCreated,
  type ShareDocument,
  type SharePayload,
  createShare,
  previewShare,
  synthesizeOpening,
} from './api';
import { ShareLinkBox } from './ShareLinkBox';
import { copyToClipboard } from './shareText';

const copy = strings.share;

/** How long `✓ Copiado` / `✓ Texto copiado!` stays after a copy (Sketch 005 A). */
const COPIED_MS = 2200;

/**
 * A flag that turns on when triggered and goes off by itself `ms` later (triggering again restarts
 * the count, `reset` turns it off at once): the copied state of the link copy and of `Só texto`.
 */
function useTransientFlag(ms: number): [boolean, () => void, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trigger = useCallback(() => {
    setOn(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), ms);
  }, [ms]);
  const reset = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    setOn(false);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  return [on, trigger, reset];
}

/** The caps of `SharePayload` (plan 05-01): the opening note and the alias stop at them. */
const INTRO_MAX = 600;
const LABEL_MAX = 40;

/** The UI's three modes (D-03); `text` is a client-only state and is never a `ShareMode`. */
export type PreviewMode = 'hours24' | 'single_use' | 'text';

const MODE_OPTIONS: ReadonlyArray<{ value: PreviewMode; label: string }> = [
  { value: 'hours24', label: copy.modeHours24 },
  { value: 'single_use', label: copy.modeSingle },
  { value: 'text', label: copy.modeText },
];

const MODE_HINTS: Record<PreviewMode, string> = {
  hours24: copy.modeHintHours24,
  single_use: copy.modeHintSingle,
  text: copy.modeHintText,
};

/** What the user typed on step 2 and `Editar seleção` hands back to the sheet. */
export interface ShareDraft {
  label: string;
  intro: string;
}

/** Why `Só texto` copied nothing: the clipboard refused, or the fresh text could not be read. */
type TextCopyFailure = 'copy' | 'load';

export interface SharePreviewProps {
  payload: SharePayload;
  /** `Editar seleção`: back to step 1 with the selection kept; receives the live alias and opening note. */
  onEditSelection: (draft: ShareDraft) => void;
}

interface ShareDocumentCardProps {
  document: ShareDocument;
  /** The live alias and opening note: the only mutable parts of the document. */
  label: string;
  intro: string;
  onIntro: (value: string) => void;
  includeCommitments: boolean;
  /** `✦ Sintetizar abertura`: the Phase 4 action (consent, busy, outcome) and its tap. */
  opening: AiAction<{ opening: string }>;
  given: boolean | null;
  onSynthesize: () => void;
}

/**
 * The therapist's card (C4): eyebrow, serif title, byline (`De Anônimo` until an alias is typed),
 * the opening-note textarea with the quiet ✦ action under it, the notes as serif blocks and the
 * commitments when they were included — the same blocks the public page renders.
 */
function ShareDocumentCard({
  document,
  label,
  intro,
  onIntro,
  includeCommitments,
  opening,
  given,
  onSynthesize,
}: ShareDocumentCardProps) {
  const hintId = useId();
  const consentHintId = useId();
  const commitmentsId = useId();
  const busy = opening.state.status === 'busy';
  const n = document.notes.length;
  const byline = interpolate(n === 1 ? copy.bylineOne : copy.bylineOther, {
    name: label.trim() || copy.anonymous,
    n,
  });

  return (
    <article className="doc" aria-label={copy.previewAria}>
      <p className="doc__eyebrow">{document.subtitle}</p>
      <h3 className="doc__title">{document.title}</h3>
      <p className="doc__by">{byline}</p>
      <div className="doc__intro">
        <textarea
          className="doc__intro-input"
          aria-label={copy.introLabel}
          placeholder={copy.introPlaceholder}
          maxLength={INTRO_MAX}
          rows={3}
          value={intro}
          onChange={(e) => onIntro(e.target.value)}
        />
      </div>
      <div className="sh__opening">
        <Button
          variant="secondary"
          onClick={onSynthesize}
          disabled={given === false || busy}
          aria-busy={busy || undefined}
          aria-describedby={given === false ? `${hintId} ${consentHintId}` : hintId}
        >
          {busy ? copy.openingBusy : copy.opening}
        </Button>
        <p id={hintId} className="ns__hint">
          {copy.openingHint}
        </p>
        {given === false ? (
          <p id={consentHintId} className="ns__hint" role="alert">
            {strings.ai.status.consentRequired}
          </p>
        ) : null}
        <AiActionStatus state={opening.state} />
      </div>
      {document.notes.map((note, index) => (
        <section key={`${index}-${note.title}`} className="doc__note">
          <h4 className="doc__note-title">{note.title}</h4>
          <p className="doc__date">
            {note.tags.length > 0 ? `${note.date} · ${note.tags.join(', ')}` : note.date}
          </p>
          <div className="doc__body">{note.body}</div>
        </section>
      ))}
      {includeCommitments && document.commitments.length > 0 ? (
        <section className="doc__commit">
          <h4 id={commitmentsId} className="section-label">
            {copy.commitmentsHeading}
          </h4>
          <ol aria-labelledby={commitmentsId}>
            {document.commitments.map((text, index) => (
              <li key={`${index}-${text}`}>{text}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </article>
  );
}

export function SharePreview({ payload, onEditSelection }: SharePreviewProps) {
  const [document, setDocument] = useState<ShareDocument | null>(null);
  const [failure, setFailure] = useState<{ payload: SharePayload; attempt: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [intro, setIntro] = useState(payload.intro ?? '');
  const [label, setLabel] = useState(payload.label ?? '');
  const [mode, setMode] = useState<PreviewMode>('hours24');
  const [created, setCreated] = useState<ShareCreated | null>(null);
  const [creating, setCreating] = useState(false);
  const [createFailed, setCreateFailed] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [copyingText, setCopyingText] = useState(false);
  const [textCopyFailed, setTextCopyFailed] = useState<TextCopyFailure | null>(null);
  const [textCopied, markTextCopied, resetTextCopied] = useTransientFlag(COPIED_MS);
  const [copied, markCopied, resetCopied] = useTransientFlag(COPIED_MS);
  const createNewRef = useRef<HTMLButtonElement>(null);
  const opening = useAiAction<{ opening: string }>();
  const { given } = useAiConsent();
  const labelHintId = useId();
  const labelInputId = useId();
  const modeHintId = useId();
  const seg = useRef<HTMLDivElement>(null);
  // The live payload (D-04): the selection plus the alias and the opening note as they are now —
  // what the created snapshot freezes and what `Só texto` re-reads before copying.
  const live = useMemo<SharePayload>(() => ({ ...payload, label, intro }), [payload, label, intro]);

  // The preview is the document (T-05-18): fetched on entry and again whenever the selection (the
  // payload) changes; a retry refetches the same payload.
  useEffect(() => {
    let active = true;
    previewShare(payload).then(
      (next) => {
        if (active) setDocument(next);
      },
      () => {
        if (active) setFailure({ payload, attempt });
      },
    );
    return () => {
      active = false;
    };
  }, [payload, attempt]);
  const loadFailed = failure !== null && failure.payload === payload && failure.attempt === attempt;

  /** `✦ Sintetizar abertura`: the Phase 4 door and outcome; only a `done` answer writes the field. */
  const synthesize = async () => {
    const next = await opening.run(() =>
      synthesizeOpening(payload.note_ids, payload.include_commitments),
    );
    if (next.status === 'done') setIntro(next.value.opening);
  };

  /** `Criar link temporário` / `Criar novo link`: freezes what is on screen; a failure says so calmly. */
  const create = async () => {
    if (creating || mode === 'text') return;
    setCreating(true);
    setCreateFailed(false);
    try {
      const link = await createShare(live, mode);
      setRevoked(false); // a new link after a revoke: the revoked sentence makes room for the box
      setCreated(link);
    } catch {
      setCreateFailed(true);
    } finally {
      setCreating(false);
    }
  };

  /**
   * `Só texto` (D-03): the text is re-read from the server with the alias and the opening note as
   * they are on screen, then copied on the device. No link is ever created on the server.
   */
  const copyText = async () => {
    if (copyingText) return;
    setCopyingText(true);
    setTextCopyFailed(null);
    try {
      // `copyToClipboard` never rejects: the catch below only ever sees the preview failure.
      const fresh = await previewShare(live);
      if (await copyToClipboard(fresh.text)) markTextCopied();
      else setTextCopyFailed('copy');
    } catch {
      setTextCopyFailed('load');
    } finally {
      setCopyingText(false);
    }
  };

  /** A new mode means a new link: a link made under another validity is dropped from the sheet. */
  const selectMode = (next: PreviewMode) => {
    setMode(next);
    setCreated(null);
    setRevoked(false);
    setCreateFailed(false);
    setTextCopyFailed(null);
    resetTextCopied();
    resetCopied();
  };

  // After a revoke the box is gone: focus lands on the action that replaced it.
  useEffect(() => {
    if (revoked) createNewRef.current?.focus();
  }, [revoked]);

  const onKeyDown = useRadioGroupKeys(
    seg,
    MODE_OPTIONS.length,
    MODE_OPTIONS.findIndex((option) => option.value === mode),
    (index) => {
      const next = MODE_OPTIONS[index];
      if (next) selectMode(next.value);
    },
  );

  return (
    <div className="sh__preview">
      <div className="sh__preview-head">
        <span className="section-label">{copy.previewLabel}</span>
        <button
          type="button"
          className="ns__text-btn"
          onClick={() => onEditSelection({ label, intro })}
        >
          {copy.editSelection}
        </button>
      </div>

      {document === null ? (
        loadFailed ? (
          <div className="ns__block">
            <p className="ns__error" role="alert">
              {copy.status.loadError}
            </p>
            <div className="ns__actions">
              <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
                {strings.common.retry}
              </Button>
            </div>
          </div>
        ) : (
          <p className="ns__hint" role="status">
            {strings.common.loading}
          </p>
        )
      ) : (
        <ShareDocumentCard
          document={document}
          label={label}
          intro={intro}
          onIntro={setIntro}
          includeCommitments={payload.include_commitments}
          opening={opening}
          given={given}
          onSynthesize={() => void synthesize()}
        />
      )}

      <fieldset className="sh__modes">
        <legend className="section-label">{copy.modeLegend}</legend>
        <div
          ref={seg}
          className="sh__mode-seg"
          role="radiogroup"
          aria-label={copy.modeLegend}
          aria-describedby={modeHintId}
          onKeyDown={onKeyDown}
        >
          {MODE_OPTIONS.map((option, index) => {
            const checked = option.value === mode;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                className="sh__mode"
                aria-checked={checked}
                tabIndex={radioTabIndex(checked, index, true)}
                onClick={() => selectMode(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p id={modeHintId} className="hint sh__mode-hint">
          {MODE_HINTS[mode]}
        </p>
      </fieldset>

      <div className="sh__field">
        <label className="sh__field-label" htmlFor={labelInputId}>
          {copy.labelField}
        </label>
        <input
          id={labelInputId}
          type="text"
          maxLength={LABEL_MAX}
          autoComplete="off"
          placeholder={copy.labelPlaceholder}
          aria-describedby={labelHintId}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <small id={labelHintId} className="sh__field-hint">
          {copy.labelHint}
        </small>
      </div>

      {/* The thumb-zone call to action follows the mode (C7–C9); `Só texto` never shows a link box */}
      {mode === 'text' ? (
        <div className="sh__cta">
          <Button variant="primary" onClick={() => void copyText()} disabled={copyingText}>
            {copy.copyText}
          </Button>
          <p className="sh__cta-note" role={textCopied ? 'status' : undefined}>
            {textCopied ? copy.textCopied : copy.textHint}
          </p>
          {textCopyFailed !== null ? (
            <p className="ns__error" role="alert">
              {textCopyFailed === 'copy' ? copy.status.copyError : copy.status.loadError}
            </p>
          ) : null}
        </div>
      ) : revoked ? (
        <div className="sh__cta">
          <p className="sh__revoked" role="status">
            {copy.revoked}
          </p>
          <Button
            variant="primary"
            ref={createNewRef}
            onClick={() => void create()}
            disabled={creating}
            aria-busy={creating || undefined}
          >
            {creating ? copy.creating : copy.createNew}
          </Button>
        </div>
      ) : created === null ? (
        <div className="sh__cta">
          <Button
            variant="primary"
            onClick={() => void create()}
            disabled={creating}
            aria-busy={creating || undefined}
          >
            {creating ? copy.creating : copy.create}
          </Button>
          <p className="sh__cta-note">{copy.createHint}</p>
          {createFailed ? (
            <p className="ns__error" role="alert">
              {copy.status.createError}
            </p>
          ) : null}
        </div>
      ) : (
        <ShareLinkBox
          created={created}
          onRevoked={() => {
            setCreated(null);
            setRevoked(true);
          }}
          copied={copied}
          onCopied={markCopied}
        />
      )}

      {/* The LGPD consent of the first ✦ tap (D-06, D-14): mounted where the ✦ button lives */}
      <ConsentGate />
    </div>
  );
}
