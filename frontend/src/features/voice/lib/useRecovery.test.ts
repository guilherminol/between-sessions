import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB } from 'idb';

import { DB_NAME, closeLocalDB } from '@/features/inbox/idb';
import { resetRecorderMocks } from '@/test/recorder-mocks';

import {
  appendChunk,
  createRecording,
  getRecording,
  patchRecording,
  resetRecordingStoreForTests,
} from './recordingStore';
import { resetRecoveryForTests } from './recovery';
import { useRecovery } from './useRecovery';

const OK = {
  raw_transcript: 't',
  cleaned_text: 't',
  provider: 'fake',
  model: 'm',
  duration_ms: null,
};

async function reset(): Promise<void> {
  resetRecoveryForTests();
  resetRecordingStoreForTests();
  resetRecorderMocks();
  await closeLocalDB();
  await deleteDB(DB_NAME);
  vi.unstubAllGlobals();
}

async function recording(state: 'ready' | 'recording') {
  const row = await createRecording({
    clientId: crypto.randomUUID(),
    occurredAt: '2026-12-23T22:42:00-03:00',
    mimeType: 'audio/webm',
    extension: 'webm',
  });
  const id = row.id as number;
  await appendChunk(id, new Blob(['abc']), 0);
  await patchRecording(id, { state, durationMs: 1000 });
  return id;
}

describe('useRecovery', () => {
  beforeEach(reset);
  afterEach(reset);

  it('lists interrupted and ready recordings', async () => {
    const interrupted = await recording('recording');
    const ready = await recording('ready');
    const { result } = renderHook(() => useRecovery());
    await waitFor(() => expect(result.current.interrupted.length).toBe(1));
    expect(result.current.ready.length).toBe(1);
    expect(result.current.interrupted[0]?.id).toBe(interrupted);
    expect(result.current.ready[0]?.id).toBe(ready);
    expect(result.current.recovering).toBe(false);
  });

  it('is recovering while a recovery is in flight and resolves the transcript', async () => {
    const id = await recording('ready');
    let release: (r: Response) => void = () => undefined;
    const fetchMock = vi.fn(() => new Promise<Response>((res) => (release = res)));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useRecovery());
    await waitFor(() => expect(result.current.ready.length).toBe(1));
    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.recover(id);
    });
    await waitFor(() => expect(result.current.recovering).toBe(true));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1)); // the upload is on the wire
    await act(async () => {
      release(new Response(JSON.stringify(OK)));
      await pending;
    });
    expect(result.current.recovering).toBe(false);
    expect((await getRecording(id))?.state).toBe('transcribing');
  });

  it('discard removes the row from the interrupted list', async () => {
    const id = await recording('recording');
    const { result } = renderHook(() => useRecovery());
    await waitFor(() => expect(result.current.interrupted.length).toBe(1));
    await act(async () => {
      await result.current.discard(id);
    });
    expect(result.current.interrupted).toEqual([]);
    expect(await getRecording(id)).toBeUndefined();
  });
});

describe('useRecovery awaiting review', () => {
  beforeEach(reset);
  afterEach(reset);

  it('offers a recording whose background retry already produced a transcript', async () => {
    const id = await recording('ready');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(OK))),
    );
    const { recover, resultIds, takeResult } = await import('./recovery');
    await recover(id);
    expect(resultIds()).toEqual([id]);
    const { result } = renderHook(() => useRecovery());
    await waitFor(() => expect(result.current.ready.some((r) => r.id === id)).toBe(true));
    expect(takeResult(id)).toMatchObject({ raw_transcript: 't' });
  });
});
