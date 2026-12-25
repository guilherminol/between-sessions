import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { UNAUTHORIZED_EVENT } from '@/lib/api';

import {
  STATUS_ORDER,
  type Candidate,
  candidates,
  type Connection,
  deleteNote,
  eraseAudio,
  fetchAudio,
  getNote,
  link,
  listConnections,
  type Note,
  unlink,
  updateNote,
} from './api';

const NOTE: Note = {
  id: 7,
  client_id: '3f1c9a6e-1b2d-4c3e-9f8a-7b6c5d4e3a21',
  title: 'Cena de série disparou busca por certeza',
  body: 'Percebi que penso tanto antes de agir que travo.',
  occurred_at: '2026-12-24T10:00:00-03:00',
  status: 'para_levar',
  source: 'voice',
  raw_transcript: '  Percebi que penso tanto   antes de agir\nque travo.  ',
  tags: [{ id: 1, name: 'Ansiedade', kind: 'emotion' }],
  has_audio: true,
  appointment_id: null,
  // Phase 4 (D-05): the saved reflective questions, exposed by GET /api/notes/{id}.
  ai_questions: ['O que você percebeu nesse momento?'],
  ai_questions_at: '2026-12-24T10:00:05-03:00',
  created_at: '2026-12-24T10:00:05-03:00',
  original_body: null,
};

const CONNECTION: Connection = {
  id: 9,
  title: 'Culpa no domingo',
  occurred_at: '2026-12-20T18:30:00-03:00',
  status: 'citado',
  source: 'text',
};

const CANDIDATES: Candidate[] = [
  {
    id: 11,
    title: 'Trabalho e ansiedade',
    occurred_at: '2026-12-18T09:00:00-03:00',
    source: 'text',
    shared_tags: 2,
    snippet: null,
  },
  {
    id: 12,
    title: 'Certeza antes da decisão',
    occurred_at: '2026-12-15T09:00:00-03:00',
    source: 'voice',
    shared_tags: 0,
    snippet: '…a certeza veio depois…',
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The URL and init of the n-th fetch call, asserted in every test. */
function call(index = 0): [string, RequestInit | undefined] {
  const [url, init] = fetchMock.mock.calls[index] ?? [];
  return [String(url), init];
}

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn<FetchFn>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('notes/api — note', () => {
  it('getNote reads a note with appointment_id null and credentials', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(NOTE));
    const note = await getNote(7);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7');
    expect(init?.credentials).toBe('include');
    expect(note).toEqual(NOTE);
    expect(note.appointment_id).toBeNull();
  });

  it('updateNote sends PATCH with only the given keys as JSON', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...NOTE, status: 'rola' }));
    const note = await updateNote(7, { status: 'rola' });
    const [url, init] = call();
    expect(url).toBe('/api/notes/7');
    expect(init?.method).toBe('PATCH');
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({ status: 'rola' });
    expect(note.status).toBe('rola');
  });

  it('updateNote sends preserve_original with a new body (an AI accept on the sheet)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...NOTE, body: 'Texto reescrito', original_body: 'Texto anterior' }),
    );
    const note = await updateNote(7, { body: 'Texto reescrito', preserve_original: true });
    const [, init] = call();
    expect(JSON.parse(String(init?.body))).toEqual({
      body: 'Texto reescrito',
      preserve_original: true,
    });
    expect(note.original_body).toBe('Texto anterior');
    expect(note.body).toBe('Texto reescrito');
  });

  it('getNote reads original_body null on a note the AI never touched', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...NOTE, source: 'text', raw_transcript: null }),
    );
    const note = await getNote(7);
    expect(note.source).toBe('text');
    expect(note.raw_transcript).toBeNull();
    expect(note.original_body).toBeNull();
  });

  it('updateNote never sends raw_transcript, whatever the patch', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(NOTE));
    await updateNote(7, { title: 'Novo título', body: 'Texto novo', tags: ['Cansaço'] });
    const [, init] = call();
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['body', 'tags', 'title']);
    expect(body).not.toHaveProperty('raw_transcript');
  });

  it('deleteNote answers DELETE /api/notes/{id}', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteNote(7);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7');
    expect(init?.method).toBe('DELETE');
    expect(init?.credentials).toBe('include');
  });

  it('refuses a payload whose status is outside the four states', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...NOTE, status: 'archived' }));
    await expect(getNote(7)).rejects.toThrow();
  });
});

