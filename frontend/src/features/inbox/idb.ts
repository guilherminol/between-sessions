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
}

export const DB_NAME = 'between-sessions';
export const DB_VERSION = 1;
export const DRAFT_KEY = 'current';

let dbPromise: Promise<IDBPDatabase<LocalDB>> | null = null;

export function openLocalDB(): Promise<IDBPDatabase<LocalDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LocalDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('draft')) db.createObjectStore('draft');
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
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

/** Empties the draft and the outbox (called on logout so no note text stays on a shared device). */
export async function clearLocalData(): Promise<void> {
  const db = await openLocalDB();
  const tx = db.transaction(['draft', 'outbox'], 'readwrite');
  await Promise.all([tx.objectStore('draft').clear(), tx.objectStore('outbox').clear()]);
  await tx.done;
}
