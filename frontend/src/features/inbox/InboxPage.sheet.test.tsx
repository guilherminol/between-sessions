import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as api from '@/features/inbox/api';
import type { Note } from '@/features/inbox/api';

import { InboxPage } from './InboxPage';

const CERTEZA: Note = {
  id: 1,
  client_id: 'n-1',
  title: 'Cena de série disparou busca por certeza',
  body: 'Percebi que penso tanto antes de agir.',
  occurred_at: '2026-12-23T22:42:00-03:00',
  status: 'para_levar',
  source: 'text',
  raw_transcript: null,
  tags: [],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

vi.mock('@/features/inbox/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/inbox/api')>();
  return { ...actual, listNotes: vi.fn(async () => [CERTEZA]), listTags: vi.fn(async () => []) };
});
vi.mock('@/features/voice/lib', async () => {
  const { mockEngine } = await import('@/features/voice/ui/test-helpers');
  const actual =
    await vi.importActual<typeof import('@/features/voice/lib')>('@/features/voice/lib');
  return mockEngine({ deleteRecording: vi.fn(actual.deleteRecording) });
});
vi.mock('@/features/voice/api', () => ({
  getTranscriptionConfig: vi.fn(async () => ({
    provider: 'fake',
    model: 'fake-pt-BR',
    max_bytes: 20 * 1024 * 1024,
    max_seconds: 600,
    keep_audio_default: false as const,
  })),
  attachAudio: vi.fn(async () => ({ has_audio: true as const })),
}));
vi.mock('@/features/notes/NoteSheet', () => ({
  NoteSheet: vi.fn(({ noteId, onClose, onDeleted }) => (
    <div role="dialog" aria-label="sheet">
      note {noteId}
      <button type="button" onClick={onClose}>
        back
      </button>
      <button type="button" onClick={() => onDeleted(noteId)}>
        deleted
      </button>
    </div>
  )),
}));

describe('InboxPage › note sheet (plan 03-05)', () => {
  beforeEach(() => {
    vi.mocked(api.listNotes).mockClear();
  });

  it('opens the sheet from a synced card and closes it with focus back on the card', async () => {
    render(<InboxPage />);
    const card = await screen.findByRole('button', { name: /Cena de série/ });
    await userEvent.click(card);
    expect(screen.getByRole('dialog', { name: 'sheet' })).toHaveTextContent('note 1');
    await userEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(screen.queryByRole('dialog', { name: 'sheet' })).toBeNull();
    expect(card).toHaveFocus();
  });

  it('a deletion from the sheet closes it and refetches the list', async () => {
    render(<InboxPage />);
    await screen.findByRole('button', { name: /Cena de série/ });
    const before = vi.mocked(api.listNotes).mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: /Cena de série/ }));
    const sheet = screen.getByRole('dialog', { name: 'sheet' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'deleted' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'sheet' })).toBeNull());
    expect(vi.mocked(api.listNotes).mock.calls.length).toBeGreaterThan(before);
  });
});
