/**
 * Step 1 of the share sheet (Sketch 009, C3): the current agenda on top with nothing checked, the
 * Caderno search whose results are checkbox rows, and the optional, unchecked block with the
 * commitments of the last session (D-01, SHR-01). Controlled by `ShareSheet`: it owns the
 * selection, the query and the answered hits; this component only reports the taps.
 *
 * A row is a `<label>` wrapping a native checkbox, so the row text is the checkbox's accessible
 * name and the whole row is the 44 px target. A search hit that is already on the agenda is the
 * same selection as its agenda row (it reads `já na pauta`), never a second checkbox state.
 */
import { useId } from 'react';

import { displayTag } from '@/features/voice/ui/tagRules';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import type { AgendaRead, SessionNote } from '@/features/sessions/api';

const copy = strings.share;

/** `SharePayload.note_ids` accepts at most 40 notes (plan 05-01): the agenda block offers no more. */
export const MAX_SHARE_NOTES = 40;

/** `Intl` does the pt-BR work: "9 de dez." as in Sketch 009. */
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

/** "22 de dez. · Ansiedade, Trabalho" (the date alone when the note has no tags). */
function rowMeta(note: SessionNote): string {
  const date = new Date(note.occurred_at);
  const day = Number.isNaN(date.getTime()) ? '' : SHORT_DATE.format(date);
  const tags = note.tags.map((tag) => displayTag(tag.name)).join(', ');
  return [day, tags].filter(Boolean).join(' · ');
}

interface SelectionRowProps {
  note: SessionNote;
  checked: boolean;
  /** The note is on the agenda too: this row mirrors the agenda row's checkbox. */
  alreadyOnAgenda?: boolean;
  onToggle: (id: number, checked: boolean) => void;
}

/** One selectable note: the native checkbox, its title and its date · tags. */
function SelectionRow({ note, checked, alreadyOnAgenda = false, onToggle }: SelectionRowProps) {
  return (
    <label className="sh__row" data-checked={checked || undefined}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(note.id, e.target.checked)}
      />
      <span className="sh__row-text">
        <b>{note.title}</b>
        <small>{rowMeta(note)}</small>
        {alreadyOnAgenda ? <small className="sh__row-badge">{copy.alreadyAgenda}</small> : null}
      </span>
    </label>
  );
}

export interface ShareSelectionProps {
  agenda: AgendaRead;
  /** The chosen note ids, in the order they were chosen. */
  selected: readonly number[];
  onToggle: (id: number, checked: boolean) => void;
  search: string;
  onSearch: (query: string) => void;
  /** The answered search: `null` until one was answered, `[]` when one came back empty. */
  hits: SessionNote[] | null;
  /** The last search failed: the copy says so and the previous rows stay. */
  searchFailed?: boolean;
  includeCommitments: boolean;
  onIncludeCommitments: (checked: boolean) => void;
}

export function ShareSelection({
  agenda,
  selected,
  onToggle,
  search,
  onSearch,
  hits,
  searchFailed = false,
  includeCommitments,
  onIncludeCommitments,
}: ShareSelectionProps) {
  const agendaHeadingId = useId();
  const otherHeadingId = useId();
  const commitmentsHeadingId = useId();
  const items = agenda.items.slice(0, MAX_SHARE_NOTES);
  const shownIds = new Set(items.map((note) => note.id));
  const count = selected.length;
  const commitments = agenda.commitments;
  const includeLabel = interpolate(
    commitments.length === 1 ? copy.includeCommitmentsOne : copy.includeCommitmentsOther,
    { n: commitments.length },
  );

  return (
    <div className="sh__selection">
      <p className="sh__count" role="status">
        {interpolate(count === 1 ? copy.countOne : copy.countOther, { n: count })}
      </p>

      <section className="sh__group" aria-labelledby={agendaHeadingId}>
        <h3 className="section-label" id={agendaHeadingId}>
          {copy.agendaTitle}
        </h3>
        {items.map((note) => (
          <SelectionRow
            key={note.id}
            note={note}
            checked={selected.includes(note.id)}
            onToggle={onToggle}
          />
        ))}
      </section>

      <section className="sh__group" aria-labelledby={otherHeadingId}>
        <h3 className="section-label" id={otherHeadingId}>
          {copy.otherTitle}
        </h3>
        <input
          className="sh__search"
          type="search"
          aria-label={copy.searchLabel}
          placeholder={copy.searchPlaceholder}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        {searchFailed ? (
          <p className="ns__error" role="alert">
            {copy.status.loadError}
          </p>
        ) : null}
        {hits !== null && hits.length === 0 && !searchFailed ? (
          <p className="ns__hint" role="status">
            {copy.searchNone}
          </p>
        ) : null}
        {hits !== null && hits.length > 0 ? (
          <div className="sh__hits">
            {hits.map((hit) => (
              <SelectionRow
                key={hit.id}
                note={hit}
                checked={selected.includes(hit.id)}
                alreadyOnAgenda={shownIds.has(hit.id)}
                onToggle={onToggle}
              />
            ))}
          </div>
        ) : null}
      </section>

      {commitments.length > 0 ? (
        <section className="sh__group" aria-labelledby={commitmentsHeadingId}>
          <h3 className="section-label" id={commitmentsHeadingId}>
            {copy.commitmentsTitle}
          </h3>
          <label className="sh__row" data-checked={includeCommitments || undefined}>
            <input
              type="checkbox"
              checked={includeCommitments}
              onChange={(e) => onIncludeCommitments(e.target.checked)}
            />
            <span className="sh__row-text">
              <b>{includeLabel}</b>
              <small className="sh__row-hint">{copy.includeCommitmentsHint}</small>
            </span>
          </label>
          {includeCommitments ? (
            <ol className="sh__commit-list" aria-labelledby={commitmentsHeadingId}>
              {commitments.map((commitment) => (
                <li key={commitment.id}>{commitment.text}</li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
