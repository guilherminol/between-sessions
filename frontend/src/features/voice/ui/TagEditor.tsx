import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import {
  type ReviewTag,
  type TagError,
  TAG_LIMIT,
  displayTag,
  normalizeTag,
  validateTag,
} from './tagRules';

export type { ReviewTag };

export interface TagEditorProps {
  selected: string[];
  onChange: (next: string[]) => void;
  existingTags: ReviewTag[];
}

/** Suggested emotion/trigger chips + the owner's tags + free input; always optional (D-08). */
export function TagEditor({ selected, onChange, existingTags }: TagEditorProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<TagError>(null);
  const selectedSet = new Set(selected.map(normalizeTag));

  const toggle = (name: string) => {
    setError(null);
    const key = normalizeTag(name);
    if (selectedSet.has(key)) {
      onChange(selected.filter((s) => normalizeTag(s) !== key));
      return;
    }
    if (selected.length >= TAG_LIMIT) {
      setError('limitCount');
      return;
    }
    onChange([...selected, name]);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = displayTag(draft); // stored capitalized, whatever the patient typed
    if (!name) return;
    const problem = validateTag(name, selected);
    if (problem) {
      setError(problem);
      return;
    }
    if (selectedSet.has(normalizeTag(name))) {
      setDraft(''); // already selected: silently keep the existing chip
      return;
    }
    onChange([...selected, name]);
    setDraft('');
  };

  const seeds = (kind: 'emotion' | 'trigger'): ReviewTag[] =>
    (kind === 'emotion'
      ? strings.voice.tags.suggestedEmotions
      : strings.voice.tags.suggestedTriggers
    ).map((name) => ({ id: null, name, kind }) as ReviewTag);
  // Seeds are matched case-insensitively: a seed stored lowercase before capitalization
  // must not show up twice (as the seed chip and again as an owner tag).
  const seedKeys = new Set(
    [...seeds('emotion'), ...seeds('trigger')].map((s) => normalizeTag(s.name)),
  );
  const existing = (kind: ReviewTag['kind']) =>
    existingTags
      .filter((t) => t.kind === kind && !seedKeys.has(normalizeTag(t.name)))
      .sort((a, b) => (b.usage_count ?? 0) - (a.usage_count ?? 0));
  // Free-typed tags the patient just added: shown as chips in the "mine" group so they can be removed.
  const known = new Set(
    [...existingTags.map((t) => normalizeTag(t.name)), ...seedKeys].map((n) => normalizeTag(n)),
  );
  const freeSelected: ReviewTag[] = selected
    .filter((name) => !known.has(normalizeTag(name)))
    .map((name) => ({ id: null, name, kind: 'custom' as const }));
  const custom = [...existing('custom'), ...freeSelected];

  const group = (title: string, tags: ReviewTag[]) => (
    <div className="vs-tag-group">
      <div className="vs-tag-group__title">{title}</div>
      <div className="vs-chips">
        {tags.map((tag) => {
          const on = selectedSet.has(normalizeTag(tag.name));
          const label = displayTag(tag.name); // tags saved lowercase before still read capitalized
          return (
            <button
              key={`${tag.kind}-${normalizeTag(tag.name)}`}
              type="button"
              className={on ? 'vs-chip vs-chip--on' : 'vs-chip'}
              aria-pressed={on}
              aria-label={on ? interpolate(strings.voice.tags.remove, { tag: label }) : undefined}
              title={label}
              onClick={() => toggle(tag.name)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="vs-tags">
      <div className="vs-tag-group__title">{strings.voice.tags.label}</div>
      {group(strings.voice.tags.emotions, [...existing('emotion'), ...seeds('emotion')])}
      {group(strings.voice.tags.triggers, [...existing('trigger'), ...seeds('trigger')])}
      {custom.length > 0 ? group(strings.voice.tags.mine, custom) : null}
      <form className="vs-tag-form" onSubmit={submit}>
        <TextField
          id="voice-tag-input"
          label={strings.voice.tags.label}
          className="vs-tag-input"
          value={draft}
          placeholder={strings.voice.tags.placeholder}
          error={error === 'limitLength' ? strings.voice.tags.limitLength : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <Button variant="secondary" type="submit">
          {strings.voice.tags.add}
        </Button>
      </form>
      {error === 'limitCount' ? (
        <p className="vs-note" role="alert">
          {strings.voice.tags.limitCount}
        </p>
      ) : null}
    </div>
  );
}
