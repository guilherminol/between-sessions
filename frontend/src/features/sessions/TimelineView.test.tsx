import { useCallback, useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { formatDayMonthLong } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { type TagWithCount } from '@/features/voice/api';

import {
  type AppointmentRead,
  type SessionNote,
  type TimelineRead,
  editSession,
  getTimeline,
  searchNotes,
  setCommitmentDone,
} from './api';
import { SessionCard } from './SessionCard';
import { TimelineView } from './TimelineView';

vi.mock('./api', () => ({
  getAgenda: vi.fn(),
  setNextDate: vi.fn(),
  setCommitmentDone: vi.fn(),
  getTimeline: vi.fn(),
  editSession: vi.fn(),
  searchNotes: vi.fn(),
}));
vi.mock('@/features/voice/api', () => ({ listTags: vi.fn() }));

const copy = strings.sessions;

function note(overrides: Partial<SessionNote> = {}): SessionNote {
  return {
    id: 12,
    client_id: '11111111-1111-4111-8111-111111111111',
    title: 'Culpa no domingo',
    body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
    occurred_at: '2026-12-23T22:40:00Z',
    status: 'para_levar',
    source: 'text',
    raw_transcript: null,
    tags: [],
    has_audio: false,
    created_at: '2026-12-23T22:40:00Z',
    appointment_id: null,
    ...overrides,
  };
}

const session: AppointmentRead = {
  id: 6,
  number: 6,
  // 15:42Z is the 23rd in every zone from UTC-11 to UTC+8: the card date does not depend on the machine TZ
  held_on: '2026-12-23T15:42:00Z',
  resonated: 'Percebi que penso tanto antes de agir.',
  mood: 'pensativo',
  triage: { citado: 3, rola: 1, nao_rolar: 2 },
  commitments: [{ id: 3, text: 'Caminhar 3 vezes', done: false }],
  notes: [
    { id: 11, title: 'Cena de série disparou busca por certeza', status: 'citado' },
    { id: 10, title: 'Reunião com o chefe', status: 'rola' },
  ],
};

const timeline: TimelineRead = {
  sessions: [session],
  notes_since: [note(), note({ id: 13, title: 'Ansiedade antes da reunião', source: 'voice' })],
  last_held_on: '2026-12-23T15:42:00Z',
};

const tags: TagWithCount[] = Array.from({ length: 13 }, (_, i) => ({
  id: i + 1,
  name: i % 2 === 0 ? `tag ${i + 1}` : `Tag ${i + 1}`,
  kind: 'custom',
  usage_count: 13 - i, // most used first
}));
tags[0] = { id: 1, name: 'trabalho', kind: 'trigger', usage_count: 20 };

function renderView(props: Partial<React.ComponentProps<typeof TimelineView>> = {}) {
  const onOpenNote = vi.fn();
  const utils = render(<TimelineView onOpenNote={onOpenNote} {...props} />);
  return { ...utils, onOpenNote };
}

/** Settles the pending promises of a render under fake timers. */
async function flush(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function typeQuery(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.type(screen.getByRole('searchbox', { name: copy.searchLabel }), text);
}

describe('TimelineView', () => {
  beforeEach(() => {
    vi.mocked(getTimeline).mockReset();
    vi.mocked(searchNotes).mockReset();
    vi.mocked(setCommitmentDone).mockReset();
    vi.mocked(editSession).mockReset();
    vi.mocked(getTimeline).mockResolvedValue(timeline);
    vi.mocked(searchNotes).mockResolvedValue([]);
    vi.mocked(setCommitmentDone).mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the search bar, the tag chips (max 12, most used first), the notes since and the sessions', async () => {
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue(tags);
    renderView();
    expect(await screen.findByRole('heading', { name: 'Sessão #6' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: interpolate(copy.sinceTitle, {
          date: formatDayMonthLong(timeline.last_held_on ?? ''),
        }),
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: copy.previousTitle })).toBeInTheDocument();
    const search = screen.getByRole('search', { name: copy.searchLabel });
    expect(within(search).getByRole('searchbox')).toHaveAttribute(
      'placeholder',
      copy.searchPlaceholder,
    );
    const chips = within(screen.getByRole('group', { name: copy.filterLabel })).getAllByRole(
      'button',
    );
    expect(chips).toHaveLength(12); // 13 tags, 12 chips
    expect(chips[0]).toHaveTextContent('Trabalho'); // stored lowercase, shown capitalized
    expect(chips[0]).toHaveAttribute('aria-pressed', 'false');
    expect(chips[1]).toHaveTextContent('Tag 2');
    expect(screen.queryByRole('button', { name: copy.clearFilter })).toBeNull();
    const cards = screen.getAllByRole('button').filter((b) => b.classList.contains('agenda-item'));
    expect(cards.map((c) => c.querySelector('.ed-title')?.textContent)).toEqual([
      'Culpa no domingo',
      'Ansiedade antes da reunião',
    ]);
    expect(screen.getByText('3 citados · 1 rola · 2 não rolar')).toBeInTheDocument();
  });

  it('debounces the search by 250 ms and replaces the notes since with the results', async () => {
    // Only the timers are faked; promises settle through `flush()` (no waitFor under fake timers)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    vi.mocked(searchNotes).mockResolvedValue([
      note({ id: 11, title: 'Cena de série', status: 'citado' }),
    ]);
    renderView();
    await flush();
    expect(screen.getByRole('heading', { name: 'Sessão #6' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: copy.searchLabel }), {
      target: { value: 'certeza' },
    });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(searchNotes).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    await flush();
    expect(searchNotes).toHaveBeenCalledTimes(1);
    expect(searchNotes).toHaveBeenCalledWith({ q: 'certeza', tag: null });
    expect(screen.getByText('Cena de série')).toBeInTheDocument();
    expect(screen.queryByText('Culpa no domingo')).toBeNull();
    expect(screen.getByText('Sessão #6')).toBeInTheDocument(); // sessions stay
  });

  it('filters by tag on chip press and resets with Limpar', async () => {
    const user = userEvent.setup();
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue(tags);
    vi.mocked(searchNotes).mockResolvedValue([note({ id: 11, title: 'Cena de série' })]);
    renderView();
    const chip = await screen.findByRole('button', { name: 'Trabalho' });
    expect(screen.queryByRole('button', { name: copy.clearFilter })).toBeNull();
    await user.click(chip);
    await waitFor(() => expect(searchNotes).toHaveBeenCalledWith({ q: '', tag: 'Trabalho' }));
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await screen.findByText('Cena de série');
    await user.click(screen.getByRole('button', { name: copy.clearFilter }));
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await screen.findByText('Culpa no domingo'); // back to the notes since
    expect(screen.queryByRole('button', { name: copy.clearFilter })).toBeNull();
    expect(searchNotes).toHaveBeenCalledTimes(1); // clearing shows notes_since without a request
  });

  it('keeps the search box and the chip filter working together', async () => {
    const user = userEvent.setup();
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue(tags);
    vi.mocked(searchNotes).mockResolvedValue([]);
    renderView();
    await user.click(await screen.findByRole('button', { name: 'Trabalho' }));
    await waitFor(() => expect(searchNotes).toHaveBeenCalledWith({ q: '', tag: 'Trabalho' }));
    await typeQuery(user, 'certeza');
    await waitFor(() =>
      expect(searchNotes).toHaveBeenCalledWith({ q: 'certeza', tag: 'Trabalho' }),
    );
    expect(await screen.findByRole('heading', { name: copy.emptyTitle })).toBeInTheDocument();
    expect(screen.getByText(copy.emptyBody)).toBeInTheDocument();
  });

  it('shows the load error with Tentar de novo when the timeline fails to load', async () => {
    vi.mocked(getTimeline).mockRejectedValueOnce(new Error('network error'));
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    renderView();
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    await userEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByRole('heading', { name: 'Sessão #6' })).toBeInTheDocument();
    expect(getTimeline).toHaveBeenCalledTimes(2);
  });

  it('shows the load error and keeps the previous cards when a search fails', async () => {
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    vi.mocked(searchNotes).mockRejectedValue(new Error('network error'));
    renderView();
    await screen.findByText('Culpa no domingo');
    await typeQuery(userEvent.setup(), 'certeza');
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    expect(screen.getByText('Culpa no domingo')).toBeInTheDocument();
  });

  it('renders only the "Desde" section (undated) when there are no sessions yet', async () => {
    vi.mocked(getTimeline).mockResolvedValue({
      sessions: [],
      notes_since: [note()],
      last_held_on: null,
    });
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    renderView();
    expect(
      await screen.findByRole('heading', { name: copy.sinceTitleUndated }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: copy.previousTitle })).toBeNull();
  });

  it('refetches when reloadKey changes', async () => {
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    const { rerender } = renderView({ reloadKey: 0 });
    await screen.findByRole('heading', { name: 'Sessão #6' });
    expect(getTimeline).toHaveBeenCalledTimes(1);
    rerender(<TimelineView onOpenNote={vi.fn()} reloadKey={1} />);
    await waitFor(() => expect(getTimeline).toHaveBeenCalledTimes(2));
  });

  it('opens a note from the since list and from a session card through onOpenNote', async () => {
    const { listTags } = await import('@/features/voice/api');
    vi.mocked(listTags).mockResolvedValue([]);
    const { onOpenNote } = renderView();
    await userEvent.click(await screen.findByRole('button', { name: /Culpa no domingo/ }));
    expect(onOpenNote).toHaveBeenCalledWith(12);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cena de série disparou busca por certeza' }),
    );
    expect(onOpenNote).toHaveBeenCalledWith(11);
  });
});

