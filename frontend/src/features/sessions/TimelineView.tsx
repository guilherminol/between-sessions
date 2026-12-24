import { useCallback, useEffect, useRef, useState } from 'react';

import { strings } from '@/i18n';
import { formatDayMonthLong } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { type TagWithCount, listTags } from '@/features/voice/api';
import { displayTag } from '@/features/voice/ui/tagRules';

import { type SessionNote, type TimelineRead, getTimeline, searchNotes } from './api';
import { SessionCard } from './SessionCard';
import { AgendaItemCard, EmptyState, LoadError } from './shared';
import { useDebouncedValue } from './useDebouncedValue';

const copy = strings.sessions;

/** The search waits for a pause in typing (D-07): one FTS5 request per burst of keystrokes. */
const SEARCH_DEBOUNCE_MS = 250;
/** `GET /api/tags` most used first, at most this many chips (03-UI-SPEC § UI Considerations 3). */
const MAX_TAG_CHIPS = 12;

export interface TimelineViewProps {
  /** Opens the note sheet for a tapped note (since list or a session's triaged notes). */
  onOpenNote: (id: number) => void;
  /** Bump to refetch (a session was saved, a note changed in the sheet). */
  reloadKey?: number | string;
}

interface SearchState {
  /** The `{q, tag}` the results belong to; results of another key are stale and ignored. */
  key: string;
  notes: SessionNote[];
  failed: boolean;
}

function searchKey(q: string, tag: string | null): string {
  return `${q}\u0000${tag ?? ''}`;
}

/** Most used first, then alphabetically; the chips show capitalized names (D-16). */
function sortTags(tags: TagWithCount[]): TagWithCount[] {
  return [...tags]
    .sort((a, b) => b.usage_count - a.usage_count || a.name.localeCompare(b.name))
    .slice(0, MAX_TAG_CHIPS);
}

const SEARCH_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

/**
 * Linha do tempo (C6 + C7): the search bar and tag chips (server-side FTS5 through
 * `searchNotes`, debounced 250 ms), the notes since the last session and one `SessionCard` per
 * previous session. While a query is active the since list is replaced by the results.
 */
export function TimelineView({ onOpenNote, reloadKey = 0 }: TimelineViewProps) {
  const [timeline, setTimeline] = useState<TimelineRead | null>(null);
  const [failed, setFailed] = useState(false);
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const debouncedQ = useDebouncedValue(q, SEARCH_DEBOUNCE_MS);
  const [search, setSearch] = useState<SearchState | null>(null);
  const requestRef = useRef(0);

  // Later requests win: a slow earlier response never overwrites the timeline.
  const load = useCallback((): void => {
    const request = ++requestRef.current;
    getTimeline().then(
      (next) => {
        if (request !== requestRef.current) return;
        setTimeline(next);
        setFailed(false);
      },
      () => {
        if (request === requestRef.current) setFailed(true);
      },
    );
  }, []);

  useEffect(load, [load, reloadKey]);

  useEffect(() => {
    let active = true;
    listTags().then(
      (all) => {
        if (active) setTags(sortTags(all));
      },
      () => undefined, // the chips are optional: without tags the search still works
    );
    return () => {
      active = false;
    };
  }, []);

  const query = debouncedQ.trim();
  const filtering = query !== '' || tag !== null;
  const key = filtering ? searchKey(query, tag) : '';
  const settled = search?.key === key;
  const searching = filtering && !settled;
  const searchFailed = filtering && settled && search.failed === true;
  // undefined until the timeline loads; the same array afterwards (stable for the effect below)
  const sinceNotes = timeline?.notes_since;

  useEffect(() => {
    if (!filtering) return; // no filter: the notes since the last session, no request
    const request = ++requestRef.current;
    searchNotes({ q: query, tag }).then(
      (notes) => {
        if (request === requestRef.current) setSearch({ key, notes, failed: false });
      },
      () => {
        // keep the cards that were on screen (the last results, else the notes since)
        if (request === requestRef.current) {
          setSearch((latest) => ({
            key,
            notes: latest?.notes ?? sinceNotes ?? [],
            failed: true,
          }));
        }
      },
    );
  }, [filtering, key, query, tag, sinceNotes]);

  const busy = timeline === null && !failed;

  if (busy) {
    return <section className="tl" aria-busy="true" aria-label={copy.viewTimeline} />;
  }

  if (!timeline) {
    return (
      <section className="tl" aria-label={copy.viewTimeline}>
        <LoadError onRetry={load} />
      </section>
    );
  }

  // The last known cards stay on screen while a new search is in flight (and if it fails).
  const shown: SessionNote[] = filtering ? (search?.notes ?? sinceNotes ?? []) : (sinceNotes ?? []);

  return (
    <section className="tl" aria-busy="false" aria-label={copy.viewTimeline}>
      <div className="search" role="search" aria-label={copy.searchLabel}>
        {SEARCH_ICON}
        <input
          type="search"
          aria-label={copy.searchLabel}
          placeholder={copy.searchPlaceholder}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="chips-row">
        {tags.length > 0 ? (
          <div className="chips" role="group" aria-label={copy.filterLabel}>
            {tags.map((t) => {
              // Sent capitalized like every tag name (D-16); the server matches any casing
              const name = displayTag(t.name);
              const on = name === tag;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={on ? 'chip chip--on' : 'chip'}
                  aria-pressed={on}
                  onClick={() => setTag(on ? null : name)}
                >
                  {displayTag(t.name)}
                </button>
              );
            })}
          </div>
        ) : null}
        {filtering ? (
          <button
            type="button"
            className="tl-clear"
            onClick={() => {
              setQ('');
              setTag(null);
            }}
          >
            {copy.clearFilter}
          </button>
        ) : null}
      </div>

      <section className="tl-section" aria-labelledby="tl-since-title">
        <h3 className="tl-section__title" id="tl-since-title">
          {timeline.last_held_on
            ? interpolate(copy.sinceTitle, { date: formatDayMonthLong(timeline.last_held_on) })
            : copy.sinceTitleUndated}
        </h3>
        <div className="tl-notes-since" aria-busy={searching}>
          {searchFailed ? <LoadError /> : null}
          {shown.length === 0 && !searchFailed ? (
            <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
          ) : (
            <ul className="agenda-items">
              {shown.map((note) => (
                <AgendaItemCard key={note.id} note={note} onOpen={onOpenNote} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {timeline.sessions.length > 0 ? (
        <section className="tl-section" aria-labelledby="tl-previous-title">
          <h3 className="tl-section__title" id="tl-previous-title">
            {copy.previousTitle}
          </h3>
          <div className="tl-sessions">
            {timeline.sessions.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                onOpenNote={onOpenNote}
                onChanged={(updated) =>
                  setTimeline((latest) =>
                    latest
                      ? {
                          ...latest,
                          sessions: latest.sessions.map((s) => (s.id === updated.id ? updated : s)),
                        }
                      : latest,
                  )
                }
              />
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}
