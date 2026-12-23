import { api, ApiError } from '@/lib/api';
import { z } from 'zod';

import { type RecordingRecord, getBlob, getRecording, patchRecording } from './recordingStore';

/** `POST /api/transcriptions` response (plan 02-01): the raw text verbatim + the light-clean preview. */
export const transcriptionResponseSchema = z.object({
  raw_transcript: z.string(),
  cleaned_text: z.string(),
  provider: z.string(),
  model: z.string(),
  duration_ms: z.number().nullable(),
});

export type TranscriptionResponse = z.infer<typeof transcriptionResponseSchema>;

export function filenameFor(mimeType: string): string {
  return mimeType.includes('mp4') ? 'audio.mp4' : 'audio.webm';
}

/** Uploads one blob as multipart and validates the response shape. */
export async function transcribeBlob(
  blob: Blob,
  mimeType: string,
  durationMs: number,
  signal?: AbortSignal,
): Promise<TranscriptionResponse> {
  const form = new FormData();
  form.append('file', blob, filenameFor(mimeType));
  form.append('language', 'pt');
  form.append('duration_ms', String(Math.round(durationMs)));
  return transcriptionResponseSchema.parse(
    await api.postForm<unknown>('/api/transcriptions', form, { signal }),
  );
}

/**
 * Transcribes a `ready` recording. The row moves to `transcribing` before the upload and:
 * - network failure / 5xx / 401 → back to `ready` (chunks kept; retry later or after re-login);
 * - 413/415/422 (the server can never accept this blob) → `failed` (chunks kept for `Descartar`).
 * The caller deletes the recording after the note is saved (D-02).
 */
export async function transcribeRecording(id: number): Promise<TranscriptionResponse> {
  const row: RecordingRecord | undefined = await getRecording(id);
  if (!row || (row.state !== 'ready' && row.state !== 'recording')) {
    throw new Error('recording is not ready');
  }
  if (row.state === 'recording') {
    // Interrupted by the OS (D-04): its chunks are complete up to the last slice, so promote it.
    const durationMs = row.lastChunkAt ? row.lastChunkAt - row.createdAt : row.durationMs;
    await patchRecording(id, { state: 'ready', durationMs });
  }
  await patchRecording(id, { state: 'transcribing' });
  try {
    const blob = await getBlob(id);
    return await transcribeBlob(blob, row.mimeType, row.durationMs);
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 0 || err.status === 401 || err.status >= 500) {
        await patchRecording(id, { state: 'ready' });
      } else {
        await patchRecording(id, { state: 'failed' });
      }
    } else {
      await patchRecording(id, { state: 'ready' }); // invalid response shape: safe to retry
    }
    throw err;
  }
}
