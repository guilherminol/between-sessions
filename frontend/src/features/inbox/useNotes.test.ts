import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type IDBPDatabase, deleteDB } from 'idb';

import * as api from './api';
import { type LocalDB, type OutboxItem, DB_NAME, closeLocalDB, openLocalDB } from './idb';
import { resetQueueForTests } from './queue';
import { matchesFilter, mergeNotes, useNotes, type UseNotesParams } from './useNotes';

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listNotes: vi.fn(),
  createNote: vi.fn(),
  getNote: vi.fn(),
  countNotes: vi.fn(),
}));

const SERVER_NOTE = {
  id: 1,
  client_id: '11111111-1111-4111-8111-111111111111',
  title: 'Cena de série',
  body: 'Percebi que penso tanto antes de agir.',
  occurred_at: '2026-12-23T22:42:00-03:00',
  status: 'para_levar',
  source: 'voice',
  raw_transcript: '  Percebi que penso tanto antes de agir.  ',
  tags: [{ id: 3, name: 'certeza', kind: 'custom' }],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

/** Queued offline: one matches the query `certeza`, the other does not (tags stored lowercase). */
const QUEUED_MATCH: OutboxItem = {
  clientId: 'a0000000-0000-4000-8000-000000000001',
  body: 'Cena de série disparou busca por certeza\n\nQue travo antes de agir.',
  occurredAt: '2026-12-23T10:00:00-03:00',
  tags: ['certeza'],
};
const QUEUED_OTHER: OutboxItem = {
  clientId: 'a0000000-0000-4000-8000-000000000002',
  body: 'Culpa no domingo',
  occurredAt: '2026-12-22T10:00:00-03:00',
  tags: ['trabalho'],
};

function online(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

async function reset(): Promise<void> {
  resetQueueForTests();
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

/** Queued cards on disk before the hook mounts (the outbox is mirrored on mount). */
async function seedOutbox(items: OutboxItem[]): Promise<void> {
  const db: IDBPDatabase<LocalDB> = await openLocalDB();
  const tx = db.transaction('outbox', 'readwrite');
  await Promise.all(items.map((item) => tx.store.add(item)));
  await tx.done;
}

/** The debounce is the only timer under test: setImmediate (React, fake-indexeddb) keeps running. */
async function withFakeTimers(run: () => Promise<void>): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Mounts the hook unfiltered and waits for the first list request to settle. */
async function mount() {
  const hook = renderHook((params: UseNotesParams) => useNotes(params), { initialProps: {} });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

beforeEach(async () => {
  vi.mocked(api.listNotes).mockReset();
  vi.mocked(api.createNote).mockReset();
  online(true);
  await reset();
});
afterEach(reset);

describe('useNotes with voice fields', () => {
  it('maps source and tags from the server', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([SERVER_NOTE] as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({
      source: 'voice',
      tags: [{ id: 3, name: 'certeza', kind: 'custom' }],
    });
  });

  it('addNote with voice extras enqueues them and the local card shows voz + tags', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    vi.mocked(api.createNote).mockResolvedValue(SERVER_NOTE as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    online(false); // stays in the outbox
    let outcome: Awaited<ReturnType<typeof result.current.addNote>> | undefined;
    await act(async () => {
      outcome = await result.current.addNote('Percebi que penso tanto antes de agir.', {
        source: 'voice',
        rawTranscript: SERVER_NOTE.raw_transcript,
        tags: ['certeza'],
        clientId: SERVER_NOTE.client_id,
        occurredAt: SERVER_NOTE.occurred_at,
      });
    });
    expect(outcome).toMatchObject({ synced: false, queued: true });
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({
      source: 'voice',
      sync: 'local',
      tags: [{ id: null, name: 'certeza', kind: 'custom' }],
    });
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    const items = await db.getAll('outbox');
    expect(items[0]).toMatchObject({
      source: 'voice',
      tags: ['certeza'],
      clientId: SERVER_NOTE.client_id,
    });
  });

  it('a text note carries no voice fields', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    online(false);
    await act(async () => {
      await result.current.addNote('Só texto');
    });
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({ source: 'text', tags: [] });
  });
});

describe('useNotes search (Phase 3, D-07: server-side FTS5 debounced, queued cards matched locally)', () => {
  it('without params behaves like Phase 1: one request, no search state', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result } = await mount();
    expect(result.current).toMatchObject({ searching: false, filtered: false, loading: false });
    expect(api.listNotes).toHaveBeenCalledTimes(1);
    expect(api.listNotes).toHaveBeenLastCalledWith({});
  });

  it('sends the query to the server only after 250 ms and drops the intermediate values', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result, rerender } = await mount();
    expect(result.current.searching).toBe(false);
    await withFakeTimers(async () => {
      rerender({ q: 'cer' });
      rerender({ q: 'certeza' });
      await advance(249);
      expect(api.listNotes).toHaveBeenCalledTimes(1);
      expect(result.current.searching).toBe(false);
      await advance(1);
      expect(api.listNotes).toHaveBeenCalledTimes(2);
      expect(api.listNotes).toHaveBeenLastCalledWith({ q: 'certeza' });
      expect(result.current.filtered).toBe(true);
    });
  });

  it('searching is true while the request is in flight; a queued card is matched locally meanwhile', async () => {
    let resolveSearch: (notes: api.Note[]) => void = () => undefined;
    vi.mocked(api.listNotes).mockImplementation((params) =>
      params?.q
        ? new Promise<api.Note[]>((resolve) => {
            resolveSearch = resolve;
          })
        : Promise.resolve([]),
    );
    await seedOutbox([QUEUED_MATCH, QUEUED_OTHER]);
    const { result, rerender } = await mount();
    expect(result.current.notes.length).toBe(2);
    await withFakeTimers(async () => {
      rerender({ q: 'certeza' });
      await advance(250);
      expect(result.current.searching).toBe(true);
      // The server has not answered yet: the offline card is already found, the other already hidden.
      expect(result.current.notes.map((n) => n.title)).toEqual([
        'Cena de série disparou busca por certeza',
      ]);
      await act(async () => {
        resolveSearch([SERVER_NOTE] as never);
      });
      expect(result.current.searching).toBe(false);
      // Date order: the server note (Dec 23, 22:42) is newer than the queued one (Dec 23, 10:00).
      expect(result.current.notes.map((n) => n.key)).toEqual([
        'server-1',
        'local-a0000000-0000-4000-8000-000000000001',
      ]);
    });
  });

  it('does not refetch when the params are unchanged (same values, new object, or a query cleared inside the window)', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result, rerender } = await mount();
    await withFakeTimers(async () => {
      rerender({ q: 'certeza' });
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(2);
      rerender({ q: 'certeza' }); // same value
      rerender({ q: ' certeza ' }); // same value once trimmed
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(2);
      expect(result.current.notes.length).toBe(0);
      rerender({ q: '' }); // back to the Phase 1 list
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(3);
      expect(api.listNotes).toHaveBeenLastCalledWith({});
      expect(result.current.filtered).toBe(false);
      rerender({ q: 'nada' });
      rerender({ q: '' }); // typed and erased inside the window: nothing is sent
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(3);
    });
  });

  it('keeps a queued card that matches the query and hides the one that does not', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    await seedOutbox([QUEUED_MATCH, QUEUED_OTHER]);
    const { result, rerender } = await mount();
    expect(result.current.notes.length).toBe(2);
    await withFakeTimers(async () => {
      rerender({ q: 'certeza' });
      await advance(250);
      expect(api.listNotes).toHaveBeenLastCalledWith({ q: 'certeza' });
      expect(result.current.notes.map((n) => n.title)).toEqual([
        'Cena de série disparou busca por certeza',
      ]);
      expect(result.current.notes[0]).toMatchObject({ sync: 'local', serverId: null });
    });
  });

  it('filters queued cards by tag, case-insensitively (tags are stored lowercase)', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    await seedOutbox([QUEUED_MATCH, QUEUED_OTHER]);
    const { result, rerender } = await mount();
    await withFakeTimers(async () => {
      rerender({ tag: 'Trabalho' });
      await advance(250);
      expect(api.listNotes).toHaveBeenLastCalledWith({ tag: 'Trabalho' });
      expect(result.current.notes.map((n) => n.title)).toEqual(['Culpa no domingo']);
      rerender({ tag: 'ANSIEDADE' });
      await advance(250);
      expect(result.current.notes).toEqual([]); // no queued card carries it
    });
  });

  it('combines the query and the tag: a queued card must satisfy both', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    await seedOutbox([QUEUED_MATCH, QUEUED_OTHER]);
    const { result, rerender } = await mount();
    await withFakeTimers(async () => {
      rerender({ q: 'culpa', tag: 'trabalho' });
      await advance(250);
      expect(api.listNotes).toHaveBeenLastCalledWith({ q: 'culpa', tag: 'trabalho' });
      expect(result.current.notes.map((n) => n.title)).toEqual(['Culpa no domingo']);
    });
  });

  it('refresh keeps the active filter (a synced note re-reads the filtered list)', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result, rerender } = await mount();
    await withFakeTimers(async () => {
      rerender({ q: 'certeza' });
      await advance(250);
      vi.mocked(api.listNotes).mockClear();
      await act(async () => {
        await result.current.refresh();
      });
      expect(api.listNotes).toHaveBeenCalledTimes(1);
      expect(api.listNotes).toHaveBeenCalledWith({ q: 'certeza' });
    });
  });

  it('shows a queued card once while it is on the server and still in the outbox (deduped by client id)', async () => {
    const synced = {
      ...(SERVER_NOTE as unknown as api.Note),
      client_id: QUEUED_MATCH.clientId,
      title: 'Cena de série disparou busca por certeza',
    };
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    await seedOutbox([QUEUED_MATCH]);
    const { result, rerender } = await mount();
    await withFakeTimers(async () => {
      rerender({ q: 'certeza' });
      await advance(250);
      expect(result.current.notes.map((n) => n.key)).toEqual([
        'local-a0000000-0000-4000-8000-000000000001',
      ]);
      // The note reached the server; the outbox row goes away only after the response, so for a
      // moment both exist — the filtered list must still show a single (synced) card.
      vi.mocked(api.listNotes).mockResolvedValue([synced] as never);
      await act(async () => {
        await result.current.refresh();
      });
      expect(result.current.notes.map((n) => n.key)).toEqual(['server-1']);
      expect(result.current.notes[0]).toMatchObject({ sync: 'synced' });
    });
  });
});

