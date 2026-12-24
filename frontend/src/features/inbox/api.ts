import { api } from '@/lib/api';
import { z } from 'zod';

export const tagSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(['emotion', 'trigger', 'custom']),
});

/** Where a note stands in the agenda (D-03): every new note is `para_levar` until it is triaged. */
export const noteStatusSchema = z.enum(['para_levar', 'citado', 'rola', 'nao_rolar']);

export const noteSchema = z.object({
  id: z.number(),
  client_id: z.string().uuid(),
  title: z.string(),
  body: z.string(),
  occurred_at: z.string(),
  status: noteStatusSchema,
  source: z.enum(['text', 'voice']),
  raw_transcript: z.string().nullable(),
  tags: z.array(tagSchema),
  has_audio: z.boolean(),
  created_at: z.string(),
});

export type Note = z.infer<typeof noteSchema>;
export type NoteStatus = Note['status'];

export const noteListSchema = z.array(noteSchema);

export interface CreateNotePayload {
  body: string;
  client_id: string;
  occurred_at: string;
  /** Phase 2 (voice): present only on dictated notes. */
  source?: 'text' | 'voice';
  raw_transcript?: string;
  tags?: string[];
}

/** Title = first non-empty line, truncated to 80 code points (mirrors the backend rule). */
export function deriveTitle(body: string): string {
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (trimmed) return Array.from(trimmed).slice(0, 80).join('');
  }
  return body.trim();
}

/** Server limits of `GET /api/notes` (plan 03-01): mirrored here so a long input never turns into a 422. */
export const QUERY_MAX_CHARS = 200;
export const TAG_FILTER_MAX_CHARS = 40;

export interface ListNotesParams {
  /** FTS5 query (`?q=`): every whitespace token must match, diacritics ignored by the server. */
  q?: string;
  /** Tag name in any casing (`?tag=`); the server matches it through `normalized`. */
  tag?: string;
}

/** `?q=&tag=` carrying only the params that have a value (a blank one counts as absent). */
function notesQuery({ q, tag }: ListNotesParams): string {
  const search = new URLSearchParams();
  const query = q?.trim();
  const tagName = tag?.trim();
  if (query) search.set('q', Array.from(query).slice(0, QUERY_MAX_CHARS).join(''));
  if (tagName) search.set('tag', Array.from(tagName).slice(0, TAG_FILTER_MAX_CHARS).join(''));
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

/** The Caderno list; with `{q, tag}` it is the server-side search of D-07 (same endpoint). */
export async function listNotes(params: ListNotesParams = {}): Promise<Note[]> {
  return noteListSchema.parse(await api.get<unknown>(`/api/notes${notesQuery(params)}`));
}

export const tagWithCountSchema = tagSchema.extend({ usage_count: z.number() });

export type TagWithCount = z.infer<typeof tagWithCountSchema>;

/** `GET /api/tags`: the owner's tags, most used first — feeds the filter chips and the voice suggestions. */
export async function listTags(): Promise<TagWithCount[]> {
  return z.array(tagWithCountSchema).parse(await api.get<unknown>('/api/tags'));
}

export async function createNote(payload: CreateNotePayload): Promise<Note> {
  return noteSchema.parse(await api.post<unknown>('/api/notes', payload));
}

export async function getNote(id: number): Promise<Note> {
  return noteSchema.parse(await api.get<unknown>(`/api/notes/${id}`));
}

export const noteCountSchema = z.object({ count: z.number() });

export async function countNotes(status: 'para_levar'): Promise<number> {
  const parsed = noteCountSchema.parse(
    await api.get<unknown>(`/api/notes?status=${status}&count_only=1`),
  );
  return parsed.count;
}
