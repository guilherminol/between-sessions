import { strings } from '@/i18n';
import { displayTag, normalizeTag } from '@/features/voice/ui/tagRules';

import { QUERY_MAX_CHARS, type TagWithCount } from './api';

/** Chips shown to filter by tag: the most used ones first, at most this many (03-UI-SPEC.md, UI 3). */
export const FILTER_CHIP_LIMIT = 12;

export interface NoteFilterBarProps {
  /** The search text as typed (owned by the page, never persisted). */
  query: string;
  /** The pressed tag chip in any casing; null when none is pressed. */
  tag: string | null;
  /** The owner's tags from `GET /api/tags`. */
  tags: TagWithCount[];
  onQueryChange: (query: string) => void;
  onTagChange: (tag: string | null) => void;
  /** `Limpar`: resets both the query and the tag. */
  onClear: () => void;
}

/**
 * C6 (D-07): the search landmark and the tag chips of the Caderno. The chips row appears once the
 * owner has a tag, or while a filter is active — then it carries `Limpar` alone (no "filter by
 * tag" group, since there is nothing to filter by).
 */
export function NoteFilterBar({
  query,
  tag,
  tags,
  onQueryChange,
  onTagChange,
  onClear,
}: NoteFilterBarProps) {
  const active = query.trim() !== '' || tag !== null;
  const chips = [...tags].sort((a, b) => b.usage_count - a.usage_count).slice(0, FILTER_CHIP_LIMIT);

  const searchBar = (
    <div className="search" role="search" aria-label={strings.inbox.searchLabel}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        aria-label={strings.inbox.searchLabel}
        placeholder={strings.inbox.searchPlaceholder}
        maxLength={QUERY_MAX_CHARS}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
    </div>
  );

  const clearButton = active ? (
    <button type="button" className="chips__clear" onClick={onClear}>
      {strings.inbox.clearFilter}
    </button>
  ) : null;

  return (
    <div className="note-filter">
      {searchBar}
      {chips.length > 0 ? (
        <div className="chips" role="group" aria-label={strings.inbox.filterLabel}>
          {chips.map((t) => {
            const pressed = tag !== null && normalizeTag(t.name) === normalizeTag(tag);
            return (
              <button
                key={t.id}
                type="button"
                className={pressed ? 'chip chip--on' : 'chip'}
                aria-pressed={pressed}
                onClick={() => onTagChange(pressed ? null : t.name)}
              >
                {displayTag(t.name)}
              </button>
            );
          })}
          {clearButton}
        </div>
      ) : active ? (
        <div className="chips">{clearButton}</div>
      ) : null}
    </div>
  );
}
