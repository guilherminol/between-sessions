import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type IDBPDatabase, deleteDB } from 'idb';

import * as api from './api';
import { type LocalDB, DB_NAME, closeLocalDB, openLocalDB } from './idb';
import { resetQueueForTests } from './queue';
import { useNotes } from './useNotes';

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listNotes: vi.fn(),
  createNote: vi.fn(),
  getNote: vi.fn(),
  countNotes: vi.fn(),
}));

const SERVER_NOTE = {
  id: 1,
  client_id: '11111111-1111-4111-8111-111111111111',
  title: 'Cena de série',
  body: 'Percebi que penso tanto antes de agir.',
  occurred_at: '2026-12-23T22:42:00-03:00',
  status: 'para_levar',
  source: 'voice',
  raw_transcript: '  Percebi que penso tanto antes de agir.  ',
  tags: [{ id: 3, name: 'certeza', kind: 'custom' }],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

function online(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

async function reset(): Promise<void> {
  resetQueueForTests();
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

describe('useNotes with voice fields', () => {
  beforeEach(async () => {
    vi.mocked(api.listNotes).mockReset();
    vi.mocked(api.createNote).mockReset();
    online(true);
    await reset();
  });
  afterEach(reset);

  it('maps source and tags from the server', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([SERVER_NOTE] as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({
      source: 'voice',
      tags: [{ id: 3, name: 'certeza', kind: 'custom' }],
    });
  });

  it('addNote with voice extras enqueues them and the local card shows voz + tags', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    vi.mocked(api.createNote).mockResolvedValue(SERVER_NOTE as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    online(false); // stays in the outbox
    let outcome: Awaited<ReturnType<typeof result.current.addNote>> | undefined;
    await act(async () => {
      outcome = await result.current.addNote('Percebi que penso tanto antes de agir.', {
        source: 'voice',
        rawTranscript: SERVER_NOTE.raw_transcript,
        tags: ['certeza'],
        clientId: SERVER_NOTE.client_id,
        occurredAt: SERVER_NOTE.occurred_at,
      });
    });
    expect(outcome).toMatchObject({ synced: false, queued: true });
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({
      source: 'voice',
      sync: 'local',
      tags: [{ id: null, name: 'certeza', kind: 'custom' }],
    });
    const db: IDBPDatabase<LocalDB> = await openLocalDB();
    const items = await db.getAll('outbox');
    expect(items[0]).toMatchObject({
      source: 'voice',
      tags: ['certeza'],
      clientId: SERVER_NOTE.client_id,
    });
  });

  it('a text note carries no voice fields', async () => {
    vi.mocked(api.listNotes).mockResolvedValue([] as never);
    const { result } = renderHook(() => useNotes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    online(false);
    await act(async () => {
      await result.current.addNote('Só texto');
    });
    await waitFor(() => expect(result.current.notes.length).toBe(1));
    expect(result.current.notes[0]).toMatchObject({ source: 'text', tags: [] });
  });
});
