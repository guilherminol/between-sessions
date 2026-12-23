import { useState } from 'react';

import { ErrorBanner } from '@/features/shell/ErrorBanner';

import './inbox.css';
import { NoteComposer } from './NoteComposer';
import { NoteList } from './NoteList';
import { useNotes } from './useNotes';

export function InboxPage() {
  const { notes, loading, error, refresh, addNote } = useNotes();
  const [composerError, setComposerError] = useState<'network' | 'generic' | null>(null);

  const save = async (body: string) => {
    setComposerError(null);
    const outcome = await addNote(body);
    if (outcome.queued) setComposerError('network'); // calm banner: the note is safe on the phone
  };

  const shownError = error ?? composerError;

  return (
    <div className="inbox">
      <NoteComposer onSave={save} />
      <NoteList
        notes={notes}
        loading={loading}
        error={shownError}
        onRetry={() => {
          setComposerError(null);
          void refresh();
        }}
      />
      {loading && shownError ? (
        <ErrorBanner kind={shownError} onRetry={() => void refresh()} />
      ) : null}
    </div>
  );
}
