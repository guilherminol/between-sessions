import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { displayTag } from '@/features/voice/ui/tagRules';

import { SyncIndicator } from './SyncIndicator';
import type { NoteView } from './useNotes';

/** A synced card opens the note sheet (plan 03-05): the full text lives there, so no inline expand. */
export interface NoteCardProps {
  note: NoteView;
  onOpenNote?: (serverId: number, opener: HTMLButtonElement) => void;
}

/** Dated card: relative day + voice/status chip, serif title, 3-line preview, tags. */
export function NoteCard({ note, onOpenNote }: NoteCardProps) {
  const preview = note.body.trim();
  const titleId = `note-title-${note.key}`;
  const openable = note.serverId !== null && onOpenNote !== undefined;
  return (
    <article
      className={openable ? 'ed-note ed-note--openable' : 'ed-note'}
      data-sync={note.sync}
      data-source={note.source}
    >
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
      <h2 className="ed-title" id={titleId}>
        {note.title}
      </h2>
      <p className="ed-text">{preview}</p>
      {openable ? (
        <button
          type="button"
          className="ed-note__hit"
          aria-labelledby={titleId}
          onClick={(e) => onOpenNote(note.serverId as number, e.currentTarget)}
        />
      ) : null}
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
