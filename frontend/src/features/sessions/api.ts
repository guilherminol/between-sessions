/**
 * Sessions panel API (plan 03-03) over the contracts of plan 03-01: the next agenda, closing a
 * session, the timeline, later editing, commitments and the notes search. Every response is
 * validated with zod. JSON GET/POST go through `lib/api.ts`; PATCH has a local transport with the
 * same error mapping because `lib/api.ts` offers no PATCH yet (and belongs to no Phase 3 plan).
 */
import { ApiError, UNAUTHORIZED_EVENT, api } from '@/lib/api';
import { z } from 'zod';

/** The four statuses of `notes.status`; `para_levar` is the shipped code (the plan's `para_lever` is a typo). */
export const noteStatusSchema = z.enum(['para_levar', 'citado', 'rola', 'nao_rolar']);
export type NoteStatus = z.infer<typeof noteStatusSchema>;

export const tagSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(['emotion', 'trigger', 'custom']),
});

/** `NoteRead` as the agenda, the timeline and the search return it (any of the four statuses). */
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
  /** The session this note was triaged in (null while it is still pending). */
  appointment_id: z.number().nullable().optional(),
});
export type SessionNote = z.infer<typeof noteSchema>;

export const commitmentSchema = z.object({
  id: z.number(),
  text: z.string(),
  done: z.boolean(),
});
export type Commitment = z.infer<typeof commitmentSchema>;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const agendaSchema = z.object({
  number: z.number().int().positive(),
  next_appointment_on: z.string().regex(DATE_ONLY).nullable(),
  commitments: z.array(commitmentSchema),
  items: z.array(noteSchema),
  rolled_from: z.number().int().nullable(),
});
export type AgendaRead = z.infer<typeof agendaSchema>;

export const moodSchema = z.enum(['mais_leve', 'pensativo', 'mexido', 'cansado']);
export type Mood = z.infer<typeof moodSchema>;

export const triageStatusSchema = z.enum(['citado', 'rola', 'nao_rolar']);
export type TriageStatus = z.infer<typeof triageStatusSchema>;

export const triageItemSchema = z.object({
  note_id: z.number(),
  status: triageStatusSchema,
});
export type TriageItem = z.infer<typeof triageItemSchema>;

/** `AppointmentRead`: a closed session with its triage counts, commitments and triaged notes. */
export const appointmentSchema = z.object({
  id: z.number(),
  number: z.number().int().positive(),
  held_on: z.string(),
  resonated: z.string().nullable(),
  mood: moodSchema.nullable(),
  triage: z.object({ citado: z.number(), rola: z.number(), nao_rolar: z.number() }),
  commitments: z.array(commitmentSchema),
  notes: z.array(z.object({ id: z.number(), title: z.string(), status: noteStatusSchema })),
});
export type AppointmentRead = z.infer<typeof appointmentSchema>;

/** `TimelineRead`: the sessions newest first, the notes since the last one and its date. */
export const timelineSchema = z.object({
  sessions: z.array(appointmentSchema),
  notes_since: z.array(noteSchema),
  last_held_on: z.string().nullable(),
});
export type TimelineRead = z.infer<typeof timelineSchema>;

export const nextDateSchema = z.object({
  next_appointment_on: z.string().regex(DATE_ONLY).nullable(),
});

export interface CloseSessionPayload {
  /** ISO 8601 with offset (the device clock). */
  held_on: string;
  triage: TriageItem[];
  resonated: string | null;
  mood: Mood | null;
  commitments: string[];
}

export interface EditSessionPayload {
  /** The new text, or null to clear it. */
  resonated?: string | null;
  mood?: Mood | null;
}

export interface NoteSearch {
  q: string;
  tag: string | null;
}

const APPOINTMENTS = '/api/appointments';
const NEXT_APPOINTMENT = '/api/appointments/next';
const COMMITMENTS = '/api/commitments/';

function appointmentHref(id: number): string {
  return `${APPOINTMENTS}/${id}`;
}

function commitmentHref(id: number): string {
  return `${COMMITMENTS}${id}`;
}

/** JSON PATCH with the error mapping of `lib/api.ts`: 401 → event + ApiError, failures → ApiError(status). */
async function patch<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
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
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function getAgenda(): Promise<AgendaRead> {
  return agendaSchema.parse(await api.get<unknown>(NEXT_APPOINTMENT));
}

export async function setNextDate(
  value: string | null,
): Promise<{ next_appointment_on: string | null }> {
  return nextDateSchema.parse(
    await patch<unknown>(NEXT_APPOINTMENT, { next_appointment_on: value }),
  );
}

export async function closeSession(payload: CloseSessionPayload): Promise<AppointmentRead> {
  return appointmentSchema.parse(await api.post<unknown>(APPOINTMENTS, payload));
}

export async function getTimeline(): Promise<TimelineRead> {
  return timelineSchema.parse(await api.get<unknown>(APPOINTMENTS));
}

export async function editSession(
  id: number,
  payload: EditSessionPayload,
): Promise<AppointmentRead> {
  return appointmentSchema.parse(await patch<unknown>(appointmentHref(id), payload));
}

export async function setCommitmentDone(id: number, done: boolean): Promise<void> {
  await patch<undefined>(commitmentHref(id), { done });
}

/** `GET /api/notes?q=&tag=` (FTS5 server-side search) with the same note parsing as the agenda. */
export async function searchNotes({ q, tag }: NoteSearch): Promise<SessionNote[]> {
  const query = [
    q ? `q=${encodeURIComponent(q)}` : '',
    tag ? `tag=${encodeURIComponent(tag)}` : '',
  ].filter(Boolean);
  return z
    .array(noteSchema)
    .parse(await api.get<unknown>(`/api/notes${query.length ? `?${query.join('&')}` : ''}`));
}
