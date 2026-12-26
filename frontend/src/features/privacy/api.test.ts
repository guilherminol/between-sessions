import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UNAUTHORIZED_EVENT } from '@/lib/api';

import { EXPORT_KINDS, downloadExport, eraseAll, getDataSummary } from './api';

/** `GET /api/data` of plan 05-05: the counts behind the audio notice and the erase dialog (R-14). */
const SUMMARY = { notes: 3, audio_files: 1, tags: 4, sessions: 1, commitments: 2, active_links: 1 };

/** An export answer of plan 05-05: `attachment; filename="entre-sessoes-YYYY-MM-DD.<ext>"` (R-10). */
function exportResponse(filename: string, body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

/** The URL and init of the n-th fetch call, asserted in every test. */
function call(index = 0): [string, RequestInit | undefined] {
  const [url, init] = fetchMock.mock.calls[index] ?? [];
  return [String(url), init];
}

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn<FetchFn>();

/** jsdom has no object-URL API and an anchor click must not navigate: both are recorded here. */
let createObjectURL: ReturnType<typeof vi.fn<(blob: Blob) => string>>;
let revokeObjectURL: ReturnType<typeof vi.fn<(url: string) => void>>;
let clicked: HTMLElement[];
let click: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:http://localhost:4173/7f3a');
  revokeObjectURL = vi.fn<(url: string) => void>();
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
  clicked = [];
  click = vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    clicked.push(this);
  });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('privacy/api — data summary', () => {
  it('getDataSummary GETs /api/data with credentials and parses the six counts', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(SUMMARY), { status: 200 }));
    const summary = await getDataSummary();
    const [url, init] = call();
    expect(url).toBe('/api/data');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(summary).toEqual(SUMMARY);
  });

  it('a summary that lacks a count is refused by the schema (never a half-read count)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ notes: 3, audio_files: 1, tags: 4, sessions: 1, commitments: 2 }),
        {
          status: 200,
        },
      ),
    );
    await expect(getDataSummary()).rejects.toThrow();
  });

  it('a network failure rejects with the typed ApiError(0)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(getDataSummary()).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });
});

describe('privacy/api — the two exports (PRV-01)', () => {
  it("downloadExport('json') fetches /api/data/export.json, builds a Blob, names the file from Content-Disposition, clicks <a download> and revokes the URL", async () => {
    fetchMock.mockResolvedValueOnce(
      exportResponse('entre-sessoes-2026-12-26.json', '{"app":{"name":"Entre Sessões"}}'),
    );
    await expect(downloadExport('json')).resolves.toBeUndefined();
    const [url, init] = call();
    expect(url).toBe('/api/data/export.json');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(clicked).toHaveLength(1);
    const anchor = clicked[0] as HTMLAnchorElement;
    expect(anchor.tagName).toBe('A');
    expect(anchor.download).toBe('entre-sessoes-2026-12-26.json');
    expect(anchor.href).toBe('blob:http://localhost:4173/7f3a');
    // the click comes before the revoke, and the anchor leaves the document
    expect(click.mock.invocationCallOrder[0]).toBeLessThan(
      revokeObjectURL.mock.invocationCallOrder[0] as number,
    );
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost:4173/7f3a');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it("downloadExport('markdown') fetches /api/data/export.md and keeps the server's .md filename", async () => {
    fetchMock.mockResolvedValueOnce(
      exportResponse(
        'entre-sessoes-2026-12-26.md',
        '# Entre Sessões — exportação de 26 de dezembro de 2026',
      ),
    );
    await downloadExport('markdown');
    expect(call()[0]).toBe('/api/data/export.md');
    expect((clicked[0] as HTMLAnchorElement).download).toBe('entre-sessoes-2026-12-26.md');
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('EXPORT_KINDS is exactly the two export formats', () => {
    expect(EXPORT_KINDS).toEqual(['json', 'markdown']);
  });

  it('a failed download rejects with the typed ApiError and nothing is clicked or revoked', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"detail":"export failed"}', { status: 500 }));
    await expect(downloadExport('json')).rejects.toMatchObject({ name: 'ApiError', status: 500 });
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clicked).toHaveLength(0);
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });

  it('a 401 fires the global unauthorized event and reads as ApiError(401)', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    await expect(downloadExport('json')).rejects.toMatchObject({ name: 'ApiError', status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(clicked).toHaveLength(0);
  });

  it('a network failure is ApiError(0) (the UI shows status.exportError)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(downloadExport('json')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });
});

describe('privacy/api — the typed erase (PRV-02)', () => {
  it("eraseAll('APAGAR') POSTs /api/data/erase with {confirm} and resolves on 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(eraseAll('APAGAR')).resolves.toBeUndefined();
    const [url, init] = call();
    expect(url).toBe('/api/data/erase');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({ confirm: 'APAGAR' });
  });

  it('a 422 confirm_mismatch rejects with the typed ApiError(422) carrying the code', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'confirm_mismatch' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(eraseAll('apagar')).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      message: '{"detail":"confirm_mismatch"}',
    });
  });

  it('a network failure rejects with ApiError(0): the caller clears nothing local', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(eraseAll('APAGAR')).rejects.toMatchObject({ name: 'ApiError', status: 0 });
  });
});
