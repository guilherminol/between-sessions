import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { clearDraft, readDraft, saveDraft } from './draft';
import { VoiceButton } from './VoiceButton';

export interface NoteComposerProps {
  /** Saves through the outbox (resolves once the request settled, or immediately offline). */
  onSave: (body: string) => Promise<void>;
  /** Opens the voice sheet (Phase 2); the button is disabled when the browser cannot record. */
  onStartRecording?: () => void;
  voicePending?: boolean;
}

/** Prompt over a borderless textarea; Salvar nota, Escrever and the voice button. */
export function NoteComposer({
  onSave,
  onStartRecording,
  voicePending = false,
}: NoteComposerProps) {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSave = body.trim().length > 0 && !saving;

  // A non-empty draft is restored on reopen; whitespace-only drafts are discarded.
  useEffect(() => {
    let active = true;
    readDraft()
      .then((draft) => {
        if (active && draft && draft.body.trim()) setBody(draft.body);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const onChange = (value: string) => {
    setBody(value);
    saveDraft(value);
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(body);
      setBody('');
      await clearDraft();
    } catch {
      // Unexpected failure: the text stays in the composer and the draft keeps it safe.
    } finally {
      setSaving(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void save();
  };

  const toggleWrite = () => {
    setExpanded((v) => !v);
    textareaRef.current?.focus();
  };

  return (
    <section className="ed-capture">
      <label className="ed-prompt" htmlFor="note-body">
        {strings.inbox.prompt}
      </label>
      <textarea
        id="note-body"
        ref={textareaRef}
        className="ed-textarea"
        aria-label={strings.inbox.composerLabel}
        value={body}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        rows={expanded ? 7 : 3}
      />
      <div className="ed-bar">
        <VoiceButton
          onStartRecording={onStartRecording ?? (() => undefined)}
          pending={voicePending}
        />
        <Button
          variant="secondary"
          className="ed-type"
          aria-expanded={expanded}
          onClick={toggleWrite}
        >
          {strings.inbox.write}
        </Button>
        <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
          {saving ? strings.inbox.saving : strings.inbox.save}
        </Button>
      </div>
    </section>
  );
}
