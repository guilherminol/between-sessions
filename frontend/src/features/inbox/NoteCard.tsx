import { useState } from 'react';

import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';

import type { Note } from './api';

export interface NoteCardProps {
  note: Note;
}

/** Dated card: relative day + status chip, serif title, 3-line preview that expands on tap. */
export function NoteCard({ note }: NoteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const preview = note.body.trim();
  const lines = preview.split('\n').length;
  const long = lines > 1 || preview.length > 160;
  return (
    <article className="ed-note">
      <div className="ed-date">
        <span>{formatRelativeDay(note.occurred_at)}</span>
        <span className="tag-warm">{strings.inbox.chipParaLevar}</span>
      </div>
      <h2 className="ed-title">{note.title}</h2>
      <button
        type="button"
        className="ed-text"
        aria-expanded={long ? expanded : undefined}
        onClick={() => long && setExpanded((v) => !v)}
      >
        {preview}
      </button>
    </article>
  );
}
