import { useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { type CreateNotePayload, createNote } from './api';
import { saveDraft } from './draft';
import { enqueue } from './queue';
import { VoiceButton } from './VoiceButton';

export interface NoteComposerProps {
  onSaved: (note: Awaited<ReturnType<typeof createNote>>) => void;
  onNetworkError?: () => void;
}

/** Prompt + borderless textarea + Salvar nota; the voice button sits disabled next to Escrever. */
export function NoteComposer({ onSaved, onNetworkError }: NoteComposerProps) {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const canSave = body.trim().length > 0 && !saving;

  const onChange = (value: string) => {
    setBody(value);
    saveDraft(value);
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    const payload: CreateNotePayload = {
      body,
      client_id: crypto.randomUUID(),
      occurred_at: new Date().toISOString(),
    };
    try {
      const note = await createNote(payload);
      setBody('');
      saveDraft('');
      onSaved(note);
    } catch {
      // Offline (or the server is unreachable): keep the note in the outbox for the next flush.
      await enqueue({
        clientId: payload.client_id,
        body: payload.body,
        occurredAt: payload.occurred_at,
      });
      onNetworkError?.();
    } finally {
      setSaving(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void save();
  };

  return (
    <section className="ed-capture" aria-label={strings.inbox.composerLabel}>
      <p className="ed-prompt">{strings.inbox.prompt}</p>
      <textarea
        className="ed-textarea"
        aria-label={strings.inbox.composerLabel}
        value={body}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        rows={3}
        placeholder=""
      />
      <div className="ed-bar">
        <VoiceButton />
        <Button variant="secondary" className="ed-type">
          {strings.inbox.write}
        </Button>
        <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
          {saving ? strings.inbox.saving : strings.inbox.save}
        </Button>
      </div>
    </section>
  );
}
