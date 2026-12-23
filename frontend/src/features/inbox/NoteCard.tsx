import { useState } from 'react';

import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';

import { SyncIndicator } from './SyncIndicator';
import type { NoteView } from './useNotes';

export interface NoteCardProps {
  note: NoteView;
}

/** Dated card: relative day + status/sync chip, serif title, 3-line preview that expands on tap. */
export function NoteCard({ note }: NoteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const preview = note.body.trim();
  const long = preview.split('\n').length > 3 || preview.length > 160;
  return (
    <article className="ed-note" data-sync={note.sync}>
      <div className="ed-date">
        <span>{formatRelativeDay(note.occurredAt)}</span>
        {note.sync === 'synced' ? (
          <span className="tag-warm">{strings.inbox.chipParaLevar}</span>
        ) : (
          <SyncIndicator state={note.sync} />
        )}
      </div>
      <h2 className="ed-title">{note.title}</h2>
      <button
        type="button"
        className="ed-text"
        aria-expanded={long ? expanded : undefined}
        aria-label={long ? (expanded ? strings.inbox.collapse : strings.inbox.expand) : undefined}
        onClick={long ? () => setExpanded((v) => !v) : undefined}
      >
        {preview}
      </button>
    </article>
  );
}
