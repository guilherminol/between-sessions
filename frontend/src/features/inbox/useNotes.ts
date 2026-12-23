import { useCallback, useEffect, useMemo, useState } from 'react';

import { deriveTitle, listNotes, type Note } from './api';
import { type OutboxItem, openLocalDB } from './idb';
import { enqueue, flush, subscribeQueue, type QueueSnapshot } from './queue';

export type SyncState = 'synced' | 'local' | 'syncing';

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
  status: 'para_levar';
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

export interface UseNotesResult {
  notes: NoteView[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  refresh: () => Promise<void>;
  /** Saves a note through the outbox (optimistic card) and flushes when online; never throws. */
  addNote: (body: string, extra?: AddNoteExtra) => Promise<SaveOutcome>;
}

export interface AddNoteExtra {
  source?: 'text' | 'voice';
  rawTranscript?: string;
  tags?: string[];
  /** A voice note keeps the recording's client id and date (the note is the recording). */
  clientId?: string;
  occurredAt?: string;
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

export function useNotes(): UseNotesResult {
  const [serverNotes, setServerNotes] = useState<NoteView[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [syncing, setSyncing] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'network' | 'generic' | null>(null);

  const load = useCallback((): Promise<Note[]> => listNotes(), []);

  useEffect(() => {
    let active = true;
    load()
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
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    try {
      const list = await load();
      setServerNotes(list.map(fromServer));
      setError(null);
    } catch (err) {
      setError(classifyError(err));
    }
  }, [load]);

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

  const notes = useMemo(() => {
    if (outbox.length === 0) return serverNotes;
    const syncedIds = new Set(serverNotes.map((n) => n.clientId));
    const locals = outbox
      .filter((i) => !syncedIds.has(i.clientId))
      .map((i) => fromOutbox(i, syncing));
    return [...serverNotes, ...locals].sort(byDateDesc);
  }, [serverNotes, outbox, syncing]);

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

  return { notes, loading, error, refresh, addNote };
}