describe('matchesFilter (pure, mirrors the server: diacritic-insensitive, every token, ANDed)', () => {
  const card = {
    title: 'Cena de série',
    body: 'Busca por certeza antes de agir',
    tags: [{ id: null, name: 'trabalho', kind: 'custom' as const }],
  };

  it('matches every token of the query, case- and diacritic-insensitively, in title or body', () => {
    expect(matchesFilter(card, 'certeza', null)).toBe(true);
    expect(matchesFilter(card, 'CERTEZA', null)).toBe(true);
    expect(matchesFilter(card, 'serie', null)).toBe(true); // "série" without the accent
    expect(matchesFilter(card, 'agir cena', null)).toBe(true); // tokens may span title and body
    expect(matchesFilter(card, 'certeza culpa', null)).toBe(false); // AND: one missing token hides the card
    expect(matchesFilter(card, 'angústia', null)).toBe(false);
  });

  it('matches the tag through normalizeTag (any casing, collapsed whitespace)', () => {
    expect(matchesFilter(card, '', 'TRABALHO')).toBe(true);
    expect(matchesFilter(card, '', ' trabalho ')).toBe(true);
    expect(matchesFilter(card, '', 'Ansiedade')).toBe(false);
  });

  it('needs both when a query and a tag are given; an empty filter matches everything', () => {
    expect(matchesFilter(card, 'certeza', 'trabalho')).toBe(true);
    expect(matchesFilter(card, 'culpa', 'trabalho')).toBe(false);
    expect(matchesFilter(card, '', null)).toBe(true);
    expect(matchesFilter(card, '   ', null)).toBe(true);
    expect(matchesFilter({ ...card, tags: [] }, '', null)).toBe(true);
  });
});