describe('SessionCard', () => {
  beforeEach(() => {
    vi.mocked(setCommitmentDone).mockReset();
    vi.mocked(editSession).mockReset();
    vi.mocked(setCommitmentDone).mockResolvedValue(undefined);
  });

  /** The card reports changes through `onChanged`; like the timeline, the harness feeds them back. */
  const onChanged = vi.fn();
  const onOpenNote = vi.fn();
  function Harness({ initial }: { initial: AppointmentRead }) {
    const [value, setValue] = useState(initial);
    const changed = useCallback((next: AppointmentRead) => {
      onChanged(next);
      setValue(next);
    }, []);
    return <SessionCard session={value} onOpenNote={onOpenNote} onChanged={changed} />;
  }

  function renderCard(sessionOverrides: Partial<AppointmentRead> = {}) {
    render(<Harness initial={{ ...session, ...sessionOverrides }} />);
    return { onOpenNote, onChanged };
  }

  it('shows the number, the PT-BR date with the mood, the triage summary and what resonated', () => {
    renderCard();
    const card = screen.getByRole('article', { name: 'Sessão #6' });
    expect(within(card).getByText(`23 de dezembro · ${copy.mood.pensativo}`)).toBeInTheDocument();
    expect(screen.getByText('3 citados · 1 rola · 2 não rolar')).toBeInTheDocument();
    expect(screen.getByText(session.resonated ?? '')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.edit })).toBeInTheDocument();
  });

  it('shows the date alone when no mood was recorded and no text when nothing resonated', () => {
    renderCard({ mood: null, resonated: null });
    expect(screen.getByText('23 de dezembro')).toBeInTheDocument();
    expect(screen.queryByText('Pensativo')).toBeNull();
  });

  it('lists the triaged notes by title as buttons that open the note', async () => {
    const { onOpenNote } = renderCard();
    const list = screen.getByRole('list', { name: copy.notesLabel });
    const items = within(list).getAllByRole('button');
    expect(items.map((b) => b.textContent)).toEqual([
      'Cena de série disparou busca por certeza',
      'Reunião com o chefe',
    ]);
    await userEvent.click(items[1] as HTMLElement);
    expect(onOpenNote).toHaveBeenCalledWith(10);
  });

  it('toggles a commitment through setCommitmentDone, optimistically', async () => {
    renderCard();
    const group = screen.getByRole('group', { name: copy.commitmentsLabel });
    const box = within(group).getByRole('checkbox', { name: 'Caminhar 3 vezes' });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(setCommitmentDone).toHaveBeenCalledWith(3, true);
    await waitFor(() => expect(box).toBeChecked());
  });

  it('reverts the commitment and shows the load error when the toggle fails', async () => {
    vi.mocked(setCommitmentDone).mockRejectedValue(new Error('network error'));
    renderCard();
    const group = screen.getByRole('group', { name: copy.commitmentsLabel });
    const box = within(group).getByRole('checkbox', { name: 'Caminhar 3 vezes' });
    await userEvent.click(box);
    await waitFor(() => expect(setCommitmentDone).toHaveBeenCalledWith(3, true));
    await waitFor(() => expect(box).not.toBeChecked());
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull(); // nothing to reload here
  });

  it('edits O que ficou ressoando: Editar → textarea → Salvar through editSession → text', async () => {
    const user = userEvent.setup();
    vi.mocked(editSession).mockResolvedValue({ ...session, resonated: 'Novo texto' });
    const { onChanged } = renderCard();
    await user.click(screen.getByRole('button', { name: copy.edit }));
    const textarea = screen.getByRole('textbox', { name: copy.resonatedLabel });
    expect(textarea).toHaveValue('Percebi que penso tanto antes de agir.');
    await user.clear(textarea);
    await user.type(textarea, 'Novo texto');
    await user.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(editSession).toHaveBeenCalledWith(6, { resonated: 'Novo texto' }));
    expect(await screen.findByText('Novo texto')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ resonated: 'Novo texto' }));
  });

  it('keeps the textarea and shows the load error when the save fails; Cancelar returns to text', async () => {
    const user = userEvent.setup();
    vi.mocked(editSession).mockRejectedValue(new Error('network error'));
    renderCard();
    await user.click(screen.getByRole('button', { name: copy.edit }));
    const textarea = screen.getByRole('textbox', { name: copy.resonatedLabel });
    await user.type(textarea, ' mais');
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    expect(screen.getByRole('textbox', { name: copy.resonatedLabel })).toHaveValue(
      'Percebi que penso tanto antes de agir. mais',
    );
    await user.click(screen.getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('Percebi que penso tanto antes de agir.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
