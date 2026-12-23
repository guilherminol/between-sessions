import { createNote, type Note } from './api';
import { type OutboxItem, openLocalDB } from './idb';

type Listener = (pending: number) => void;

const listeners = new Set<Listener>();
let inFlight: Promise<void> | null = null;
const syncingIds = new Set<string>();

function notify(pending: number): void {
  for (const listener of listeners) listener(pending);
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isSyncing(clientId: string): boolean {
  return syncingIds.has(clientId);
}

export async function pendingCount(): Promise<number> {
  const db = await openLocalDB();
  return db.count('outbox');
}

/** Adds a note to the outbox and flushes right away when online. */
export async function enqueue(item: Omit<OutboxItem, 'id'>): Promise<OutboxItem> {
  const db = await openLocalDB();
  const id = await db.add('outbox', item);
  const stored: OutboxItem = { ...item, id };
  notify(await pendingCount());
  if (navigator.onLine) void flush();
  return stored;
}

/** Sends queued notes in order; stops at the first failure and keeps the rest. */
export function flush(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const db = await openLocalDB();
      const items = await db.getAll('outbox');
      for (const item of items) {
        syncingIds.add(item.clientId);
      }
      for (const item of items) {
        try {
          syncingIds.add(item.clientId);
          await createNote({
            body: item.body,
            client_id: item.clientId,
            occurred_at: item.occurredAt,
          });
          await db.delete('outbox', item.id as number);
        } catch {
          break;
        } finally {
          syncingIds.delete(item.clientId);
        }
      }
      notify(await pendingCount());
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flush();
  });
}

export type { Note };
