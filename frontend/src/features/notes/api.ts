/**
 * Note sheet API (Phase 3, contracts of plan 03-01): editable notes, bidirectional connections
 * with local candidates, kept-audio streaming and audio-only deletion.
 *
 * JSON goes through the shared `api` wrapper (cookies, typed errors, 401 event). The audio bytes
 * come through a plain `fetch` with the session cookie: they are never JSON, never cached by the
 * service worker (`/api` is excluded) and never written to IndexedDB (D-05, D-15).
 */
import { z } from 'zod';

import { noteSchema as inboxNoteSchema } from '@/features/inbox/api';
import { ApiError, UNAUTHORIZED_EVENT, api } from '@/lib/api';

/** `para_levar` is the shipped value (DB default, Phase 2 schema); the triage outcomes follow. */
export const noteStatusSchema = z.enum(['para_levar', 'citado', 'rola', 'nao_rolar']);
export type NoteStatus = z.infer<typeof noteStatusSchema>;

/** Menu order of the status pill (pauta first, then the three triage outcomes). */
export const STATUS_ORDER: readonly NoteStatus[] = ['para_levar', 'citado', 'rola', 'nao_rolar'];

/** Mirrors `NoteRead` of the Phase 3/4 backend: the inbox note plus `appointment_id` and the AI questions. */
export const noteSchema = inboxNoteSchema.extend({
  status: noteStatusSchema,
  /** The session the note was triaged in; null while it is still on the agenda. */
  appointment_id: z.number().nullable(),
  /** Phase 4 (D-05): the last reflective questions saved by the ✦ Pergunta IA drawer; null until then. */
  ai_questions: z.array(z.string()).nullable(),
  ai_questions_at: z.string().nullable(),
  /** Phase 4 polish: the typed note's body before its first AI accept; null until then (always on a voice note). */
  original_body: z.string().nullable(),
});

export type Note = z.infer<typeof noteSchema>;

/**
 * What `PATCH /api/notes/{id}` accepts; `raw_transcript` is immutable and has no key here.
 * `preserve_original` (Phase 4 polish) goes with an AI accept: the server snapshots the previous
 * body of a typed note once, before the new one lands.
 */
export interface NoteUpdate {
  title?: string;
  body?: string;
  tags?: string[];
  status?: NoteStatus;
  preserve_original?: boolean;
}

/** `ConnectionRead`: the other note of a link, in either direction. */
export const connectionSchema = z.object({
  id: z.number(),
  title: z.string(),
  occurred_at: z.string(),
  status: noteStatusSchema,
  source: z.enum(['text', 'voice']),
});

export type Connection = z.infer<typeof connectionSchema>;

/** `CandidateRead`: a local suggestion (shared tags first, then the FTS5 excerpt). */
export const candidateSchema = z.object({
  id: z.number(),
  title: z.string(),
  occurred_at: z.string(),
  source: z.enum(['text', 'voice']),
  shared_tags: z.number(),
  snippet: z.string().nullable(),
});

export type Candidate = z.infer<typeof candidateSchema>;

const connectionListSchema = z.array(connectionSchema);
const candidateListSchema = z.array(candidateSchema);

function noteHref(noteId: number): string {
  return `/api/notes/${noteId}`;
}

function transportError(): ApiError {
  return new ApiError(0, 'network error');
}

/** Shared non-OK handling of `lib/api.ts`: 401 → event, otherwise a typed error with the status. */
async function refuse(res: Response): Promise<never> {
  if (res.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(401, 'unauthorized');
  }
  throw new ApiError(res.status, await res.text());
}

/**
 * `PATCH` is not on the shared `api` object yet, so it lives here with the same contract as
 * `lib/api.ts`: cookie, JSON body, typed errors, 401 event.
 */
async function patchJson<Raw>(path: string, body: unknown): Promise<Raw> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw transportError();
  }
  if (!res.ok) await refuse(res);
  return (await res.json()) as Raw;
}

export async function getNote(noteId: number): Promise<Note> {
  return noteSchema.parse(await api.get<unknown>(noteHref(noteId)));
}

export async function updateNote(noteId: number, patch: NoteUpdate): Promise<Note> {
  return noteSchema.parse(await patchJson<unknown>(noteHref(noteId), patch));
}

export async function deleteNote(noteId: number): Promise<void> {
  await api.delete<undefined>(noteHref(noteId));
}

export async function listConnections(noteId: number): Promise<Connection[]> {
  return connectionListSchema.parse(await api.get<unknown>(`${noteHref(noteId)}/connections`));
}

/** One tap: answers the refreshed list (201 new, 200 when the pair was already linked). */
export async function link(noteId: number, otherId: number): Promise<Connection[]> {
  return connectionListSchema.parse(
    await api.post<unknown>(`${noteHref(noteId)}/connections`, { other_id: otherId }),
  );
}

export async function unlink(noteId: number, otherId: number): Promise<void> {
  await api.delete<undefined>(`${noteHref(noteId)}/connections/${otherId}`);
}

/** Local suggestions (D-08): shared tags first, then the FTS5 rank when `q` is given. */
export async function candidates(noteId: number, q: string, limit = 6): Promise<Candidate[]> {
  const query = q.trim();
  const search = query ? `q=${encodeURIComponent(query)}&limit=${limit}` : `limit=${limit}`;
  return candidateListSchema.parse(
    await api.get<unknown>(`${noteHref(noteId)}/connections/candidates?${search}`),
  );
}

/**
 * The kept audio as a Blob (mime from the response). Raw `fetch` with the session cookie: the
 * bytes stay in memory for the player and are never cached by the service worker or IndexedDB.
 * `signal` lets the player drop a load that arrives after it unmounted.
 */
export async function fetchAudio(noteId: number, signal?: AbortSignal): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${noteHref(noteId)}/audio`, { credentials: 'include', signal });
  } catch {
    throw transportError();
  }
  if (!res.ok) await refuse(res);
  return res.blob();
}

export async function eraseAudio(noteId: number): Promise<void> {
  await api.delete<undefined>(`${noteHref(noteId)}/audio`);
}
