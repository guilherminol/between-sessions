import { useId } from 'react';

import { displayTag, normalizeTag } from '@/features/voice/ui/tagRules';
import { TAG_LIMIT } from '@/features/voice/ui/tagRules';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

export interface TagSuggestionsProps {
  /** What `✦ Sugerir tags` answered (already capitalized by the backend). */
  suggestions: string[];
  /** The note's current tag names. */
  selected: string[];
  /** One tap: the sheet adds the tag through the Phase 3 `updateNote({ tags })` path. */
  onAdd: (tag: string) => void;
  /** `Dispensar`: the sheet forgets the suggestions for this sheet session. */
  onDismiss: () => void;
}

/**
 * C5: the suggested tags as ghost chips beside the patient's own chips (D-04, AIS-02). A chip is
 * offered only for a suggestion the note does not carry yet (carried D-17: capitalized and
 * de-duplicated through `normalizeTag`), one tap accepts it through the existing tag path, and
 * `Dispensar` clears the row. Nothing is remembered after the sheet closes.
 */
export function TagSuggestions({ suggestions, selected, onAdd, onDismiss }: TagSuggestionsProps) {
  const n = strings.notes;
  const hintId = useId();
  const taken = new Set(selected.map(normalizeTag));
  const offered: string[] = [];
  for (const raw of suggestions) {
    const tag = displayTag(raw);
    const key = normalizeTag(tag);
    if (!key || taken.has(key) || offered.some((o) => normalizeTag(o) === key)) continue;
    offered.push(tag);
  }
  if (suggestions.length === 0) return null;

  return (
    <div className="ai-sug" role="group" aria-labelledby={hintId}>
      <p className="ns__hint" id={hintId}>
        {n.aiTagsHint}
      </p>
      {offered.length > 0 ? (
        <>
          <div className="vs-chips">
            {offered.map((tag) => (
              <button
                key={tag}
                type="button"
                className="vs-chip vs-chip--ghost"
                aria-label={interpolate(n.aiAddTag, { tag })}
                disabled={selected.length >= TAG_LIMIT}
                onClick={() => onAdd(tag)}
              >
                <span aria-hidden="true">+ </span>
                {tag}
              </button>
            ))}
          </div>
          <button type="button" className="ns__text-btn ai-sug__dismiss" onClick={onDismiss}>
            {n.aiDismiss}
          </button>
        </>
      ) : (
        <p className="ns__hint">
          {n.aiTagsNone}{' '}
          <button type="button" className="ns__text-btn ai-sug__dismiss" onClick={onDismiss}>
            {n.aiDismiss}
          </button>
        </p>
      )}
    </div>
  );
}
