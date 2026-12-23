import { type CreateNotePayload, createNote } from './api';
import { type OutboxItem, openLocalDB } from './idb';

export interface QueueSnapshot {
  pending: number;
  /** client_ids currently in flight (one at a time). */
  syncing: ReadonlySet<string>;
}

type Listener = (snapshot: QueueSnapshot) => void;

export interface FlushResult {
  sent: number;
  failed: boolean;
  networkError: boolean;
}

const listeners = new Set<Listener>();
let inFlight: Promise<FlushResult> | null = null;
const syncing = new Set<string>();

function emit(pending: number): void {
  const snapshot: QueueSnapshot = { pending, syncing };
  for (const listener of listeners) listener(snapshot);
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test isolation: forgets any in-flight flush and syncing markers (no stored data is touched). */
export function resetQueueForTests(): void {
  inFlight = null;
  syncing.clear();
}

export function isSyncing(clientId: string): boolean {
  return syncing.has(clientId);
}

export async function pendingCount(): Promise<number> {
  const db = await openLocalDB();
  return db.count('outbox');
}

/** Adds a note to the outbox; flushes right away when online (never blocks when offline). */
export async function enqueue(item: Omit<OutboxItem, 'id'>): Promise<OutboxItem> {
  const db = await openLocalDB();
  const id = await db.add('outbox', item);
  const stored: OutboxItem = { ...item, id };
  emit(await pendingCount());
  if (navigator.onLine) void flush();
  return stored;
}

function isNetworkError(err: unknown): boolean {
  return err instanceof Error && err.message === 'network error';
}

/**
 * Sends queued notes in FIFO order with a single in-flight request; stops at the first
 * network/5xx failure and keeps the rest. A repeated client_id answers 200 (idempotent).
 */
export function flush(): Promise<FlushResult> {
  if (inFlight) return inFlight;
  inFlight = (async (): Promise<FlushResult> => {
    let sent = 0;
    try {
      const db = await openLocalDB();
      const items = (await db.getAll('outbox')).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
      for (const item of items) {
        syncing.add(item.clientId);
        emit(items.length - sent);
        try {
          const payload: CreateNotePayload = {
            body: item.body,
            client_id: item.clientId,
            occurred_at: item.occurredAt,
            ...(item.source === 'voice'
              ? { source: 'voice', raw_transcript: item.rawTranscript, tags: item.tags ?? [] }
              : {}),
          };
          await createNote(payload);
          await db.delete('outbox', item.id as number);
          sent += 1;
        } catch (err) {
          return { sent, failed: true, networkError: isNetworkError(err) };
        } finally {
          syncing.delete(item.clientId);
        }
      }
      return { sent, failed: false, networkError: false };
    } finally {
      emit(await pendingCount().catch(() => 0));
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Retries the outbox when the device is online. iOS PWAs do not always deliver `online`, so the
 * queue also reacts to the app coming back to the foreground and to a slow periodic retry. */
function flushIfOnline(): void {
  if (!navigator.onLine) return;
  void pendingCount().then((pending) => (pending > 0 ? flush() : undefined));
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('online', flushIfOnline);
  window.addEventListener('focus', flushIfOnline);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flushIfOnline();
  });
  window.setInterval(flushIfOnline, 20_000);
}
