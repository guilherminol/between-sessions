import { useState } from 'react';

import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { displayTag } from '@/features/voice/ui/tagRules';

import { SyncIndicator } from './SyncIndicator';
import type { NoteView } from './useNotes';

export interface NoteCardProps {
  note: NoteView;
}

/** Dated card: relative day + voice/status chip, serif title, 3-line preview that expands on tap, tags. */
export function NoteCard({ note }: NoteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const preview = note.body.trim();
  const long = preview.split('\n').length > 3 || preview.length > 160;
  return (
    <article className="ed-note" data-sync={note.sync} data-source={note.source}>
      <div className="ed-date">
        <span>{formatRelativeDay(note.occurredAt)}</span>
        <span className="ed-date__chips">
          {note.source === 'voice' ? (
            <span className="tag-warm tag-voice">{strings.inbox.chipVoice}</span>
          ) : null}
          {note.sync === 'synced' ? (
            <span className="tag-warm">{strings.inbox.chipParaLevar}</span>
          ) : (
            <SyncIndicator state={note.sync} />
          )}
        </span>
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
      {note.tags.length > 0 ? (
        <div className="ed-tags" aria-label={strings.voice.card.tagsLabel}>
          {note.tags.map((tag) => (
            <span key={`${tag.id ?? 'local'}-${tag.name}`} className="tag-warm">
              {displayTag(tag.name)}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}
