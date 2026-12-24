import { strings } from '@/i18n';

import { ErrorBanner } from '@/features/shell/ErrorBanner';

import { NoteCard } from './NoteCard';
import type { NoteView } from './useNotes';

export interface NoteListProps {
  notes: NoteView[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  onRetry: () => void;
  /** A query or tag filter is active: an empty list reads as "no results" instead of the Phase 1 empty state. */
  filtered?: boolean;
  /** A search request is in flight: the cards stay on screen and the region is aria-busy. */
  searching?: boolean;
  /** A synced card was tapped: opens the note sheet (plan 03-05). Local cards have no server note yet. */
  onOpenNote?: (serverId: number, opener: HTMLButtonElement) => void;
}

/**
 * Date-ordered cards with empty (Phase 1 copy, or the "no results" copy while filtered), loading
 * (aria-busy, no spinner), searching (aria-busy, cards kept) and error (keeps the list) states.
 */
export function NoteList({
  notes,
  loading,
  error,
  onRetry,
  filtered = false,
  searching = false,
  onOpenNote,
}: NoteListProps) {
  if (loading) {
    return <div className="note-list" aria-busy="true" aria-label={strings.inbox.listLabel} />;
  }
  const empty = notes.length === 0;
  return (
    <div
      className="note-list"
      aria-label={strings.inbox.listLabel}
      aria-busy={searching ? 'true' : 'false'}
    >
      {error ? <ErrorBanner kind={error} onRetry={onRetry} /> : null}
      {empty && !error ? (
        <div className="empty-state">
          <h2 className="empty-state__title">
            {filtered ? strings.inbox.noResultsTitle : strings.inbox.emptyTitle}
          </h2>
          <p className="empty-state__body">
            {filtered ? strings.inbox.noResultsBody : strings.inbox.emptyBody}
          </p>
        </div>
      ) : null}
      {notes.map((n) => (
        <NoteCard key={n.key} note={n} onOpenNote={onOpenNote} />
      ))}
    </div>
  );
}
