import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DB_NAME, type Draft, type LocalDB, DRAFT_KEY, closeLocalDB, openLocalDB } from './idb';
import { clearDraft, readDraft, saveDraft } from './draft';

import { deleteDB } from 'idb';

async function reset(): Promise<void> {
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

describe('draft autosave', () => {
  beforeEach(async () => {
    // Only timers: fake-indexeddb schedules with setImmediate and must keep working.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    await reset();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await reset();
  });

  it('debounces saves for 400 ms and persists the body', async () => {
    saveDraft('primeira');
    vi.advanceTimersByTime(300);
    saveDraft('segunda');
    vi.advanceTimersByTime(399);
    expect(await readDraft()).toBeUndefined();
    vi.advanceTimersByTime(1);
    await vi.advanceTimersByTimeAsync(0);
    const draft = await readDraft();
    expect(draft?.body).toBe('segunda');
    expect(typeof draft?.updatedAt).toBe('number');
  });

  it('never saves a whitespace-only draft (deletes it instead)', async () => {
    saveDraft('algo');
    vi.advanceTimersByTime(400);
    await vi.advanceTimersByTimeAsync(0);
    expect((await readDraft())?.body).toBe('algo');
    saveDraft('   \n ');
    vi.advanceTimersByTime(400);
    await vi.advanceTimersByTimeAsync(0);
    expect(await readDraft()).toBeUndefined();
  });

  it('clearDraft removes the stored draft and cancels a pending save', async () => {
    saveDraft('rascunho');
    vi.advanceTimersByTime(400);
    await vi.advanceTimersByTimeAsync(0);
    expect(await readDraft()).toBeDefined();
    await clearDraft();
    expect(await readDraft()).toBeUndefined();
    saveDraft('depois');
    await clearDraft();
    vi.advanceTimersByTime(500);
    await vi.advanceTimersByTimeAsync(0);
    expect(await readDraft()).toBeUndefined();
  });

  it('stores the draft under the "current" key only', async () => {
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    await db.put('draft', { body: 'x', updatedAt: 1 } satisfies Draft, DRAFT_KEY);
    expect((await readDraft())?.body).toBe('x');
  });
});

import type { IDBPDatabase } from 'idb';
