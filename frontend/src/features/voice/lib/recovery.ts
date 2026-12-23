import { type TranscriptionResponse, transcribeRecording } from './transcribe';

export type { TranscriptionResponse };
import { deleteRecording, listReady } from './recordingStore';

/**
 * Recovery queue (D-04): one transcription at a time, retried the way the Phase 1 outbox is —
 * on `online`, `focus`, `visibilitychange` (visible) and every 20 s — because iOS PWAs do not
 * always deliver `online`. A second `recover()` for another recording joins the running upload.
 */

export interface RecoveringState {
  active: number[];
}

type Listener = (state: RecoveringState) => void;

const listeners = new Set<Listener>();
const active = new Set<number>();
let inFlight: Promise<TranscriptionResponse> | null = null;

function emit(): void {
  const state: RecoveringState = { active: [...active] };
  for (const listener of listeners) listener(state);
}

export function subscribeRecovery(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test isolation: forgets the in-flight upload (no stored data is touched). */
export function resetRecoveryForTests(): void {
  inFlight = null;
  active.clear();
  listeners.clear();
}

export function isActive(id: number): boolean {
  return active.has(id);
}

export function recover(id: number): Promise<TranscriptionResponse> {
  if (inFlight) return inFlight; // join the running upload (never two at once)
  active.add(id);
  emit();
  inFlight = transcribeRecording(id).finally(() => {
    active.delete(id);
    inFlight = null;
    emit();
  });
  return inFlight;
}

/** Discard an interrupted or failed recording: row and chunks deleted. */
export async function discardRecording(id: number): Promise<void> {
  await deleteRecording(id);
}

/** When online, starts the next `ready` recording that is not already in flight. */
export async function recoverPending(): Promise<void> {
  if (!navigator.onLine || inFlight) return;
  const next = (await listReady()).find((r) => !active.has(r.id as number));
  if (next) void recover(next.id as number).catch(() => undefined);
}

function flushIfOnline(): void {
  if (!navigator.onLine) return;
  void recoverPending();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('online', flushIfOnline);
  window.addEventListener('focus', flushIfOnline);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flushIfOnline();
  });
  window.setInterval(flushIfOnline, 20_000);
}
