import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ensureAiConsent } from '@/features/ai/useAiConsent';
import { UNAUTHORIZED_EVENT } from '@/lib/api';

import {
  SHARE_MODES,
  createShare,
  listShares,
  previewShare,
  revokeShare,
  shareModeSchema,
  synthesizeOpening,
  type ShareMode,
  type SharePayload,
} from './api';

/** The consent store is a mock here: these tests pin what `runAi` asks of it and when (D-14). */
vi.mock('@/features/ai/useAiConsent', () => ({ ensureAiConsent: vi.fn(async () => false) }));

const PAYLOAD: SharePayload = { note_ids: [3, 1], include_commitments: false };

/** `POST /api/shares/preview` of plan 05-01: the exact document the therapist will read (R-4). */
const DOCUMENT = {
  title: 'Resumo para a sessão',
  subtitle: 'Resumo pré-sessão · 26 de dez.',
  label: '',
  intro: '',
  notes: [
    {
      title: 'Cena de série',
      body: 'Percebi que travo antes de agir.',
      date: '26 de dez.',
      tags: ['Ansiedade'],
    },
    {
      title: 'Reunião de terça',
      body: 'Falei menos e ouvi mais.',
      date: '22 de dez.',
      tags: ['Trabalho'],
    },
  ],
  commitments: [],
  text: 'Resumo para a sessão\n\nDe Anônimo\n\nCena de série\nPercebi que travo antes de agir.\n\nReunião de terça\nFalei menos e ouvi mais.',
};

/** `POST /api/shares` 201 of plan 05-01: the absolute url with the token appears exactly once (R-16). */
const CREATED = {
  id: 7,
  url: 'http://127.0.0.1:8080/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  mode: 'hours24',
  created_at: '2026-12-26T10:00:00Z',
  expires_at: '2026-12-27T10:00:00Z',
  label: '',
  note_count: 2,
};

const OPENING = 'Essa semana pensei em Ansiedade e Trabalho.\nQuero levar isso para a sessão.';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** An error answer the way FastAPI writes it: `{"detail": "<code>"}`. */
function detailResponse(code: string, status: number): Response {
  return jsonResponse({ detail: code }, status);
}

/** The URL and init of the n-th fetch call, asserted in every test. */
function call(index = 0): [string, RequestInit | undefined] {
  const [url, init] = fetchMock.mock.calls[index] ?? [];
  return [String(url), init];
}

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn<FetchFn>();

beforeEach(() => {
  // Vitest's restoreMocks does not touch vi.mock-factory mocks (03-02): reset them by hand.
  vi.mocked(ensureAiConsent).mockResolvedValue(false);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('share/api — preview and create', () => {
  it('previewShare POSTs /api/shares/preview with the payload and parses the document', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(DOCUMENT));
    const document = await previewShare(PAYLOAD);
    const [url, init] = call();
    expect(url).toBe('/api/shares/preview');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({
      note_ids: [3, 1],
      include_commitments: false,
    });
    // the selected notes in the order the client sent them; `text` is the one plain-text rendering
    expect(document.notes.map((note) => note.title)).toEqual(['Cena de série', 'Reunião de terça']);
    expect(document.notes[0]?.tags).toEqual(['Ansiedade']);
    expect(document.text).toContain('Resumo para a sessão');
    expect(document.commitments).toEqual([]);
  });

  it('createShare POSTs /api/shares with the payload and the mode and parses the created link', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(CREATED, 201));
    const created = await createShare(
      {
        note_ids: [3, 1],
        include_commitments: true,
        label: 'Gui',
        intro: 'Hoje acordei mais leve.',
      },
      'hours24',
    );
    const [url, init] = call();
    expect(url).toBe('/api/shares');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({
      note_ids: [3, 1],
      include_commitments: true,
      label: 'Gui',
      intro: 'Hoje acordei mais leve.',
      mode: 'hours24',
    });
    expect(created).toEqual(CREATED);
    expect(created.expires_at).toBe('2026-12-27T10:00:00Z');
  });

  it('createShare reads a single_use link whose expires_at is null', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...CREATED, id: 8, mode: 'single_use', expires_at: null }, 201),
    );
    const created = await createShare(PAYLOAD, 'single_use');
    expect(JSON.parse(String(call()[1]?.body))).toEqual({ ...PAYLOAD, mode: 'single_use' });
    expect(created.mode).toBe('single_use');
    expect(created.expires_at).toBeNull();
    expect(created.note_count).toBe(2);
  });

  it('a 422 unknown_note rejects with the typed ApiError(422) carrying the detail code', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('unknown_note', 422));
    await expect(previewShare(PAYLOAD)).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: '{"detail":"unknown_note"}',
    });
  });

  it('a malformed document is refused by the schema (never a half-parsed preview)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...DOCUMENT, notes: [{ title: 'Sem corpo' }] }));
    await expect(previewShare(PAYLOAD)).rejects.toThrow();
  });

  it('a 401 fires the global unauthorized event', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    await expect(createShare(PAYLOAD, 'hours24')).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});

