import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { normalizeTag } from '@/features/voice/ui/tagRules';

import { type ListNotesParams, type Note, type NoteStatus, deriveTitle, listNotes } from './api';
import { type OutboxItem, openLocalDB } from './idb';
import { enqueue, flush, subscribeQueue, type QueueSnapshot } from './queue';
import { useDebouncedValue } from './useDebouncedValue';

export type SyncState = 'synced' | 'local' | 'syncing';

/** Phase 3 (D-07): the search waits this long after the last change before asking the server. */
export const SEARCH_DEBOUNCE_MS = 250;

/** One card: a server note or a queued (local) note, merged in date order. */
export interface NoteTagView {
  id: number | null;
  name: string;
  kind: 'emotion' | 'trigger' | 'custom';
}

export interface NoteView {
  key: string;
  /** Numeric server id once synced (needed to attach kept audio); null while queued. */
  serverId: number | null;
  clientId: string;
  title: string;
  body: string;
  occurredAt: string;
  status: NoteStatus;
  source: 'text' | 'voice';
  tags: NoteTagView[];
  sync: SyncState;
}

export interface SaveOutcome {
  /** True when the note reached the server. */
  synced: boolean;
  /** True when the note stays in the outbox because of a network failure or offline mode. */
  queued: boolean;
}

export interface UseNotesParams {
  /** The search text as typed (trimmed here; blank means no query). Lives in the page, never persisted. */
  q?: string;
  /** The pressed tag chip, in any casing; null or undefined clears the filter. */
  tag?: string | null;
}

