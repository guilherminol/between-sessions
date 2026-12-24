import { useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { useAutoGrow } from './useAutoGrow';

export interface OrganizePreviewProps {
  /** The organized text the backend answered: the draft starts from it. */
  initial: string;
  /** `Aceitar`: the sheet PATCHes the note with `body` only (raw transcript never sent); throws on failure. */
  onAccept: (body: string) => Promise<void>;
  /** Closes the card; the sheet shows `aiAccepted` / `aiDiscarded` afterwards. */
  onClose: (result: 'accepted' | 'discarded') => void;
}

/**
 * C4: the comparable, editable preview of `✦ Organizar texto` (D-04). The organized text sits in a
 * serif textarea the patient may edit; `Aceitar` is the only way the note changes (through the
 * Phase 3 `PATCH /api/notes/{id}` with `body` alone), `Descartar` changes nothing, and the hint
 * says the raw transcript never changes.
 */
export function OrganizePreview({ initial, onAccept, onClose }: OrganizePreviewProps) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(inputRef, draft);
  const n = strings.notes;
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
    <section className="ai-card" aria-label={n.aiPreviewTitle}>
      <div className="ai-card__head">
        <h4 className="ai-card__title">{n.aiPreviewTitle}</h4>
        <span className="ai-card__badge">{n.aiPreviewBadge}</span>
      </div>
      <label className="visually-hidden" htmlFor="ai-preview-input">
        {n.aiPreviewLabel}
      </label>
      <textarea
        id="ai-preview-input"
        ref={inputRef}
        className="ai-card__input"
        value={draft}
        rows={4}
        onChange={(event) => setDraft(event.target.value)}
      />
      <p className="ns__hint">{n.aiPreviewHint}</p>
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