describe('share/api — list and revoke', () => {
  it('listShares GETs /api/shares and parses the rows newest first with url: null', async () => {
    const rows = [
      { ...CREATED, used_at: null, revoked_at: null, url: null },
      {
        ...CREATED,
        id: 6,
        mode: 'single_use',
        expires_at: null,
        used_at: '2026-12-26T09:00:00Z',
        revoked_at: null,
        url: null,
        note_count: 1,
      },
      {
        ...CREATED,
        id: 5,
        expires_at: '2026-12-20T10:00:00Z',
        used_at: null,
        revoked_at: '2026-12-19T18:30:00Z',
        url: null,
        note_count: 4,
      },
    ];
    fetchMock.mockResolvedValueOnce(jsonResponse(rows));
    const listed = await listShares();
    const [url, init] = call();
    expect(url).toBe('/api/shares');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBeUndefined();
    expect(listed).toEqual(rows);
    // the token lives only in the create answer: the list never carries a url (R-15, R-16)
    expect(listed.map((row) => row.url)).toEqual([null, null, null]);
    expect(listed[2]?.revoked_at).toBe('2026-12-19T18:30:00Z');
  });

  it('listShares reads an empty list', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    expect(await listShares()).toEqual([]);
  });

  it('revokeShare DELETEs /api/shares/{id} and resolves on 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(revokeShare(7)).resolves.toBeUndefined();
    const [url, init] = call();
    expect(url).toBe('/api/shares/7');
    expect(init?.method).toBe('DELETE');
    expect(init?.credentials).toBe('include');
  });

  it('a 404 on revoke (foreign or unknown id) rejects with ApiError(404)', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('share not found', 404));
    await expect(revokeShare(99)).rejects.toMatchObject({ name: 'ApiError', status: 404 });
  });
});

describe('share/api — the modes (D-03)', () => {
  it('SHARE_MODES stops at the two link modes: `text` copies locally and is not a server mode', () => {
    expect(SHARE_MODES).toEqual(['hours24', 'single_use']);
    expect(shareModeSchema.safeParse('text').success).toBe(false);
    expect(shareModeSchema.safeParse('hours24').success).toBe(true);
    expect(shareModeSchema.safeParse('single_use').success).toBe(true);
  });

  it('ShareMode is exactly the two link modes at the type level (createShare(payload, "text") does not compile)', () => {
    const linkOnly: ShareMode extends 'hours24' | 'single_use' ? true : never = true;
    const textIsNotAMode: 'text' extends ShareMode ? never : true = true;
    expect([linkOnly, textIsNotAMode]).toEqual([true, true]);
  });
});

describe('synthesizeOpening — `✦ Sintetizar abertura` through the Phase 4 runAi outcome', () => {
  it('POSTs {note_ids, include_commitments} to /api/ai/share/opening and reads {opening}', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ opening: OPENING }));
    const outcome = await synthesizeOpening([1, 2], true);
    const [url, init] = call();
    expect(url).toBe('/api/ai/share/opening');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({ note_ids: [1, 2], include_commitments: true });
    expect(outcome).toEqual({ ok: true, value: { opening: OPENING } });
  });

  it('posts include_commitments false when the commitments are not shared', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ opening: OPENING }));
    await synthesizeOpening([5], false);
    expect(JSON.parse(String(call()[1]?.body))).toEqual({
      note_ids: [5],
      include_commitments: false,
    });
  });

  it('answers crisis when any selected note carries a signal: the CVV block, never an opening (D-02)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ crisis: true }));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'crisis' });
    expect(call()[0]).toBe('/api/ai/share/opening');
  });

  it('answers refused on 422 ai_output_refused (the raw output is never a value)', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_output_refused', 422));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'refused' });
  });

  it('answers error on 422 ai_input_too_large, 404, 503, a network failure and a malformed answer', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_input_too_large', 422));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(detailResponse('note not found', 404));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(detailResponse('ai_unavailable', 503));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ text: 'not the opening field' }));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'error' });
  });

  it('403 ai_consent_required asks the consent store once: a decline answers consent and nothing is retried', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_consent_required', 403));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'consent' });
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('403 then acceptance retries the request exactly once and reads the opening', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(jsonResponse({ opening: OPENING }));
    const outcome = await synthesizeOpening([1, 2], true);
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(1)[0]).toBe('/api/ai/share/opening');
    expect(JSON.parse(String(call(1)[1]?.body))).toEqual({
      note_ids: [1, 2],
      include_commitments: true,
    });
    expect(outcome).toEqual({ ok: true, value: { opening: OPENING } });
  });

  it('the retry is never gated again: a second 403 answers consent without a second ask', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock.mockImplementation(async () => detailResponse('ai_consent_required', 403));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'consent' });
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('the retry maps its own answer: a crisis on the second call reads crisis', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(jsonResponse({ crisis: true }));
    expect(await synthesizeOpening([1, 2], false)).toEqual({ ok: false, reason: 'crisis' });
  });
});
