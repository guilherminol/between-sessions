import { strings } from '@/i18n';

import { ErrorBanner } from '@/features/shell/ErrorBanner';

import { NoteCard } from './NoteCard';
import type { NoteView } from './useNotes';

export interface NoteListProps {
  notes: NoteView[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  onRetry: () => void;
}

/** Date-ordered cards with empty, loading (aria-busy, no spinner) and error (keeps the list) states. */
export function NoteList({ notes, loading, error, onRetry }: NoteListProps) {
  if (loading) {
    return <div className="note-list" aria-busy="true" aria-label={strings.inbox.listLabel} />;
  }
  const empty = notes.length === 0;
  return (
    <div className="note-list" aria-label={strings.inbox.listLabel} aria-busy="false">
      {error ? <ErrorBanner kind={error} onRetry={onRetry} /> : null}
      {empty && !error ? (
        <div className="empty-state">
          <h2 className="empty-state__title">{strings.inbox.emptyTitle}</h2>
          <p className="empty-state__body">{strings.inbox.emptyBody}</p>
        </div>
      ) : null}
      {notes.map((n) => (
        <NoteCard key={n.key} note={n} />
      ))}
    </div>
  );
}
