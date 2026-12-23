import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB } from 'idb';

import { DB_NAME, closeLocalDB } from '@/features/inbox/idb';
import { ApiError } from '@/lib/api';
import { resetRecorderMocks } from '@/test/recorder-mocks';

import {
  appendChunk,
  createRecording,
  getRecording,
  rawCounts,
  resetRecordingStoreForTests,
} from './recordingStore';
import { transcribeBlob, transcribeRecording } from './transcribe';

const RESPONSE = {
  raw_transcript: '  Percebi que penso tanto   antes de agir\n\n\nque travo.  ',
  cleaned_text: 'Percebi que penso tanto antes de agir\n\nque travo.',
  provider: 'fake',
  model: 'fake-pt-BR',
  duration_ms: 3000,
};

async function reset(): Promise<void> {
  resetRecordingStoreForTests();
  resetRecorderMocks();
  await closeLocalDB();
  await deleteDB(DB_NAME);
  vi.unstubAllGlobals();
}

function respond(body: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

async function readyRecording(): Promise<number> {
  const row = await createRecording({
    clientId: crypto.randomUUID(),
    occurredAt: '2026-12-23T22:42:00-03:00',
    mimeType: 'audio/webm;codecs=opus',
    extension: 'webm',
  });
  const id = row.id as number;
  await appendChunk(id, new Blob(['abc']), 0);
  await appendChunk(id, new Blob(['de']), 1);
  await getRecording(id);
  const { patchRecording } = await import('./recordingStore');
  await patchRecording(id, { state: 'ready', durationMs: 3000 });
  return id;
}

describe('transcribe', () => {
  beforeEach(reset);
  afterEach(reset);

  it('posts multipart with the blob, language and duration', async () => {
    const fetchMock = vi.fn(async (_p: string, _i: RequestInit) => {
      const form = _i.body as FormData;
      const file = form.get('file') as File;
      expect(file.name).toBe('audio.webm');
      expect(await file.text()).toBe('abcde');
      expect(form.get('language')).toBe('pt');
      expect(form.get('duration_ms')).toBe('3000');
      expect(_i.headers).toBeUndefined();
      return new Response(JSON.stringify(RESPONSE), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await transcribeBlob(new Blob(['abcde']), 'audio/webm;codecs=opus', 3000);
    expect(result.raw_transcript).toBe(RESPONSE.raw_transcript);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/transcriptions');
  });

  it('names mp4 recordings audio.mp4', async () => {
    const fetchMock = vi.fn<(p: string, i: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify(RESPONSE)),
    );
    vi.stubGlobal('fetch', fetchMock);
    await transcribeBlob(new Blob(['x']), 'audio/mp4', 1000);
    const init = fetchMock.mock.calls[0]?.[1];
    const form = init?.body as FormData;
    expect((form.get('file') as File).name).toBe('audio.mp4');
  });

  it('moves the row ready → transcribing and keeps it there on success', async () => {
    const id = await readyRecording();
    respond(RESPONSE);
    const result = await transcribeRecording(id);
    expect(result.cleaned_text).toBe(RESPONSE.cleaned_text);
    expect((await getRecording(id))?.state).toBe('transcribing'); // caller deletes after save
    expect((await rawCounts()).chunks).toBe(2);
  });

  it('returns the row to ready with chunks intact on a network failure', async () => {
    const id = await readyRecording();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(transcribeRecording(id)).rejects.toBeInstanceOf(ApiError);
    expect((await getRecording(id))?.state).toBe('ready');
    expect((await rawCounts()).chunks).toBe(2);
  });

  it.each([413, 415, 422])(
    'marks the row failed on %s (the server can never accept it)',
    async (status) => {
      const id = await readyRecording();
      respond({ detail: 'no' }, status);
      await expect(transcribeRecording(id)).rejects.toMatchObject({ status });
      expect((await getRecording(id))?.state).toBe('failed');
    },
  );

  it.each([502, 503, 504])('returns the row to ready on %s', async (status) => {
    const id = await readyRecording();
    respond({ detail: 'provider down' }, status);
    await expect(transcribeRecording(id)).rejects.toMatchObject({ status });
    expect((await getRecording(id))?.state).toBe('ready');
  });

  it('keeps the row ready and dispatches auth:unauthorized on 401', async () => {
    const id = await readyRecording();
    respond({ detail: 'unauthorized' }, 401);
    const seen: Event[] = [];
    const listener = (e: Event) => seen.push(e);
    window.addEventListener('auth:unauthorized', listener);
    await expect(transcribeRecording(id)).rejects.toMatchObject({ status: 401 });
    window.removeEventListener('auth:unauthorized', listener);
    expect(seen).toHaveLength(1);
    expect((await getRecording(id))?.state).toBe('ready');
  });

  it('promotes an interrupted recording (state recording with chunks) and uploads it', async () => {
    const fetchMock = vi.fn<(p: string, i: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify(RESPONSE)),
    );
    vi.stubGlobal('fetch', fetchMock);
    const id = await readyRecording();
    const { patchRecording } = await import('./recordingStore');
    await patchRecording(id, {
      state: 'recording',
      durationMs: 0,
      createdAt: 1_000,
      lastChunkAt: 73_000,
    });
    await transcribeRecording(id);
    const row = await getRecording(id);
    expect(row?.state).toBe('transcribing');
    expect(row?.durationMs).toBe(72_000); // the recovered duration comes from the last persisted chunk
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/transcriptions');
  });

  it('refuses a row that is failed or already transcribing and treats an invalid shape as retryable', async () => {
    const id = await readyRecording();
    const { patchRecording } = await import('./recordingStore');
    await patchRecording(id, { state: 'failed' });
    await expect(transcribeRecording(id)).rejects.toThrow('not ready');
    await patchRecording(id, { state: 'transcribing' });
    await expect(transcribeRecording(id)).rejects.toThrow('not ready');
    await patchRecording(id, { state: 'ready' });
    respond({ nope: true });
    await expect(transcribeRecording(id)).rejects.toThrow();
    expect((await getRecording(id))?.state).toBe('ready');
  });
});
