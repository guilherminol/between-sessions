import {
  type ChunkRecord,
  type LocalDB,
  type RecordingRecord,
  type RecordingState,
  openLocalDB,
} from '@/features/inbox/idb';

/**
 * Recordings and their chunks (CAP-03): every `dataavailable` blob is written here before
 * the next one can be processed, so a locked iPhone loses at most one timeslice.
 * State machine: recording → ready → transcribing → (deleted after save) | failed;
 * a row still `recording` with chunks after the app reopens is an interrupted recording.
 */

export type { RecordingRecord, RecordingState };

type Listener = (snapshot: RecordingSnapshot) => void;

export interface RecordingSnapshot {
  recording: number;
  ready: number;
  transcribing: number;
  failed: number;
}

const listeners = new Set<Listener>();
/** The recording the controller holds open right now (in-memory; never offered as "interrupted"). */
let activeRecordingId: number | null = null;

export function setActiveRecording(id: number | null): void {
  activeRecordingId = id;
}

function emit(): void {
  void counts()
    .then((snapshot) => {
      for (const listener of listeners) listener(snapshot);
    })
    .catch(() => undefined);
}

export function subscribeRecordings(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test isolation: drops the listener set (no stored data is touched). */
export function resetRecordingStoreForTests(): void {
  listeners.clear();
  activeRecordingId = null;
}

export async function counts(): Promise<RecordingSnapshot> {
  const db = await openLocalDB();
  const all = await db.getAll('recordings');
  const count = (state: RecordingState) => all.filter((r) => r.state === state).length;
  return {
    recording: count('recording'),
    ready: count('ready'),
    transcribing: count('transcribing'),
    failed: count('failed'),
  };
}

export async function createRecording(meta: {
  clientId: string;
  occurredAt: string;
  mimeType: string;
  extension: 'webm' | 'mp4';
}): Promise<RecordingRecord> {
  const db = await openLocalDB();
  const row: RecordingRecord = {
    clientId: meta.clientId,
    createdAt: Date.now(),
    occurredAt: meta.occurredAt,
    mimeType: meta.mimeType,
    extension: meta.extension,
    state: 'recording',
    durationMs: 0,
    sizeBytes: 0,
    chunkCount: 0,
    lastChunkAt: null,
  };
  const id = await db.add('recordings', row);
  emit();
  return { ...row, id };
}

/** Persists one chunk and updates the row's size/count in the same transaction. */
export async function appendChunk(recordingId: number, blob: Blob, seq: number): Promise<void> {
  const db = await openLocalDB();
  const tx = db.transaction(['chunks', 'recordings'], 'readwrite');
  await tx
    .objectStore('chunks')
    .add({ recordingId, seq, blob, size: blob.size } satisfies ChunkRecord);
  const row = await tx.objectStore('recordings').get(recordingId);
  if (row) {
    row.sizeBytes += blob.size;
    row.chunkCount += 1;
    row.lastChunkAt = Date.now();
    await tx.objectStore('recordings').put(row);
  }
  await tx.done;
  emit();
}

export async function patchRecording(
  id: number,
  patch: Partial<Omit<RecordingRecord, 'id'>>,
): Promise<void> {
  const db = await openLocalDB();
  const row = await db.get('recordings', id);
  if (!row) return;
  await db.put('recordings', { ...row, ...patch, id });
  emit();
}

export async function getRecording(id: number): Promise<RecordingRecord | undefined> {
  const db = await openLocalDB();
  return db.get('recordings', id);
}

async function listByState(state: RecordingState): Promise<RecordingRecord[]> {
  const db = await openLocalDB();
  const all = await db.getAll('recordings');
  return all
    .filter((r) => r.state === state)
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    .map((r) => ({ ...r, id: r.id as number }));
}

/** Rows still marked `recording` that already hold chunks: the OS killed the recorder (D-04).
 * The recording in progress right now is not interrupted. */
export async function listInterrupted(): Promise<RecordingRecord[]> {
  return (await listByState('recording')).filter(
    (r) => r.chunkCount > 0 && r.id !== activeRecordingId,
  );
}

export async function listReady(): Promise<RecordingRecord[]> {
  return listByState('ready');
}

export async function listFailed(): Promise<RecordingRecord[]> {
  return listByState('failed');
}

export async function readChunks(recordingId: number): Promise<Blob[]> {
  const db = await openLocalDB();
  const chunks = await db.getAllFromIndex('chunks', 'byRecording', recordingId);
  return chunks.sort((a, b) => a.seq - b.seq).map((c) => c.blob);
}

/** The assembled audio with the container's type stored on the row (never a disposed recorder's). */
export async function getBlob(recordingId: number): Promise<Blob> {
  const row = await getRecording(recordingId);
  if (!row) throw new Error('recording not found');
  const chunks = await readChunks(recordingId);
  return new Blob(chunks, { type: row.mimeType });
}

export async function deleteRecording(id: number): Promise<void> {
  const db = await openLocalDB();
  const tx = db.transaction(['chunks', 'recordings'], 'readwrite');
  const index = tx.objectStore('chunks').index('byRecording');
  let cursor = await index.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.objectStore('recordings').delete(id);
  await tx.done;
  emit();
}

export async function clearRecordings(): Promise<void> {
  const db = await openLocalDB();
  const tx = db.transaction(['chunks', 'recordings'], 'readwrite');
  await Promise.all([tx.objectStore('chunks').clear(), tx.objectStore('recordings').clear()]);
  await tx.done;
  emit();
}

/** Test helper: raw counts for assertions on the device stores. */
export async function rawCounts(): Promise<{ recordings: number; chunks: number }> {
  const db = await openLocalDB();
  const tx = db.transaction(['recordings', 'chunks'], 'readonly');
  const [recordings, chunks] = await Promise.all([
    tx.objectStore('recordings').count(),
    tx.objectStore('chunks').count(),
  ]);
  await tx.done;
  return { recordings, chunks };
}

export type { LocalDB };
