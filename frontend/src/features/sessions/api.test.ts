import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, UNAUTHORIZED_EVENT } from '@/lib/api';

import {
  agendaSchema,
  appointmentSchema,
  closeSession,
  editSession,
  getAgenda,
  getTimeline,
  searchNotes,
  setCommitmentDone,
  setNextDate,
  timelineSchema,
} from './api';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';

function note(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 12,
    client_id: CLIENT_ID,
    title: 'Culpa no domingo',
    body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
    occurred_at: '2026-12-23T22:40:00Z',
    status: 'para_levar',
    source: 'text',
    raw_transcript: null,
    tags: [{ id: 1, name: 'Culpa', kind: 'emotion' }],
    has_audio: false,
    created_at: '2026-12-23T22:40:00Z',
    appointment_id: null,
    ...overrides,
  };
}

const commitment = { id: 3, text: 'Caminhar 3 vezes', done: false };

const agendaRead = {
  number: 7,
  next_appointment_on: '2027-01-07',
  commitments: [commitment],
  items: [note({ id: 12 }), note({ id: 11, status: 'rola', appointment_id: 6 })],
  rolled_from: 6,
};

const sessionRead = {
  id: 6,
  number: 6,
  held_on: '2026-12-23T22:42:00-03:00',
  resonated: 'Percebi que penso tanto antes de agir.',
  mood: 'pensativo',
  triage: { citado: 3, rola: 1, nao_rolar: 2 },
  commitments: [commitment],
  notes: [{ id: 11, title: 'Culpa no domingo', status: 'rola' }],
};

