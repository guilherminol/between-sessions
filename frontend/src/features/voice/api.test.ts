import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  attachAudio,
  buildVoiceNotePayload,
  getTranscriptionConfig,
  listTags,
  tagWithCountSchema,
} from './api';

afterEach(() => vi.unstubAllGlobals());

describe('voice api', () => {
  it('parses the transcription config', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              provider: 'groq',
              model: 'whisper-large-v3-turbo',
              max_bytes: 20 * 1024 * 1024,
              max_seconds: 600,
              keep_audio_default: false,
            }),
          ),
      ),
    );
    await expect(getTranscriptionConfig()).resolves.toMatchObject({
      provider: 'groq',
      max_seconds: 600,
    });
  });

  it('refuses a config that claims audio is kept by default', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              provider: 'x',
              model: 'y',
              max_bytes: 1,
              max_seconds: 1,
              keep_audio_default: true,
            }),
          ),
      ),
    );
    await expect(getTranscriptionConfig()).rejects.toThrow();
  });

  it('lists the owner tags with usage counts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify([{ id: 1, name: 'ansiedade', kind: 'emotion', usage_count: 3 }]),
          ),
      ),
    );
    await expect(listTags()).resolves.toEqual([
      { id: 1, name: 'ansiedade', kind: 'emotion', usage_count: 3 },
    ]);
    expect(
      tagWithCountSchema.safeParse({ id: 1, name: 'x', kind: 'nope', usage_count: 1 }).success,
    ).toBe(false);
  });

  it('attaches audio as multipart to the note', async () => {
    const fetchMock = vi.fn<(p: string, i: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ has_audio: true })),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(attachAudio(42, new Blob(['abc']), 'audio/mp4', 1500)).resolves.toEqual({
      has_audio: true,
    });
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/api/notes/42/audio');
    const form = init.body as FormData;
    expect((form.get('file') as File).name).toBe('audio.mp4');
    expect(form.get('mime')).toBe('audio/mp4');
    expect(form.get('duration_ms')).toBe('1500');
    expect(init.headers).toBeUndefined();
  });

  it('builds the outbox payload of a voice note', () => {
    expect(
      buildVoiceNotePayload('Corpo', 'cid', '2026-12-23T22:42:00-03:00', {
        rawTranscript: '  Corpo  ',
        tags: ['ansiedade'],
      }),
    ).toEqual({
      body: 'Corpo',
      client_id: 'cid',
      occurred_at: '2026-12-23T22:42:00-03:00',
      source: 'voice',
      raw_transcript: '  Corpo  ',
      tags: ['ansiedade'],
    });
  });
});
