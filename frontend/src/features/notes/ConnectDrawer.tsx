import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import { type Candidate, type Connection, candidates, link, unlink } from './api';
import { DrawerShell } from './DrawerShell';
import { useDebouncedValue } from './useDebouncedValue';

export interface ConnectDrawerProps {
  noteId: number;
  /** The note's current connections: listed here with `Desvincular`. */
  connections: Connection[];
  onClose: () => void;
  /** Asks the owner to reload both lists after a link or an unlink. */
  onChange: () => Promise<void> | void;
  /** Opens a linked note in the same sheet (its title becomes a button). */
  onOpenNote?: (noteId: number) => void;
}

const SEARCH_DEBOUNCE_MS = 250;

interface Suggestions {
  id: number;
  query: string;
  list: Candidate[];
  failed: boolean;
}

/** Why a candidate is suggested (D-08): shared tags first, then the matched excerpt. */
function reason(candidate: Candidate): string | null {
  if (candidate.shared_tags > 1) {
    return interpolate(strings.notes.connectOther, { n: candidate.shared_tags });
  }
  if (candidate.shared_tags === 1) return strings.notes.connectOne;
  if (candidate.snippet) return strings.notes.connectSnippet;
  return null;
}

/**
 * C17: the `+ Conectar` drawer — a labeled search (debounced 250 ms) over local suggestions
 * (`GET …/connections/candidates`, nothing leaves the server), a `Conectar` per candidate and
 * `Desvincular` on the notes already linked. Linking and unlinking are one tap each; both
 * refresh the two lists through `onChange`.
 */
export function ConnectDrawer({
  noteId,
  connections,
  onClose,
  onChange,
  onOpenNote,
}: ConnectDrawerProps) {
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<'connect' | 'unlink' | null>(null);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  // Suggestions on open (shared tags, no query) and after the search settles; only the latest
  // answer lands, and a link or unlink asks for them again (linked notes leave the list).
  useEffect(() => {
    const request = ++sequence.current;
    candidates(noteId, debounced).then(
      (list) => {
        if (request === sequence.current)
          setSuggestions({ id: noteId, query: debounced, list, failed: false });
      },
      () => {
        if (request === sequence.current)
          setSuggestions({ id: noteId, query: debounced, list: [], failed: true });
      },
    );
  }, [noteId, debounced, refreshKey]);

  const current =
    suggestions?.id === noteId && suggestions.query === debounced ? suggestions : null;
  const loading = current === null;
  const list = current?.list ?? [];
  const loadFailed = current?.failed ?? false;

  const changed = async () => {
    await onChange();
    setRefreshKey((n) => n + 1);
  };

  const linkOne = async (otherId: number) => {
    setBusy(true);
    setError(null);
    try {
      await link(noteId, otherId);
      await changed();
    } catch {
      setError('connect');
    } finally {
      setBusy(false);
    }
  };

  const unlinkOne = async (otherId: number) => {
    setBusy(true);
    setError(null);
    try {
      await unlink(noteId, otherId);
      await changed();
    } catch {
      setError('unlink');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DrawerShell
      title={strings.notes.connectTitle}
      onClose={onClose}
      className="ns-drawer--connect"
    >
      <div className="cand">
        <div className="cand__search" role="search">
          <svg
            className="cand__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <circle cx={11} cy={11} r={7} />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            className="cand__input"
            aria-label={strings.notes.connectSearchLabel}
            placeholder={strings.notes.connectPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <span className="ns__hint">{strings.notes.connectHint}</span>

        {error === 'connect' || loadFailed ? (
          <p className="ns__error" role="alert">
            {strings.notes.connectError}
          </p>
        ) : null}
        {error === 'unlink' ? (
          <p className="ns__error" role="alert">
            {strings.notes.unlinkError}
          </p>
        ) : null}

        {connections.length > 0 ? (
          <ul className="cand__list" aria-label={strings.notes.connectionsSection}>
            {connections.map((other) => (
              <li key={other.id} className="cand__item">
                <div className="cand__text">
                  {onOpenNote ? (
                    <button
                      type="button"
                      className="cand__open"
                      onClick={() => onOpenNote(other.id)}
                    >
                      {other.title}
                    </button>
                  ) : (
                    <b className="cand__title">{other.title}</b>
                  )}
                  <small className="cand__meta">
                    {formatRelativeDay(other.occurred_at)} · {strings.notes.linkedHint}
                  </small>
                </div>
                <button
                  type="button"
                  className="ns__text-btn"
                  aria-label={interpolate(strings.notes.unlinkFrom, { title: other.title })}
                  onClick={() => void unlinkOne(other.id)}
                  disabled={busy}
                >
                  {strings.notes.unlink}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {loading ? (
          <p className="ns__hint" role="status">
            {strings.common.loading}
          </p>
        ) : loadFailed ? null : list.length === 0 ? (
          <p className="ns__hint">{strings.notes.connectNone}</p>
        ) : (
          <ul className="cand__list">
            {list.map((candidate) => (
              <li key={candidate.id} className="cand__item">
                <div className="cand__text">
                  <b className="cand__title">{candidate.title}</b>
                  <small className="cand__meta">
                    {formatRelativeDay(candidate.occurred_at)}
                    {reason(candidate) ? ` · ${reason(candidate)}` : ''}
                  </small>
                  {candidate.snippet ? (
                    <span className="cand__snippet">{candidate.snippet}</span>
                  ) : null}
                </div>
                <Button
                  variant="secondary"
                  className="cand__action"
                  onClick={() => void linkOne(candidate.id)}
                  disabled={busy}
                >
                  {strings.notes.connectAction}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DrawerShell>
  );
}