describe('mergeNotes', () => {
  const server = (id: number, clientId: string, occurredAt: string) => ({
    key: `server-${id}`,
    serverId: id,
    clientId,
    title: `Nota ${id}`,
    body: `Nota ${id}`,
    occurredAt,
    status: 'para_levar' as const,
    source: 'text' as const,
    tags: [],
    sync: 'synced' as const,
  });

  it('dedupes queued rows already on the server (same client id), sorts by date and applies the filter locally', () => {
    const merged = mergeNotes(
      [server(1, 'c-1', '2026-12-20T10:00:00Z'), server(2, 'c-synced', '2026-12-19T10:00:00Z')],
      [
        { clientId: 'c-synced', body: 'Já no servidor', occurredAt: '2026-12-19T10:00:00Z' },
        { clientId: 'c-3', body: 'Cena de certeza', occurredAt: '2026-12-23T10:00:00Z' },
        { clientId: 'c-4', body: 'Culpa no domingo', occurredAt: '2026-12-22T10:00:00Z' },
      ],
      new Set(),
      { q: 'certeza', tag: null },
    );
    expect(merged.map((n) => n.key)).toEqual(['local-c-3', 'server-1', 'server-2']);
    expect(merged[0]).toMatchObject({ sync: 'local', serverId: null });
  });

  it('marks a queued card that is being sent as syncing', () => {
    const merged = mergeNotes(
      [],
      [{ clientId: 'c-3', body: 'Cena', occurredAt: '2026-12-23T10:00:00Z' }],
      new Set(['c-3']),
      { q: '', tag: null },
    );
    expect(merged[0]).toMatchObject({ sync: 'syncing' });
  });
});
