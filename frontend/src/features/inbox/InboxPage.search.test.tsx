import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import * as api from '@/features/inbox/api';
import type { ListNotesParams, Note, TagWithCount } from '@/features/inbox/api';
import { TRANSCRIPT } from '@/features/voice/ui/test-helpers';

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
  tags: [{ id: 2, name: 'Trabalho', kind: 'trigger' }],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

const CULPA: Note = {
  ...CERTEZA,
  id: 2,
  client_id: 'n-2',
  title: 'Culpa no domingo',
  body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
  occurred_at: '2026-12-20T10:00:00-03:00',
  tags: [],
};

const TAGS: TagWithCount[] = [
  { id: 2, name: 'Trabalho', kind: 'trigger', usage_count: 4 },
  { id: 3, name: 'ansiedade', kind: 'emotion', usage_count: 2 },
];

/** A tiny fake server for GET /api/notes and GET /api/tags, filtering like plan 03-01 does. */
const server: { notes: Note[]; tags: TagWithCount[] } = { notes: [], tags: [] };
/** While set, filtered list requests wait on this promise (the "search in flight" window). */
let held: Promise<Note[]> | null = null;

vi.mock('@/features/inbox/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/inbox/api')>();
  return {
    ...actual,
    listNotes: vi.fn(async (params?: ListNotesParams) => {
      const q = params?.q?.trim().toLowerCase() ?? '';
      const tag = params?.tag?.trim().toLowerCase() ?? '';
      const hits = server.notes.filter(
        (n) =>
          (!q || `${n.title} ${n.body}`.toLowerCase().includes(q)) &&
          (!tag || n.tags.some((t) => t.name.toLowerCase() === tag)),
      );
      if ((q || tag) && held) return held;
      return hits;
    }),
    listTags: vi.fn(async () => server.tags),
  };
});

vi.mock('@/features/voice/lib', async () => {
  const { mockEngine } = await import('@/features/voice/ui/test-helpers');
  const actual =
    await vi.importActual<typeof import('@/features/voice/lib')>('@/features/voice/lib');
  return mockEngine({
    transcribeRecording: vi.fn(async () => TRANSCRIPT),
    getBlob: vi.fn(async () => new Blob(['audio'])),
    deleteRecording: vi.fn(actual.deleteRecording),
    getRecording: vi.fn(actual.getRecording),
  });
});

vi.mock('@/features/voice/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/voice/api')>();
  return {
    ...actual,
    getTranscriptionConfig: vi.fn(async () => ({
      provider: 'fake',
      model: 'fake-pt-BR',
      max_bytes: 20 * 1024 * 1024,
      max_seconds: 600,
      keep_audio_default: false as const,
    })),
    attachAudio: vi.fn(async () => ({ has_audio: true as const })),
  };
});

/** The debounce is the only timer under test: setImmediate (React, fake-indexeddb) keeps running. */
async function withFakeTimers(run: () => Promise<void>): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const search = () => screen.getByRole('search', { name: strings.inbox.searchLabel });
const input = () => within(search()).getByRole('searchbox', { name: strings.inbox.searchLabel });
const list = () => screen.getByLabelText(strings.inbox.listLabel);

/** Mounts the page and waits until the first list and the chips are on screen. */
async function renderReady() {
  const view = render(<InboxPage />);
  await screen.findByRole('searchbox', { name: strings.inbox.searchLabel });
  await screen.findAllByRole('heading');
  await waitFor(() => expect(api.listTags).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(list()).toHaveAttribute('aria-busy', 'false'));
  return view;
}