describe('notes/api — connections', () => {
  it('listConnections reads both directions as a list', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([CONNECTION]));
    const list = await listConnections(7);
    expect(call()[0]).toBe('/api/notes/7/connections');
    expect(list).toEqual([CONNECTION]);
  });

  it('link posts the other id and returns the refreshed list', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([CONNECTION], 201));
    const list = await link(7, 9);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7/connections');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ other_id: 9 });
    expect(list).toEqual([CONNECTION]);
  });

  it('unlink deletes the single row', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await unlink(7, 9);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7/connections/9');
    expect(init?.method).toBe('DELETE');
  });

  it('candidates searches with q and the default limit, parsing snippet and shared_tags', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(CANDIDATES));
    const list = await candidates(7, 'certeza');
    const [url, init] = call();
    expect(url).toBe('/api/notes/7/connections/candidates?q=certeza&limit=6');
    expect(init?.method).toBe('GET');
    expect(list).toEqual(CANDIDATES);
    expect(list[1]?.snippet).toBe('…a certeza veio depois…');
  });

  it('candidates without a query omits q (suggestions by shared tags only)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(CANDIDATES));
    await candidates(7, '   ');
    expect(call()[0]).toBe('/api/notes/7/connections/candidates?limit=6');
  });

  it('candidates escapes the query for the URL', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await candidates(7, 'culpa & ansiedade');
    expect(call()[0]).toBe('/api/notes/7/connections/candidates?q=culpa%20%26%20ansiedade&limit=6');
  });
});

describe('notes/api — kept audio', () => {
  it('fetchAudio streams GET /api/notes/{id}/audio into a Blob with the stored mime', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(new Blob([new Uint8Array([1, 2, 3, 4])]), {
        status: 200,
        headers: { 'Content-Type': 'audio/webm' },
      }),
    );
    const blob = await fetchAudio(7);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7/audio');
    expect(init?.credentials).toBe('include');
    expect(init?.method ?? 'GET').toBe('GET');
    // Not a JSON call: no content-type header, no body.
    expect(init?.body).toBeUndefined();
    expect(init?.headers).toBeUndefined();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('audio/webm');
    expect(await blob.arrayBuffer()).toEqual(new Uint8Array([1, 2, 3, 4]).buffer);
  });

  it('eraseAudio answers DELETE /api/notes/{id}/audio', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await eraseAudio(7);
    const [url, init] = call();
    expect(url).toBe('/api/notes/7/audio');
    expect(init?.method).toBe('DELETE');
  });
});

describe('notes/api — errors', () => {
  it('a non-OK JSON answer is a typed ApiError with the status', async () => {
    fetchMock.mockImplementation(async () => new Response('note not found', { status: 404 }));
    await expect(getNote(7)).rejects.toMatchObject({ name: 'ApiError', status: 404 });
    await expect(updateNote(7, { status: 'rola' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
    });
  });

  it('a failed transport reads as a network error, never a crash', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(getNote(7)).rejects.toMatchObject({ status: 0 });
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(fetchAudio(7)).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });

  it('a 401 fires the global unauthorized event on the JSON and the audio path', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    await expect(getNote(7)).rejects.toMatchObject({ status: 401 });
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    await expect(fetchAudio(7)).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(2);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});

describe('notes strings', () => {
  it('carry the Copywriting Contract of the note sheet', () => {
    expect(strings.notes.status.citado).toBe('Citado');
    expect(strings.notes.status.para_levar).toBe('Para levar');
    expect(strings.notes.status.rola).toBe('Rola');
    expect(strings.notes.status.nao_rolar).toBe('Não rolar');
    expect(strings.notes.barAsk).toBe('Pergunta IA');
    // Phase 4 (plan 04-03): the "em breve" placeholder of the bar button is gone for good.
    expect('barAskSoon' in strings.notes).toBe(false);
    expect('barAskTitle' in strings.notes).toBe(false);
    expect(strings.notes.saveError).toBe('Não foi possível salvar. Tente de novo.');
  });

  it('list the four statuses in the menu order', () => {
    expect(STATUS_ORDER).toEqual(['para_levar', 'citado', 'rola', 'nao_rolar']);
    expect(Object.keys(strings.notes.status)).toEqual([...STATUS_ORDER]);
  });
});
