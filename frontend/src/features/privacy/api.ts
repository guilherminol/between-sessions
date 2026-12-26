/**
 * Privacy client (Phase 5, plan 05-03) over the contracts of plan 05-05: the data summary behind
 * the audio notice and the erase dialog, the two exports (JSON / Markdown) downloaded through
 * `fetch` → `Blob` → `<a download>` with the server's filename, and the typed delete-all.
 *
 * `lib/api.ts` reads JSON bodies only, so the downloads use a local transport with the same
 * error mapping (401 → the global unauthorized event + `ApiError`, non-OK → `ApiError(status)`,
 * transport → `ApiError(0)`), like the PATCH of `features/sessions/api.ts`.
 */
import { z } from 'zod';

import { ApiError, UNAUTHORIZED_EVENT, api } from '@/lib/api';

export const EXPORT_KINDS = ['json', 'markdown'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** `GET /api/data`: the six counts of the user's data (R-14). */
export const dataSummarySchema = z.object({
  notes: z.number().int(),
  audio_files: z.number().int(),
  tags: z.number().int(),
  sessions: z.number().int(),
  commitments: z.number().int(),
  active_links: z.number().int(),
});
export type DataSummary = z.infer<typeof dataSummarySchema>;

const ERASE = '/api/data/erase';
const EXPORT_PATHS: Record<ExportKind, string> = {
  json: '/api/data/export.json',
  markdown: '/api/data/export.md',
};
const DEFAULT_FILENAMES: Record<ExportKind, string> = {
  json: 'entre-sessoes.json',
  markdown: 'entre-sessoes.md',
};

/** One parsing rule for the module: a value that does not fit the contract throws, never a half-read count. */
function parseOrThrow<T>(schema: z.ZodType<T>, raw: unknown): T {
  return schema.parse(raw);
}

export async function getDataSummary(): Promise<DataSummary> {
  return parseOrThrow(dataSummarySchema, await api.get<unknown>('/api/data'));
}

/** GET with the error mapping of `lib/api.ts`, keeping the raw response (the body is a file). */
async function fetchRaw(path: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { method: 'GET', credentials: 'include' });
  } catch {
    throw new ApiError(0, 'network error');
  }
  if (res.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(401, 'unauthorized');
  }
  if (!res.ok) {
    throw new ApiError(res.status, await res.text());
  }
  return res;
}

/** `attachment; filename="entre-sessoes-2026-12-26.json"` → the filename; a safe default when absent. */
function filenameFromDisposition(header: string | null, kind: ExportKind): string {
  if (!header) return DEFAULT_FILENAMES[kind];
  const match = /filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(header);
  return match?.[1] ?? match?.[2] ?? DEFAULT_FILENAMES[kind];
}

/**
 * Downloads one export: fetches the file, builds a Blob, names it from the server's
 * `Content-Disposition`, clicks a temporary `<a download>` and revokes the object URL (PRV-01).
 * Resolves when the browser took the download; rejects with the typed `ApiError` otherwise.
 */
export async function downloadExport(kind: ExportKind): Promise<void> {
  const res = await fetchRaw(EXPORT_PATHS[kind]);
  const filename = filenameFromDisposition(res.headers.get('Content-Disposition'), kind);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Deletes everything but the account and the passkeys (D-06). The server requires the exact word
 * (`strings.privacy.eraseWord`) and answers 422 `confirm_mismatch` otherwise; the caller clears
 * nothing local unless this resolves.
 */
export async function eraseAll(confirm: string): Promise<void> {
  await api.post<undefined>(ERASE, { confirm });
}
