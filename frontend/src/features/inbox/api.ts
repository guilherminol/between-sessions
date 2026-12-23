import { z } from 'zod';

import { api } from '@/lib/api';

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

export async function listNotes(): Promise<Note[]> {
  return noteListSchema.parse(await api.get<unknown>('/api/notes'));
}

export async function createNote(payload: CreateNotePayload): Promise<Note> {
  return noteSchema.parse(await api.post<unknown>('/api/notes', payload));
}

export async function getNote(id: number): Promise<Note> {
  return noteSchema.parse(await api.get<unknown>(`/api/notes/${id}`));
}
