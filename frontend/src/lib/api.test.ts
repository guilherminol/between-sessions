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
