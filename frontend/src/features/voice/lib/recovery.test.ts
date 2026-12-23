import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB } from 'idb';

import { DB_NAME, closeLocalDB } from '@/features/inbox/idb';
import { resetRecorderMocks } from '@/test/recorder-mocks';

import {
  appendChunk,
  createRecording,
  getRecording,
  patchRecording,
  rawCounts,
  resetRecordingStoreForTests,
} from './recordingStore';
import {
  discardRecording,
  isActive,
  recover,
  recoverPending,
  resetRecoveryForTests,
  resultIds,
  subscribeRecovery,
  takeResult,
} from './recovery';

const OK = {
  raw_transcript: 'texto',
  cleaned_text: 'texto',
  provider: 'fake',
  model: 'fake-pt-BR',
  duration_ms: null,
};

async function reset(): Promise<void> {
  resetRecoveryForTests();
  resetRecordingStoreForTests();
  resetRecorderMocks();
  await closeLocalDB();
  await deleteDB(DB_NAME);
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
}

async function readyRecording(): Promise<number> {
  const row = await createRecording({
    clientId: crypto.randomUUID(),
    occurredAt: '2026-12-23T22:42:00-03:00',
    mimeType: 'audio/webm',
    extension: 'webm',
  });
  const id = row.id as number;
  await appendChunk(id, new Blob(['abc']), 0);
  await patchRecording(id, { state: 'ready', durationMs: 1000 });
  return id;
}

function deferredFetch() {
  let resolve: (r: Response) => void = () => undefined;
  const fetchMock = vi.fn(
    () =>
      new Promise<Response>((res) => {
        resolve = res;
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, resolve: (r: Response) => resolve(r) };
}

async function until(cond: () => boolean | Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await cond())) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('recovery queue', () => {
  beforeEach(reset);
  afterEach(reset);

  it('uploads one recording at a time: a second recover() joins the running upload', async () => {
    const a = await readyRecording();
    const b = await readyRecording();
    const { fetchMock, resolve } = deferredFetch();
    const first = recover(a);
    const second = recover(b);
    expect(second).toBe(first);
    await until(() => fetchMock.mock.calls.length === 1);
    expect(fetchMock.mock.calls.length).toBe(1);
    expect(isActive(a)).toBe(true);
    resolve(new Response(JSON.stringify(OK)));
    await first;
    expect(fetchMock.mock.calls.length).toBe(1);
    expect((await getRecording(a))?.state).toBe('transcribing');
    expect((await getRecording(b))?.state).toBe('ready');
  });

  it('recoverPending uploads the next ready recording only while online', async () => {
    const a = await readyRecording();
    const b = await readyRecording();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    await recoverPending(); // starts the upload without awaiting it
    await until(() => fetchMockCalls() === 1);
    await until(async () => (await getRecording(a))?.state === 'transcribing');
    // Offline: nothing else starts.
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    await recoverPending();
    expect(fetchMockCalls()).toBe(1);
    expect((await getRecording(b))?.state).toBe('ready');
  });

  it('notifies subscribers when a recovery starts and ends', async () => {
    const id = await readyRecording();
    const listener = vi.fn();
    const unsubscribe = subscribeRecovery(listener);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    await recover(id);
    expect(listener).toHaveBeenCalledWith({ active: [id] });
    expect(listener).toHaveBeenLastCalledWith({ active: [] });
    unsubscribe();
  });

  it('a failed recovery releases the queue and keeps the row ready', async () => {
    const id = await readyRecording();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(recover(id)).rejects.toThrow();
    expect(isActive(id)).toBe(false);
    expect((await getRecording(id))?.state).toBe('ready');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    await recover(id); // can run again
  });

  it('discard deletes the row and its chunks', async () => {
    const id = await readyRecording();
    await discardRecording(id);
    expect(await getRecording(id)).toBeUndefined();
    expect(await rawCounts()).toEqual({ recordings: 0, chunks: 0 });
  });

  it('retries on online and visibilitychange like the outbox', async () => {
    await readyRecording();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    window.dispatchEvent(new Event('online'));
    await until(() => fetchMockCalls() === 1);
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMockCalls()).toBe(1); // the upload is in flight / done; never a second one
  });
});

function fetchMockCalls(): number {
  return (fetch as unknown as { mock: { calls: unknown[] } }).mock?.calls.length ?? 0;
}

describe('background retry keeps its transcript for the review sheet', () => {
  beforeEach(reset);
  afterEach(reset);

  it('stores the result of recoverPending and does not upload it again until taken', async () => {
    const id = await readyRecording();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    await recoverPending();
    await until(() => resultIds().includes(id));
    expect(fetchMockCalls()).toBe(1);
    // A second pass does not re-upload a recording whose transcript is already waiting.
    vi.mocked(fetch).mockClear();
    await recoverPending();
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMockCalls()).toBe(0);
    // The sheet takes it exactly once.
    expect(takeResult(id)).toEqual(OK);
    expect(takeResult(id)).toBeUndefined();
    expect(resultIds()).toEqual([]);
  });
});
