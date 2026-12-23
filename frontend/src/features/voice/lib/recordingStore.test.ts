import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type IDBPDatabase, deleteDB } from 'idb';

import { DB_NAME, type LocalDB, closeLocalDB, openLocalDB } from '@/features/inbox/idb';

import {
  appendChunk,
  clearRecordings,
  counts,
  createRecording,
  deleteRecording,
  getBlob,
  getRecording,
  listFailed,
  listInterrupted,
  listReady,
  patchRecording,
  rawCounts,
  readChunks,
  resetRecordingStoreForTests,
  subscribeRecordings,
} from './recordingStore';

async function reset(): Promise<void> {
  resetRecordingStoreForTests();
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

const META = {
  clientId: 'rec-1',
  occurredAt: '2026-12-23T22:42:00-03:00',
  mimeType: 'audio/webm;codecs=opus',
  extension: 'webm' as const,
};

async function until(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('recording store', () => {
  beforeEach(reset);
  afterEach(reset);

  it('creates a recording row in the recording state with zeroed counters', async () => {
    const row = await createRecording(META);
    expect(row.id).toBeTypeOf('number');
    expect(row.state).toBe('recording');
    expect(row.chunkCount).toBe(0);
    expect(row.sizeBytes).toBe(0);
    expect(row.lastChunkAt).toBeNull();
    expect(row.mimeType).toBe('audio/webm;codecs=opus');
  });

  it('persists chunks in order and updates size, count and lastChunkAt', async () => {
    const row = await createRecording(META);
    const id = row.id as number;
    await appendChunk(id, new Blob(['aaa']), 0);
    await appendChunk(id, new Blob(['bb']), 1);
    await appendChunk(id, new Blob(['c']), 2);
    const after = await getRecording(id);
    expect(after?.chunkCount).toBe(3);
    expect(after?.sizeBytes).toBe(6);
    expect(after?.lastChunkAt).toBeGreaterThan(0);
    const blobs = await readChunks(id);
    expect(blobs.map((b) => b.size)).toEqual([3, 2, 1]);
    const blob = await getBlob(id);
    expect(blob.type).toBe('audio/webm;codecs=opus');
    expect(blob.size).toBe(6);
  });

  it('lists interrupted recordings only when they already hold chunks', async () => {
    const empty = await createRecording(META);
    const withChunks = await createRecording({ ...META, clientId: 'rec-2' });
    await appendChunk(withChunks.id as number, new Blob(['x']), 0);
    const interrupted = await listInterrupted();
    expect(interrupted.map((r) => r.clientId)).toEqual(['rec-2']);
    expect(interrupted[0]?.id).toBe(withChunks.id);
    expect((await getRecording(empty.id as number))?.state).toBe('recording');
  });

  it('patches state and moves the row between lists', async () => {
    const row = await createRecording(META);
    const id = row.id as number;
    await appendChunk(id, new Blob(['x']), 0);
    await patchRecording(id, { state: 'ready', durationMs: 3000 });
    expect((await getRecording(id))?.state).toBe('ready');
    expect((await getRecording(id))?.durationMs).toBe(3000);
    expect(await listInterrupted()).toEqual([]);
    expect((await listReady()).map((r) => r.id)).toEqual([id]);
    await patchRecording(id, { state: 'failed' });
    expect(await listReady()).toEqual([]);
    expect((await listFailed()).map((r) => r.id)).toEqual([id]);
    expect(await counts()).toEqual({ recording: 0, ready: 0, transcribing: 0, failed: 1 });
    await patchRecording(999, { state: 'ready' }); // unknown id is a no-op
  });

  it('deletes only the chunks of the given recording and notifies listeners', async () => {
    const a = await createRecording(META);
    const b = await createRecording({ ...META, clientId: 'rec-2' });
    await appendChunk(a.id as number, new Blob(['x']), 0);
    await appendChunk(b.id as number, new Blob(['y']), 0);
    const listener = vi.fn();
    const unsubscribe = subscribeRecordings(listener);
    await deleteRecording(a.id as number);
    await until(() => listener.mock.calls.length > 0);
    unsubscribe();
    expect(await getRecording(a.id as number)).toBeUndefined();
    expect((await readChunks(b.id as number)).length).toBe(1);
    expect(await rawCounts()).toEqual({ recordings: 1, chunks: 1 });
    expect(listener).toHaveBeenCalled();
    await clearRecordings();
    expect(await rawCounts()).toEqual({ recordings: 0, chunks: 0 });
  });

  it('opens through the shared database handle', async () => {
    await createRecording(META);
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    expect(await db.count('recordings')).toBe(1);
  });
});