beforeEach(() => {
  server.notes = [CERTEZA, CULPA];
  server.tags = TAGS;
  held = null;
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('InboxPage search bar and tag chips (C6, D-07)', () => {
  it('renders the search landmark and the chips between the composer and the list', async () => {
    const { container } = await renderReady();
    expect(input()).toHaveAttribute('type', 'search');
    expect(input()).toHaveAttribute('placeholder', strings.inbox.searchPlaceholder);
    const group = screen.getByRole('group', { name: strings.inbox.filterLabel });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Trabalho', 'Ansiedade']);
    const children = Array.from(container.firstElementChild?.children ?? []);
    const position = (selector: string) =>
      children.indexOf(container.querySelector(selector) as Element);
    expect(position('.ed-capture')).toBeLessThan(position('.note-filter'));
    expect(position('.note-filter')).toBeLessThan(position('.note-list'));
    expect(list()).toHaveAttribute('aria-busy', 'false');
  });

  it('sends the query to the server only after the 250 ms debounce, then shows only the matching cards', async () => {
    await renderReady();
    vi.mocked(api.listNotes).mockClear();
    await withFakeTimers(async () => {
      fireEvent.change(input(), { target: { value: 'certeza' } });
      await advance(249);
      expect(api.listNotes).not.toHaveBeenCalled();
      expect(list()).toHaveAttribute('aria-busy', 'false');
      await advance(1);
      expect(api.listNotes).toHaveBeenCalledTimes(1);
      expect(api.listNotes).toHaveBeenCalledWith({ q: 'certeza' });
    });
    await waitFor(() => expect(screen.queryByRole('heading', { name: CULPA.title })).toBeNull());
    expect(screen.getByRole('heading', { name: CERTEZA.title })).toBeInTheDocument();
  });

  it('presses a chip to aria-pressed and filters by tag; Limpar resets the query, the chip and the list', async () => {
    await renderReady();
    vi.mocked(api.listNotes).mockClear();
    await withFakeTimers(async () => {
      fireEvent.change(input(), { target: { value: 'domingo' } });
      const chip = screen.getByRole('button', { name: 'Trabalho' });
      expect(chip).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(1);
      expect(api.listNotes).toHaveBeenCalledWith({ q: 'domingo', tag: 'Trabalho' });
      const clear = screen.getByRole('button', { name: strings.inbox.clearFilter });
      fireEvent.click(clear);
      expect(input()).toHaveValue('');
      expect(chip).toHaveAttribute('aria-pressed', 'false');
      expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull();
      await advance(250);
      expect(api.listNotes).toHaveBeenCalledTimes(2);
      expect(api.listNotes).toHaveBeenLastCalledWith({});
    });
    await screen.findByRole('heading', { name: CULPA.title });
    expect(screen.getByRole('heading', { name: CERTEZA.title })).toBeInTheDocument();
  });

  it('marks the list aria-busy while the search is in flight and keeps the cards until the answer', async () => {
    let release: (notes: Note[]) => void = () => undefined;
    held = new Promise<Note[]>((resolve) => {
      release = resolve;
    });
    await renderReady();
    await withFakeTimers(async () => {
      fireEvent.change(input(), { target: { value: 'certeza' } });
      await advance(250);
      expect(list()).toHaveAttribute('aria-busy', 'true');
      // The previous list stays readable: no blank list while the server searches.
      expect(screen.getByRole('heading', { name: CULPA.title })).toBeInTheDocument();
      await act(async () => {
        release([CERTEZA]);
      });
      expect(list()).toHaveAttribute('aria-busy', 'false');
      expect(screen.queryByRole('heading', { name: CULPA.title })).toBeNull();
      expect(screen.getByRole('heading', { name: CERTEZA.title })).toBeInTheDocument();
    });
  });

  it('shows the "no results" copy only while a filter is active, never as the plain empty state', async () => {
    server.notes = [];
    server.tags = [];
    await renderReady();
    await screen.findByRole('heading', { name: strings.inbox.emptyTitle });
    expect(screen.queryByText(strings.inbox.noResultsTitle)).toBeNull();
    expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull();
    expect(screen.queryByRole('group', { name: strings.inbox.filterLabel })).toBeNull();
    await withFakeTimers(async () => {
      fireEvent.change(input(), { target: { value: 'nada disso' } });
      await advance(250);
    });
    await screen.findByRole('heading', { name: strings.inbox.noResultsTitle });
    expect(screen.getByText(strings.inbox.noResultsBody)).toBeInTheDocument();
    expect(screen.queryByText(strings.inbox.emptyTitle)).toBeNull();
    // With no tags at all, the chips row exists only to carry Limpar while a query is active.
    expect(screen.getByRole('button', { name: strings.inbox.clearFilter })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: strings.inbox.clearFilter }));
    await screen.findByRole('heading', { name: strings.inbox.emptyTitle });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull(),
    );
    expect(screen.queryByText(strings.inbox.noResultsTitle)).toBeNull();
  });

  it('keeps the query in component state only: nothing is persisted and a fresh mount starts empty', async () => {
    const { unmount } = await renderReady();
    await withFakeTimers(async () => {
      fireEvent.change(input(), { target: { value: 'certeza' } });
      await advance(250);
    });
    expect(input()).toHaveValue('certeza');
    expect(localStorage.length).toBe(0);
    unmount();
    render(<InboxPage />);
    await screen.findByRole('searchbox', { name: strings.inbox.searchLabel });
    expect(input()).toHaveValue('');
  });

  it('hides the chips row when the owner has no tags and nothing is typed', async () => {
    server.tags = [];
    await renderReady();
    expect(screen.queryByRole('group', { name: strings.inbox.filterLabel })).toBeNull();
    expect(search()).toBeInTheDocument();
  });
});
