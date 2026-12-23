import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

/** Device-local stores (never leave the phone before sync): the composer draft and the outbox. */
export interface Draft {
  body: string;
  updatedAt: number;
}

export interface OutboxItem {
  id?: number;
  clientId: string;
  body: string;
  occurredAt: string;
  /** Phase 2 (voice): a reviewed voice note queued offline carries these (optional, additive). */
  rawTranscript?: string;
  source?: 'text' | 'voice';
  tags?: string[];
}

/** One recording (Phase 2): its chunks live in the `chunks` store until the note is saved. */
export type RecordingState = 'recording' | 'ready' | 'transcribing' | 'failed';

export interface RecordingRecord {
  id?: number;
  clientId: string;
  createdAt: number;
  occurredAt: string;
  mimeType: string;
  extension: 'webm' | 'mp4';
  state: RecordingState;
  durationMs: number;
  sizeBytes: number;
  chunkCount: number;
  lastChunkAt: number | null;
  /** Set when the patient chose "Guardar áudio" and the note is still queued offline (D-02). */
  keepAudio?: boolean;
}

export interface ChunkRecord {
  id?: number;
  recordingId: number;
  seq: number;
  blob: Blob;
  size: number;
}

export interface LocalDB extends DBSchema {
  draft: {
    key: string;
    value: Draft;
  };
  outbox: {
    key: number;
    value: OutboxItem;
  };
  recordings: {
    key: number;
    value: RecordingRecord;
  };
  chunks: {
    key: number;
    value: ChunkRecord;
    indexes: { byRecording: number };
  };
}

export const DB_NAME = 'between-sessions';
export const DB_VERSION = 2;
export const DRAFT_KEY = 'current';

let dbPromise: Promise<IDBPDatabase<LocalDB>> | null = null;

export function openLocalDB(): Promise<IDBPDatabase<LocalDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LocalDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        // Additive, version-aware: a Phase 1 database (v1) keeps its draft and outbox rows.
        if (oldVersion < 1) {
          if (!db.objectStoreNames.contains('draft')) db.createObjectStore('draft');
          if (!db.objectStoreNames.contains('outbox')) {
            db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
          }
        }
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('recordings')) {
            db.createObjectStore('recordings', { keyPath: 'id', autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('chunks')) {
            db.createObjectStore('chunks', { keyPath: 'id', autoIncrement: true }).createIndex(
              'byRecording',
              'recordingId',
            );
          }
        }
      },
    });
  }
  return dbPromise;
}

/** Closes the connection and forgets the cached promise (used by tests and after logout). */
export async function closeLocalDB(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    db?.close();
    dbPromise = null;
  }
}

/** Empties every device-local store (logout: no note text and no audio stays on a shared device). */
export async function clearLocalData(): Promise<void> {
  const db = await openLocalDB();
  const tx = db.transaction(['draft', 'outbox', 'recordings', 'chunks'], 'readwrite');
  await Promise.all([
    tx.objectStore('draft').clear(),
    tx.objectStore('outbox').clear(),
    tx.objectStore('recordings').clear(),
    tx.objectStore('chunks').clear(),
  ]);
  await tx.done;
}
