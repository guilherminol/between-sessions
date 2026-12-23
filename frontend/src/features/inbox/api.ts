import { api } from '@/lib/api';
import { z } from 'zod';

export const noteSchema = z.object({
  id: z.number(),
  client_id: z.string().uuid(),
  title: z.string(),
  body: z.string(),
  occurred_at: z.string(),
  status: z.literal('para_levar'),
  created_at: z.string(),
});

export type Note = z.infer<typeof noteSchema>;

export const noteListSchema = z.array(noteSchema);

export interface CreateNotePayload {
  body: string;
  client_id: string;
  occurred_at: string;
}

/** Title = first non-empty line, truncated to 80 code points (mirrors the backend rule). */
export function deriveTitle(body: string): string {
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (trimmed) return Array.from(trimmed).slice(0, 80).join('');
  }
  return body.trim();
}

export async function listNotes(): Promise<Note[]> {
  return noteListSchema.parse(await api.get<unknown>('/api/notes'));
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
