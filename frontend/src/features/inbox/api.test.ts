import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Note, listNotes, listTags } from './api';

const NOTE: Note = {
  id: 1,
  client_id: '11111111-1111-4111-8111-111111111111',
  title: 'Cena de série disparou busca por certeza',
  body: 'Percebi que penso tanto antes de agir.',
  occurred_at: '2026-12-23T22:42:00-03:00',
  status: 'para_levar',
  source: 'text',
  raw_transcript: null,
  tags: [{ id: 2, name: 'Trabalho', kind: 'trigger' }],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

/** Mocks `fetch` the way the wrapper sees it: a same-origin GET answered with a JSON body. */
function stubFetch(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function request(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit] {
  return fetchMock.mock.calls[0] as unknown as [string, RequestInit];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listNotes (GET /api/notes?q=&tag=, plan 03-01 contract)', () => {
  it('sends no query string when called without params (Phase 1 list, byte-identical)', async () => {
    const fetchMock = stubFetch([NOTE]);
    await expect(listNotes()).resolves.toEqual([NOTE]);
    const [path, init] = request(fetchMock);
    expect(path).toBe('/api/notes');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
  });

  it('sends the search query as ?q=', async () => {
    const fetchMock = stubFetch([NOTE]);
    await listNotes({ q: 'certeza' });
    expect(request(fetchMock)[0]).toBe('/api/notes?q=certeza');
  });

  it('sends the tag filter as ?tag= with the casing it was given', async () => {
    const fetchMock = stubFetch([NOTE]);
    await listNotes({ tag: 'Trabalho' });
    expect(request(fetchMock)[0]).toBe('/api/notes?tag=Trabalho');
  });

  it('sends both params, URL-encoded', async () => {
    const fetchMock = stubFetch([]);
    await listNotes({ q: 'culpa no domingo', tag: 'Trabalho e família' });
    expect(request(fetchMock)[0]).toBe('/api/notes?q=culpa+no+domingo&tag=Trabalho+e+fam%C3%ADlia');
  });

  it('treats a blank query and an empty tag as absent', async () => {
    const fetchMock = stubFetch([]);
    await listNotes({ q: '   ', tag: '' });
    expect(request(fetchMock)[0]).toBe('/api/notes');
  });

  it('keeps the server limits: q ≤ 200 and tag ≤ 40 code points', async () => {
    const fetchMock = stubFetch([]);
    await listNotes({ q: 'a'.repeat(250), tag: 'b'.repeat(50) });
    const url = new URL(request(fetchMock)[0], 'http://localhost');
    expect(url.searchParams.get('q')).toBe('a'.repeat(200));
    expect(url.searchParams.get('tag')).toBe('b'.repeat(40));
  });

  it('still validates every note with the schema', async () => {
    stubFetch([{ ...NOTE, id: 'not-a-number' }]);
    await expect(listNotes({ q: 'certeza' })).rejects.toThrow();
  });

  it('parses the Phase 3 status vocabulary the list answers with after a session is closed', async () => {
    const statuses = ['para_levar', 'citado', 'rola', 'nao_rolar'] as const;
    stubFetch(statuses.map((status) => ({ ...NOTE, status })));
    const notes = await listNotes({ q: 'certeza' });
    expect(notes.map((n) => n.status)).toEqual(statuses);
  });
});

describe('listTags (GET /api/tags, feeds the filter chips)', () => {
  it('fetches the tags with their usage counts', async () => {
    const tags = [{ id: 1, name: 'Trabalho', kind: 'trigger', usage_count: 3 }];
    const fetchMock = stubFetch(tags);
    await expect(listTags()).resolves.toEqual(tags);
    const [path, init] = request(fetchMock);
    expect(path).toBe('/api/tags');
    expect(init.method).toBe('GET');
  });

  it('rejects a tag without its usage count', async () => {
    stubFetch([{ id: 1, name: 'Trabalho', kind: 'trigger' }]);
    await expect(listTags()).rejects.toThrow();
  });
});
