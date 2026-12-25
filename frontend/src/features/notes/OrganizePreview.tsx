import { useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { useAutoGrow } from './useAutoGrow';

/** Which ✦ action produced the preview: organize (a reformat) or rewrite (Phase 4 polish). */
export type PreviewMode = 'organize' | 'rewrite';

export interface OrganizePreviewProps {
  /** The text the backend answered: the draft starts from it. */
  initial: string;
  /** `organize` (default) or `rewrite`: the title, the label and the hint follow. */
  mode?: PreviewMode;
  /**
   * The note is typed, so Aceitar keeps its first version (`preserve_original`): the hint says
   * so. A voice note keeps the raw-transcript copy instead.
   */
  keepsOriginal?: boolean;
  /**
   * `Aceitar`: the sheet PATCHes the note with `body` (plus `preserve_original`); throws on
   * failure.
   */
  onAccept: (body: string) => Promise<void>;
  /** Closes the card; the sheet shows `aiAccepted` / `aiDiscarded` afterwards. */
  onClose: (result: 'accepted' | 'discarded') => void;
}

/**
 * C4: the comparable, editable preview of `✦ Organizar texto` (D-04) and, in its rewrite mode,
 * of `✦ Reescrever` (Phase 4 polish). The suggested text sits in a serif textarea the patient
 * may edit; `Aceitar` is the only way the note changes (through the Phase 3
 * `PATCH /api/notes/{id}` with `body` and the snapshot flag), `Descartar` changes nothing, and
 * the hint says what stays untouched: the raw transcript on a voice note, the kept original on
 * a typed one.
 */
export function OrganizePreview({
  initial,
  mode = 'organize',
  keepsOriginal = false,
  onAccept,
  onClose,
}: OrganizePreviewProps) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(inputRef, draft);
  const n = strings.notes;
  const copy =
    mode === 'rewrite'
      ? {
          title: n.aiRewriteTitle,
          label: n.aiRewriteLabel,
          hint: keepsOriginal ? n.aiRewriteHint : n.aiRewriteHintVoice,
        }
      : {
          title: n.aiPreviewTitle,
          label: n.aiPreviewLabel,
          hint: keepsOriginal ? n.aiPreviewHintOriginal : n.aiPreviewHint,
        };
  const canAccept = draft.trim().length > 0 && !saving;

  const discard = () => {
    if (!saving) onClose('discarded');
  };

  const accept = async () => {
    if (!canAccept) return;
    setSaving(true);
    setFailed(false);
    try {
      await onAccept(draft);
      onClose('accepted');
    } catch {
      setFailed(true); // the draft stays so nothing typed is lost
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="ai-card" aria-label={copy.title}>
      <div className="ai-card__head">
        <h4 className="ai-card__title">{copy.title}</h4>
        <span className="ai-card__badge">{n.aiPreviewBadge}</span>
      </div>
      <label className="visually-hidden" htmlFor="ai-preview-input">
        {copy.label}
      </label>
      <textarea
        id="ai-preview-input"
        ref={inputRef}
        className="ai-card__input"
        value={draft}
        rows={4}
        onChange={(event) => setDraft(event.target.value)}
      />
      <p className="ns__hint">{copy.hint}</p>
      {failed ? (
        <p className="ns__error" role="alert">
          {n.saveError}
        </p>
      ) : null}
      <div className="ai-card__foot">
        <Button variant="secondary" onClick={discard} disabled={saving}>
          {n.aiDiscard}
        </Button>
        <Button
          variant="primary"
          className="vs-flex-2"
          onClick={() => void accept()}
          disabled={!canAccept}
          aria-busy={saving}
        >
          {saving ? n.saving : n.aiAccept}
        </Button>
      </div>
    </section>
  );
}
