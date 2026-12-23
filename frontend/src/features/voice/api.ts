import { api } from '@/lib/api';
import { z } from 'zod';

import { type CreateNotePayload } from '@/features/inbox/api';

/** `GET /api/transcriptions/config` — the provider badge and the server-side limits. */
export const transcriptionConfigSchema = z.object({
  provider: z.string(),
  model: z.string(),
  max_bytes: z.number(),
  max_seconds: z.number(),
  keep_audio_default: z.literal(false),
});

export type TranscriptionConfig = z.infer<typeof transcriptionConfigSchema>;

export const tagSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(['emotion', 'trigger', 'custom']),
});

export const tagWithCountSchema = tagSchema.extend({ usage_count: z.number() });

export type TagWithCount = z.infer<typeof tagWithCountSchema>;

export async function getTranscriptionConfig(): Promise<TranscriptionConfig> {
  return transcriptionConfigSchema.parse(await api.get<unknown>('/api/transcriptions/config'));
}

export async function listTags(): Promise<TagWithCount[]> {
  return z.array(tagWithCountSchema).parse(await api.get<unknown>('/api/tags'));
}

/** Opt-in kept audio (D-02): the blob is encrypted at rest by the server. */
export async function attachAudio(
  noteId: number,
  blob: Blob,
  mime: string,
  durationMs: number,
): Promise<{ has_audio: true }> {
  const form = new FormData();
  form.append('file', blob, mime.includes('mp4') ? 'audio.mp4' : 'audio.webm');
  form.append('mime', mime);
  form.append('duration_ms', String(Math.round(durationMs)));
  return z
    .object({ has_audio: z.literal(true) })
    .parse(await api.postForm<unknown>(`/api/notes/${noteId}/audio`, form));
}

export interface VoiceNoteExtras {
  /** The outbox field name (camelCase); the API field is `raw_transcript`. */
  rawTranscript: string;
  tags: string[];
}

/** The wire payload of a reviewed voice note (sent through the Phase 1 queue). */
export function buildVoiceNotePayload(
  body: string,
  clientId: string,
  occurredAt: string,
  extras: VoiceNoteExtras,
): CreateNotePayload {
  return {
    body,
    client_id: clientId,
    occurred_at: occurredAt,
    source: 'voice',
    raw_transcript: extras.rawTranscript,
    tags: extras.tags,
  };
}