export interface UseNotesResult {
  notes: NoteView[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  refresh: () => Promise<void>;
  /** Saves a note through the outbox (optimistic card) and flushes when online; never throws. */
  addNote: (body: string, extra?: AddNoteExtra) => Promise<SaveOutcome>;
  /** True from the moment the debounced `{q, tag}` changes until its list request settles. */
  searching: boolean;
  /** True when the list on screen was requested with a query or a tag filter. */
  filtered: boolean;
}

export interface AddNoteExtra {
  source?: 'text' | 'voice';
  rawTranscript?: string;
  tags?: string[];
  /** A voice note keeps the recording's client id and date (the note is the recording). */
  clientId?: string;
  occurredAt?: string;
}

/** The filter the list is shown with: `q` trimmed (blank = none) and one pressed tag (or null). */
export interface NoteFilter {
  q: string;
  tag: string | null;
}

export function hasFilter({ q, tag }: NoteFilter): boolean {
  return q !== '' || tag !== null;
}

/** Only the params that carry a value reach the query string (Phase 1 list when nothing is filtered). */
export function toListParams({ q, tag }: NoteFilter): ListNotesParams {
  return {
    ...(q ? { q } : {}),
    ...(tag ? { tag } : {}),
  };
}

/** Value comparison: a filter typed and erased inside the debounce window is not a change. */
function sameFilter(a: NoteFilter, b: NoteFilter): boolean {
  return a.q === b.q && a.tag === b.tag;
}

export function classifyError(err: unknown): 'network' | 'generic' {
  return err instanceof Error && err.message === 'network error' ? 'network' : 'generic';
}

function fromServer(note: Note): NoteView {
  return {
    key: `server-${note.id}`,
    serverId: note.id,
    clientId: note.client_id,
    title: note.title,
    body: note.body,
    occurredAt: note.occurred_at,
    status: note.status,
    source: note.source,
    tags: note.tags,
    sync: 'synced',
  };
}

function fromOutbox(item: OutboxItem, syncing: ReadonlySet<string>): NoteView {
  return {
    key: `local-${item.clientId}`,
    serverId: null,
    clientId: item.clientId,
    title: deriveTitle(item.body),
    body: item.body,
    occurredAt: item.occurredAt,
    status: 'para_levar',
    source: item.source ?? 'text',
    tags: (item.tags ?? []).map((name) => ({ id: null, name, kind: 'custom' as const })),
    sync: syncing.has(item.clientId) ? 'syncing' : 'local',
  };
}

function byDateDesc(a: NoteView, b: NoteView): number {
  return Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
}

/** Case- and accent-insensitive text, like the server tokenizer (`unicode61 remove_diacritics 2`). */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Local twin of the server search for cards the server cannot know (queued offline): every
 * whitespace token of `q` must appear in the title or the body, and the tag must be one of the
 * card's tags whatever the casing. A blank filter matches everything.
 */
export function matchesFilter(
  card: Pick<NoteView, 'title' | 'body' | 'tags'>,
  q: string,
  tag: string | null,
): boolean {
  if (tag !== null && tag !== '') {
    const wanted = normalizeTag(tag);
    if (!card.tags.some((t) => normalizeTag(t.name) === wanted)) return false;
  }
  const tokens = q.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const text = fold(`${card.title}\n${card.body}`);
  return tokens.every((token) => text.includes(fold(token)));
}

/**
 * The one merge: server cards plus the queued rows the server does not have yet (deduped by
 * client id), in date order. Queued cards only stay when they match the filter — the server has
 * already filtered its own — so an offline note is never hidden by the server search.
 */
export function mergeNotes(
  server: NoteView[],
  outbox: OutboxItem[],
  syncing: ReadonlySet<string>,
  filter: NoteFilter,
): NoteView[] {
  const synced = new Set(server.map((n) => n.clientId));
  const locals = outbox
    .filter((item) => !synced.has(item.clientId))
    .map((item) => fromOutbox(item, syncing))
    .filter((card) => matchesFilter(card, filter.q, filter.tag));
  return [...server, ...locals].sort(byDateDesc);
}

export function useNotes(params: UseNotesParams = {}): UseNotesResult {
  const q = params.q?.trim() ?? '';
  const tag = params.tag?.trim() || null;
  const [serverNotes, setServerNotes] = useState<NoteView[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [syncing, setSyncing] = useState<ReadonlySet<string>>(new Set());
  /** Params of the last list request that settled; null until the first one does (that is `loading`). */
  const [settledFor, setSettledFor] = useState<ListNotesParams | null>(null);
  const [error, setError] = useState<'network' | 'generic' | null>(null);

  // Phase 3 (D-07): {q, tag} is debounced as one value, compared by value so nothing refetches
  // until the filter really changed; the first value is never delayed.
  const filter = useMemo<NoteFilter>(() => ({ q, tag }), [q, tag]);
  const debounced = useDebouncedValue(filter, SEARCH_DEBOUNCE_MS, sameFilter);
  const listParams = useMemo(() => toListParams(debounced), [debounced]);

  // `refresh` reads the filter of the moment without changing identity (the outbox mirror below
  // subscribes once), so the ref is written from an effect, never during render.
  const latestParams = useRef<ListNotesParams>(listParams);
  useEffect(() => {
    latestParams.current = listParams;
  }, [listParams]);

  useEffect(() => {
    let active = true;
    listNotes(listParams)
      .then((list) => {
        if (active) {
          setServerNotes(list.map(fromServer));
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(classifyError(err));
      })
      .finally(() => {
        if (active) setSettledFor(listParams);
      });
    return () => {
      active = false;
    };
  }, [listParams]);

  const refresh = useCallback(async () => {
    const requested = latestParams.current;
    try {
      const list = await listNotes(requested);
      // A slower answer for a filter the patient already left must not overwrite the current one.
      if (latestParams.current !== requested) return;
      setServerNotes(list.map(fromServer));
      setError(null);
    } catch (err) {
      if (latestParams.current === requested) setError(classifyError(err));
    }
  }, []);

  // Mirror the outbox; when it drains to empty (sync done), re-fetch the server list so the
  // local cards become synced cards with their server ids.
  useEffect(() => {
    let active = true;
    let hadPending = false;
    const readOutbox = async () => {
      const db = await openLocalDB();
      const items = await db.getAll('outbox');
      return items.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    };
    const apply = (snapshot: QueueSnapshot) => {
      if (!active) return;
      setSyncing(new Set(snapshot.syncing));
      void readOutbox()
        .then((items) => {
          if (!active) return;
          setOutbox(items);
          if (hadPending && items.length === 0) void refresh();
          hadPending = items.length > 0;
        })
        .catch(() => undefined);
    };
    apply({ pending: 0, syncing: new Set() });
    const unsubscribe = subscribeQueue(apply);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [refresh]);

  const notes = useMemo(
    () => mergeNotes(serverNotes, outbox, syncing, debounced),
    [serverNotes, outbox, syncing, debounced],
  );

  const addNote = useCallback(
    async (body: string, extra?: AddNoteExtra): Promise<SaveOutcome> => {
      await enqueue({
        clientId: extra?.clientId ?? crypto.randomUUID(),
        body,
        occurredAt: extra?.occurredAt ?? new Date().toISOString(),
        ...(extra?.source === 'voice'
          ? { source: 'voice' as const, rawTranscript: extra.rawTranscript, tags: extra.tags }
          : {}),
      });
      if (!navigator.onLine) return { synced: false, queued: true };
      const result = await flush();
      if (result.sent > 0) await refresh();
      return { synced: !result.failed, queued: result.failed };
    },
    [refresh],
  );

  const loading = settledFor === null;
  // Derived, never set from an effect: the filter moved and its request has not settled yet.
  const searching = settledFor !== null && settledFor !== listParams;

  return {
    notes,
    loading,
    error,
    refresh,
    addNote,
    searching,
    filtered: hasFilter(debounced),
  };
}
