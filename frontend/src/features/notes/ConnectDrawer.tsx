import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { suggestConnections, type AiOutcome } from '@/features/ai/api';
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import { type Candidate, type Connection, candidates, link, unlink } from './api';
import { DrawerShell } from './DrawerShell';
import { AiActionStatus } from './AiActionStatus';
import { useAiAction, type NeedsConsent } from './useAiAction';
import { useDebouncedValue } from './useDebouncedValue';

export interface ConnectDrawerProps extends NeedsConsent {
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

/** What `✦ Sugerir conexões` answered, joined with the local candidate it names. */
interface AiSuggestion {
  id: number;
  title: string;
  reason: string;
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
  given,
}: ConnectDrawerProps) {
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<'connect' | 'unlink' | null>(null);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  // Phase 4 (C7): the AI suggestions live for this drawer session only.
  const ai = useAiAction<{ suggestions: Array<{ note_id: number; reason: string }> }>();
  const [aiSuggestions, setAiSuggestions] = useState<AiSuggestion[] | null>(null);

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

  /** `✦ Sugerir conexões`: the LLM chooses among the local candidates (D-02) and explains why. */
  const runAiSuggestions = async () => {
    const titles = new Map<number, string>();
    for (const c of list) titles.set(c.id, c.title);
    const next = await ai.run(
      (): Promise<AiOutcome<{ suggestions: Array<{ note_id: number; reason: string }> }>> =>
        suggestConnections(noteId),
    );
    if (next.status !== 'done') return;
    const linked = new Set(connections.map((c) => c.id));
    setAiSuggestions(
      next.value.suggestions
        .filter((s) => titles.has(s.note_id) && !linked.has(s.note_id))
        .map((s) => ({ id: s.note_id, title: titles.get(s.note_id) ?? '', reason: s.reason })),
    );
  };
  const linkedNow = new Set(connections.map((c) => c.id));
  const shownAiSuggestions = (aiSuggestions ?? []).filter((s) => !linkedNow.has(s.id));

  return (
    <DrawerShell
      title={strings.notes.connectTitle}
      onClose={onClose}
      className="ns-drawer--connect"
    >
      <div className="cand">
        {/* Phase 4 (C7): on demand only; the LLM only sees the local candidates below. */}
        <div className="sug">
          <div className="sug__head">
            <Button
              variant="secondary"
              className="sug__btn"
              onClick={() => void runAiSuggestions()}
              disabled={given === false || ai.state.status === 'busy'}
              aria-busy={ai.state.status === 'busy' || undefined}
            >
              {ai.state.status === 'busy' ? strings.notes.aiConnecting : strings.notes.aiConnect}
            </Button>
            {given === false ? (
              <p className="ns__hint" role="alert">
                {strings.ai.status.consentRequired}
              </p>
            ) : null}
          </div>
          <AiActionStatus state={ai.state} />
          {ai.state.status === 'done' && aiSuggestions !== null ? (
            shownAiSuggestions.length > 0 ? (
              <>
                <p className="ns__hint">
                  {strings.notes.aiSuggestions} · <span>{strings.notes.aiSuggestionsAbout}</span>
                </p>
                <ul className="sug__list" aria-label={strings.notes.aiSuggestions}>
                  {shownAiSuggestions.map((suggestion) => (
                    <li key={suggestion.id} className="sug__item">
                      <div className="sug__text">
                        <b className="sug__title">{suggestion.title}</b>
                        <i className="sug__reason">{suggestion.reason}</i>
                      </div>
                      <Button
                        variant="secondary"
                        className="sug__action"
                        onClick={() => void linkOne(suggestion.id)}
                        disabled={busy}
                      >
                        {strings.notes.connectAction}
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="ns__hint">{strings.notes.aiSuggestionsNone}</p>
            )
          ) : null}
        </div>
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
