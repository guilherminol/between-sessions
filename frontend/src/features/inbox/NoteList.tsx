import { strings } from '@/i18n';

import { NoteCard } from './NoteCard';
import type { Note } from './api';

export interface NoteListProps {
  notes: Note[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  onRetry: () => void;
}

/** Date-ordered cards with empty, loading and error states. */
export function NoteList({ notes, loading, error, onRetry }: NoteListProps) {
  if (loading) {
    return <div className="note-list" aria-busy="true" aria-label={strings.inbox.listLabel} />;
  }
  return (
    <div className="note-list" aria-label={strings.inbox.listLabel}>
      {error ? (
        <div className="error-banner" role="alert">
          <p>
            {error === 'network' ? strings.common.errors.network : strings.common.errors.generic}
          </p>
          <button type="button" className="ed-type" onClick={onRetry}>
            {strings.common.retry}
          </button>
        </div>
      ) : null}
      {notes.length === 0 && !error ? (
        <div className="empty-state">
          <h2 className="empty-state__title">{strings.inbox.emptyTitle}</h2>
          <p className="empty-state__body">{strings.inbox.emptyBody}</p>
        </div>
      ) : null}
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} />
      ))}
    </div>
  );
}