function stubJson(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () =>
    body === undefined
      ? new Response(null, { status })
      : new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function callOf(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit] {
  return fetchMock.mock.calls[0] as unknown as [string, RequestInit];
}

afterEach(() => vi.unstubAllGlobals());

describe('sessions api', () => {
  it('getAgenda reads GET /api/appointments/next with credentials and parses the agenda', async () => {
    const fetchMock = stubJson(200, agendaRead);
    const agenda = await getAgenda();
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/appointments/next');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(agenda.number).toBe(7);
    expect(agenda.next_appointment_on).toBe('2027-01-07');
    expect(agenda.rolled_from).toBe(6);
    expect(agenda.commitments).toEqual([commitment]);
    expect(agenda.items.map((n) => n.status)).toEqual(['para_levar', 'rola']);
    expect(agenda.items[1]?.appointment_id).toBe(6);
  });

  it('getAgenda accepts an agenda without a date and refuses a malformed one', () => {
    const undated = agendaSchema.parse({ ...agendaRead, next_appointment_on: null });
    expect(undated.next_appointment_on).toBeNull();
    expect(agendaSchema.safeParse({ ...agendaRead, next_appointment_on: 'jan 7' }).success).toBe(
      false,
    );
    expect(
      agendaSchema.safeParse({ ...agendaRead, items: [note({ status: 'done' })] }).success,
    ).toBe(false);
  });

  it('closeSession posts the triage payload to /api/appointments and parses the session', async () => {
    const fetchMock = stubJson(201, sessionRead);
    const payload = {
      held_on: '2026-12-23T22:42:00.000Z',
      triage: [{ note_id: 11, status: 'rola' as const }],
      resonated: 'Percebi que penso tanto antes de agir.',
      mood: 'pensativo' as const,
      commitments: ['Caminhar 3 vezes'],
    };
    const session = await closeSession(payload);
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/appointments');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(payload);
    expect(session.number).toBe(6);
    expect(session.triage).toEqual({ citado: 3, rola: 1, nao_rolar: 2 });
    expect(session.notes).toEqual([{ id: 11, title: 'Culpa no domingo', status: 'rola' }]);
  });

  it('closeSession lets a 422 from the server surface as an ApiError', async () => {
    stubJson(422, { detail: 'unknown note' });
    await expect(
      closeSession({
        held_on: '2026-12-23T22:42:00.000Z',
        triage: [{ note_id: 99, status: 'citado' }],
        resonated: null,
        mood: null,
        commitments: [],
      }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('getTimeline reads GET /api/appointments with sessions, notes_since and last_held_on', async () => {
    const fetchMock = stubJson(200, {
      sessions: [sessionRead],
      notes_since: [note()],
      last_held_on: '2026-12-23T22:42:00-03:00',
    });
    const timeline = await getTimeline();
    expect(callOf(fetchMock)[0]).toBe('/api/appointments');
    expect(timeline.sessions).toHaveLength(1);
    expect(timeline.sessions[0]?.mood).toBe('pensativo');
    expect(timeline.notes_since[0]?.id).toBe(12);
    expect(timeline.last_held_on).toBe('2026-12-23T22:42:00-03:00');
    expect(
      timelineSchema.safeParse({ sessions: [], notes_since: [], last_held_on: null }).success,
    ).toBe(true);
  });

  it('appointmentSchema refuses a mood outside the four codes', () => {
    expect(appointmentSchema.safeParse({ ...sessionRead, mood: 'feliz' }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...sessionRead, mood: null }).success).toBe(true);
  });

  it('editSession patches /api/appointments/{id} with the edited fields', async () => {
    const fetchMock = stubJson(200, { ...sessionRead, resonated: 'Novo texto' });
    const session = await editSession(6, { resonated: 'Novo texto' });
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/appointments/6');
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ resonated: 'Novo texto' });
    expect(session.resonated).toBe('Novo texto');
  });

  it('setCommitmentDone patches /api/commitments/{id} with {done} and resolves on 204', async () => {
    const fetchMock = stubJson(204, undefined);
    await expect(setCommitmentDone(3, true)).resolves.toBeUndefined();
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/commitments/3');
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body as string)).toEqual({ done: true });
  });

  it('setNextDate patches /api/appointments/next with the YYYY-MM-DD value', async () => {
    const fetchMock = stubJson(200, { next_appointment_on: '2027-01-14' });
    const res = await setNextDate('2027-01-14');
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/appointments/next');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ next_appointment_on: '2027-01-14' });
    expect(res).toEqual({ next_appointment_on: '2027-01-14' });
  });

  it('setNextDate clears the date with null', async () => {
    const fetchMock = stubJson(200, { next_appointment_on: null });
    await expect(setNextDate(null)).resolves.toEqual({ next_appointment_on: null });
    expect(JSON.parse(callOf(fetchMock)[1].body as string)).toEqual({ next_appointment_on: null });
  });

  it('searchNotes reads GET /api/notes?q= for the debounced search', async () => {
    const fetchMock = stubJson(200, [note(), note({ id: 11, status: 'citado' })]);
    const notes = await searchNotes({ q: 'certeza', tag: null });
    const [path, init] = callOf(fetchMock);
    expect(path).toBe('/api/notes?q=certeza');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(notes.map((n) => n.id)).toEqual([12, 11]);
  });

  it('searchNotes adds the tag param and encodes both values', async () => {
    const fetchMock = stubJson(200, []);
    await searchNotes({ q: '', tag: 'Trabalho' });
    expect(callOf(fetchMock)[0]).toBe('/api/notes?tag=Trabalho');
    await searchNotes({ q: 'certeza & ansiedade', tag: 'Trabalho' });
    const second = fetchMock.mock.calls[1] as unknown as [string];
    expect(second[0]).toBe('/api/notes?q=certeza%20%26%20ansiedade&tag=Trabalho');
  });

  it('the PATCH transport maps 401, server errors and network failures like lib/api', async () => {
    const seen: Event[] = [];
    const listener = (e: Event) => seen.push(e);
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    stubJson(401, { detail: 'not authenticated' });
    await expect(setCommitmentDone(3, true)).rejects.toMatchObject({ status: 401 });
    expect(seen).toHaveLength(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 500 })),
    );
    const err = await editSession(6, { resonated: 'x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500 });
    expect((err as ApiError).message).toBe('boom');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(setNextDate('2027-01-14')).rejects.toMatchObject({
      status: 0,
      message: 'network error',
    });
  });
});
