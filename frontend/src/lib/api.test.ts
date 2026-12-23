import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, UNAUTHORIZED_EVENT, api } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api wrapper', () => {
  it('dispatches auth:unauthorized and throws ApiError(401) on 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"detail":"not authenticated"}', { status: 401 })),
    );
    const seen: Event[] = [];
    const listener = (e: Event) => seen.push(e);
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await expect(api.get('/api/notes')).rejects.toMatchObject({ status: 401 });
    expect(seen).toHaveLength(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it('sends JSON with credentials and parses the body', async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.post('/api/x', { a: 1 })).resolves.toEqual({ ok: true });
    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/x');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
  });

  it('throws ApiError with the status on other failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const err = await api.get('/api/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500 });
  });

  it('maps a network failure to ApiError(0)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.get('/api/x')).rejects.toMatchObject({ status: 0, message: 'network error' });
  });
});

// --- Phase 2: multipart uploads (plan 02-02 Task 3) --------------------------------

describe('api.postForm', () => {
  it('sends FormData with credentials and no Content-Type header', async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const form = new FormData();
    form.append('file', new Blob(['abc']), 'audio.webm');
    await expect(api.postForm('/api/transcriptions', form)).resolves.toEqual({ ok: true });
    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/transcriptions');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(form);
    expect(init.credentials).toBe('include');
    expect(init.headers).toBeUndefined();
  });

  it('maps 401, errors, network failures and aborts like the JSON path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 401 })),
    );
    const seen: Event[] = [];
    const listener = (e: Event) => seen.push(e);
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await expect(api.postForm('/api/x', new FormData())).rejects.toMatchObject({ status: 401 });
    expect(seen).toHaveLength(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('too big', { status: 413 })),
    );
    await expect(api.postForm('/api/x', new FormData())).rejects.toMatchObject({
      status: 413,
      message: 'too big',
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.postForm('/api/x', new FormData())).rejects.toMatchObject({
      status: 0,
      message: 'network error',
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')));
    await expect(api.postForm('/api/x', new FormData())).rejects.toMatchObject({
      status: 0,
      message: 'network error',
    });
  });
});
