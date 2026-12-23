import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB, type IDBPDatabase } from 'idb';

import * as api from './api';
import { type LocalDB, DB_NAME, closeLocalDB, openLocalDB } from './idb';
import { enqueue, flush, pendingCount, resetQueueForTests, subscribeQueue } from './queue';

vi.mock('./api', () => ({ createNote: vi.fn() }));

function online(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

async function outboxSize(): Promise<number> {
  const db: IDBPDatabase<LocalDB> = await openLocalDB();
  return db.count('outbox');
}

/** Polls until the condition holds (IndexedDB work settles on later macrotasks). */
async function until(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function reset(): Promise<void> {
  resetQueueForTests();
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

describe('outbox queue', () => {
  beforeEach(async () => {
    vi.mocked(api.createNote).mockReset();
    online(false); // deterministic: enqueue never auto-flushes; tests flush explicitly
    await reset();
  });

  afterEach(async () => {
    await reset();
  });

  it('sends queued notes in FIFO order and empties the outbox', async () => {
    vi.mocked(api.createNote).mockImplementation(
      async (p) => ({ id: 1, client_id: p.client_id }) as never,
    );
    await enqueue({ clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    await enqueue({ clientId: 'b', body: 'B', occurredAt: '2026-12-23T10:01:00Z' });
    await enqueue({ clientId: 'c', body: 'C', occurredAt: '2026-12-23T10:02:00Z' });
    const result = await flush();
    expect(api.createNote).toHaveBeenCalledTimes(3);
    expect(vi.mocked(api.createNote).mock.calls.map((c) => c[0].client_id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(api.createNote).toHaveBeenCalledWith({
      body: 'B',
      client_id: 'b',
      occurred_at: '2026-12-23T10:01:00Z',
    });
    expect(result).toEqual({ sent: 3, failed: false, networkError: false });
    expect(await pendingCount()).toBe(0);
  });

  it('concurrent flush() calls share one in-flight request (no duplicates)', async () => {
    let resolve!: () => void;
    let calls = 0;
    vi.mocked(api.createNote).mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? new Promise((r) => (resolve = () => r({ id: 1 } as never)))
        : Promise.resolve({ id: 2 } as never);
    });
    await enqueue({ clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    await enqueue({ clientId: 'b', body: 'B', occurredAt: '2026-12-23T10:01:00Z' });
    online(true);
    const first = flush();
    const second = flush();
    expect(first).toBe(second);
    await until(() => vi.mocked(api.createNote).mock.calls.length === 1);
    resolve();
    await first;
    await flush();
    expect(vi.mocked(api.createNote).mock.calls.map((c) => c[0].client_id)).toEqual(['a', 'b']);
  });

  it('a failing POST stops the flush and keeps the remaining items', async () => {
    vi.mocked(api.createNote).mockImplementation(async (p) => {
      if (p.client_id === 'b') throw new Error('network error');
      return { id: 1 } as never;
    });
    await enqueue({ clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    await enqueue({ clientId: 'b', body: 'B', occurredAt: '2026-12-23T10:01:00Z' });
    await enqueue({ clientId: 'c', body: 'C', occurredAt: '2026-12-23T10:02:00Z' });
    online(true);
    const result = await flush();
    expect(result).toEqual({ sent: 1, failed: true, networkError: true });
    expect(api.createNote).toHaveBeenCalledTimes(2);
    expect(await outboxSize()).toBe(2);
    // Retry later sends the rest in order.
    vi.mocked(api.createNote).mockImplementation(async () => ({ id: 2 }) as never);
    expect(await flush()).toEqual({ sent: 2, failed: false, networkError: false });
    expect(await outboxSize()).toBe(0);
  });

  it('a duplicate client_id answered with 200 removes the item (idempotent)', async () => {
    vi.mocked(api.createNote).mockResolvedValue({ id: 7 } as never);
    await enqueue({ clientId: 'dup', body: 'D', occurredAt: '2026-12-23T10:00:00Z' });
    online(true);
    expect((await flush()).sent).toBe(1);
    expect(await outboxSize()).toBe(0);
  });

  it('does not flush while offline and flushes on the online event', async () => {
    online(false);
    vi.mocked(api.createNote).mockResolvedValue({ id: 1 } as never);
    await enqueue({ clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    expect(api.createNote).not.toHaveBeenCalled();
    expect(await outboxSize()).toBe(1);
    online(true);
    window.dispatchEvent(new Event('online'));
    await until(() => vi.mocked(api.createNote).mock.calls.length === 1);
    await flush();
    expect(await outboxSize()).toBe(0);
  });

  it('notifies subscribers with pending and syncing state', async () => {
    const pending: number[] = [];
    const syncingSeen: boolean[] = [];
    const unsubscribe = subscribeQueue((s) => {
      pending.push(s.pending);
      syncingSeen.push(s.syncing.has('a'));
    });
    let release!: () => void;
    vi.mocked(api.createNote).mockImplementation(
      () => new Promise((r) => (release = () => r({ id: 1 } as never))),
    );
    await enqueue({ clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    expect(pending.at(-1)).toBe(1);
    online(true);
    const done = flush();
    await until(() => syncingSeen.at(-1) === true);
    release();
    await done;
    unsubscribe();
    expect(syncingSeen.at(-1)).toBe(false);
    expect(pending.at(-1)).toBe(0);
  });
});

// --- Phase 2: outbox items may carry voice fields (plan 02-02 Task 1) -----------------

describe('outbox voice fields', () => {
  it('round-trips an outbox item with rawTranscript, source and tags through the store', async () => {
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    const id = await db.add('outbox', {
      clientId: 'v1',
      body: 'Nota por voz',
      occurredAt: '2026-12-23T22:42:00-03:00',
      source: 'voice',
      rawTranscript: '  Nota por voz  ',
      tags: ['ansiedade'],
    });
    const stored = await db.get('outbox', id);
    expect(stored).toMatchObject({
      clientId: 'v1',
      source: 'voice',
      rawTranscript: '  Nota por voz  ',
      tags: ['ansiedade'],
    });
  });
});

describe('outbox voice fields on the wire', () => {
  beforeEach(async () => {
    vi.mocked(api.createNote).mockReset();
    online(false);
    await reset();
  });

  afterEach(async () => {
    await reset();
  });

  it('posts a voice item with source, raw_transcript and tags; a text item without them', async () => {
    vi.mocked(api.createNote).mockImplementation(
      async (p) => ({ id: 1, client_id: p.client_id }) as never,
    );
    online(false);
    await enqueue({
      clientId: 'v',
      body: 'Nota por voz',
      occurredAt: '2026-12-23T22:42:00-03:00',
      source: 'voice',
      rawTranscript: '  Nota por voz  ',
      tags: ['ansiedade', 'Trabalho'],
    });
    await enqueue({
      clientId: 't',
      body: 'Nota digitada',
      occurredAt: '2026-12-23T22:43:00-03:00',
    });
    await flush();
    const calls = vi.mocked(api.createNote).mock.calls.map((c) => c[0]);
    expect(calls[0]).toEqual({
      body: 'Nota por voz',
      client_id: 'v',
      occurred_at: '2026-12-23T22:42:00-03:00',
      source: 'voice',
      raw_transcript: '  Nota por voz  ',
      tags: ['ansiedade', 'Trabalho'],
    });
    expect(calls[1]).toEqual({
      body: 'Nota digitada',
      client_id: 't',
      occurred_at: '2026-12-23T22:43:00-03:00',
    });
    expect('source' in (calls[1] as object)).toBe(false);
  });
});
