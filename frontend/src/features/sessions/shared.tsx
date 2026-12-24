/**
 * Primitives shared by the agenda and the timeline (plan 03-03): the note card that opens the sheet,
 * the commitment checklist, the empty state and the load-error banner. Classes of the inbox card
 * (`.ed-*`) are reused so both lists read alike. The radio-group keys live in `useRadioGroupKeys.ts`.
 */
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { displayTag } from '@/features/voice/ui/tagRules';

import { type Commitment, type SessionNote } from './api';

import '@/features/shell/error-banner.css';

/** The `error-banner` pattern of the shell with the Sessões copy and Tentar de novo. */
export function LoadError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <svg
        className="error-banner__icon"
        viewBox="0 0 20 20"
        width="20"
        height="20"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 5.5v5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="10" cy="14" r="1" fill="currentColor" />
      </svg>
      <p className="error-banner__text">{strings.sessions.loadError}</p>
      {onRetry ? (
        <button type="button" className="ed-type error-banner__retry" onClick={onRetry}>
          {strings.sessions.retry}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <h4 className="empty-state__title">{title}</h4>
      <p className="empty-state__body">{body}</p>
    </div>
  );
}

export interface CommitmentListProps {
  commitments: Commitment[];
  label: string;
  /** Shown under the checkboxes when the list has items. */
  hint?: string;
  /** Shown instead of the checkboxes when the list is empty. */
  emptyHint?: string;
  pending?: ReadonlySet<number>;
  onToggle?: (commitment: Commitment, done: boolean) => void;
}

/** Native checkboxes (accent-coloured, 44 px rows); a `fieldset` so the label names the group. */
export function CommitmentList({
  commitments,
  label,
  hint,
  emptyHint,
  pending,
  onToggle,
}: CommitmentListProps) {
  return (
    <fieldset className="check-card">
      <legend className="section-label">{label}</legend>
      {commitments.length === 0 && emptyHint ? <p className="hint">{emptyHint}</p> : null}
      {commitments.map((commitment) => (
        <label key={commitment.id} className="check-item" data-done={commitment.done}>
          <input
            type="checkbox"
            checked={commitment.done}
            disabled={pending?.has(commitment.id) || !onToggle}
            onChange={(e) => onToggle?.(commitment, e.target.checked)}
          />
          <span className="check-item__text">{commitment.text}</span>
        </label>
      ))}
      {commitments.length > 0 && hint ? <p className="hint">{hint}</p> : null}
    </fieldset>
  );
}

export interface AgendaItemCardProps {
  note: SessionNote;
  /** The session a `rola` item rolled from (the chip `Rolou da #N`); omitted when unknown. */
  rolledFrom?: number | null;
  onOpen: (id: number) => void;
}

/**
 * `<button class="ed-note agenda-item">`: the card content IS the accessible name (no aria-label,
 * axe `label-content-name-mismatch`); the hint that tapping opens the note lives in the section.
 */
export function AgendaItemCard({ note, rolledFrom, onOpen }: AgendaItemCardProps) {
  return (
    <li>
      <button
        type="button"
        className="ed-note agenda-item"
        data-source={note.source}
        onClick={() => onOpen(note.id)}
      >
        <span className="ed-date">
          <span>{formatRelativeDay(note.occurred_at)}</span>
          <span className="ed-date__chips">
            {note.source === 'voice' ? (
              <span className="tag-warm tag-voice">{strings.inbox.chipVoice}</span>
            ) : null}
            {note.status === 'para_levar' ? (
              <span className="tag-warm">{strings.inbox.chipParaLevar}</span>
            ) : null}
            {note.status === 'rola' && rolledFrom != null ? (
              <span className="tag-warm tag-rola">
                {interpolate(strings.sessions.rolledFrom, { n: rolledFrom })}
              </span>
            ) : null}
          </span>
        </span>
        <span className="ed-title">{note.title}</span>
        <span className="ed-text">{note.body.trim()}</span>
        {note.tags.length > 0 ? (
          <span className="ed-tags">
            {note.tags.map((tag) => (
              <span key={`${tag.id}-${tag.name}`} className="tag-warm">
                {displayTag(tag.name)}
              </span>
            ))}
          </span>
        ) : null}
      </button>
    </li>
  );
}
