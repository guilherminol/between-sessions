import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type DBSchema, type IDBPDatabase, deleteDB, openDB } from 'idb';

import {
  DB_NAME,
  DB_VERSION,
  DRAFT_KEY,
  type LocalDB,
  clearLocalData,
  closeLocalDB,
  openLocalDB,
} from './idb';

/** A Phase 1 (version 1) database exactly as the shipped code created it. */
interface V1DB extends DBSchema {
  draft: { key: string; value: { body: string; updatedAt: number } };
  outbox: {
    key: number;
    value: { id?: number; clientId: string; body: string; occurredAt: string };
  };
}

async function reset(): Promise<void> {
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

describe('IndexedDB schema', () => {
  beforeEach(reset);
  afterEach(reset);

  it('upgrades a version 1 database to version 2 without losing the draft or the outbox', async () => {
    const v1: IDBPDatabase<V1DB> = await openDB<V1DB>(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('draft');
        db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      },
    });
    await v1.put('draft', { body: 'rascunho da fase 1', updatedAt: 1 }, DRAFT_KEY);
    await v1.add('outbox', { clientId: 'a', body: 'A', occurredAt: '2026-12-23T10:00:00Z' });
    await v1.add('outbox', { clientId: 'b', body: 'B', occurredAt: '2026-12-23T10:01:00Z' });
    v1.close();

    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    expect(db.version).toBe(2);
    expect(DB_VERSION).toBe(2);
    expect([...db.objectStoreNames].sort()).toEqual(['chunks', 'draft', 'outbox', 'recordings']);
    expect((await db.get('draft', DRAFT_KEY))?.body).toBe('rascunho da fase 1');
    expect(await db.count('outbox')).toBe(2);

    await clearLocalData();
    expect(await db.count('draft')).toBe(0);
    expect(await db.count('outbox')).toBe(0);
  });

  it('creates all four stores on a fresh database and clears recordings and chunks on logout', async () => {
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    expect([...db.objectStoreNames].sort()).toEqual(['chunks', 'draft', 'outbox', 'recordings']);
    await db.put('recordings', {
      clientId: 'r',
      createdAt: 1,
      occurredAt: '2026-12-23T10:00:00Z',
      mimeType: 'audio/webm',
      extension: 'webm',
      state: 'ready',
      durationMs: 1000,
      sizeBytes: 10,
      chunkCount: 1,
      lastChunkAt: 1,
    });
    const id = (await db.getAll('recordings'))[0]?.id as number;
    await db.add('chunks', { recordingId: id, seq: 0, blob: new Blob(['x']), size: 1 });
    await db.put('draft', { body: 'd', updatedAt: 1 }, DRAFT_KEY);
    await clearLocalData();
    const tx = db.transaction(['draft', 'outbox', 'recordings', 'chunks'], 'readonly');
    for (const store of ['draft', 'outbox', 'recordings', 'chunks'] as const) {
      expect(await tx.objectStore(store).count()).toBe(0);
    }
    await tx.done;
  });
});
