import { useState } from 'react';

import { NoteComposer } from './NoteComposer';
import { NoteList } from './NoteList';
import { useNotes } from './useNotes';
import './inbox.css';

export function InboxPage() {
  const { notes, loading, error, refresh, addNote } = useNotes();
  const [composerError, setComposerError] = useState(false);

  return (
    <div className="inbox">
      <NoteComposer onSaved={addNote} onNetworkError={() => setComposerError(true)} />
      <NoteList
        notes={notes}
        loading={loading}
        error={error ?? (composerError ? 'network' : null)}
        onRetry={() => {
          setComposerError(false);
          void refresh();
        }}
      />
    </div>
  );
}
