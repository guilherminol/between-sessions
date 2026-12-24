import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { NoteList } from './NoteList';
import type { NoteView } from './useNotes';

const note = (over: Partial<NoteView>): NoteView => ({
  key: 'server-1',
  serverId: 1,
  clientId: '11111111-1111-4111-8111-111111111111',
  title: 'Culpa no domingo',
  body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
  occurredAt: '2026-12-23T22:40:00Z',
  status: 'para_levar',
  source: 'text',
  tags: [],
  sync: 'synced',
  ...over,
});

describe('NoteList', () => {
  it('renders the empty state heading and body', () => {
    render(<NoteList notes={[]} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.getByRole('heading', { name: strings.inbox.emptyTitle })).toBeInTheDocument();
    expect(screen.getByText(strings.inbox.emptyBody)).toBeInTheDocument();
  });

  it('marks the region aria-busy while loading and renders no cards', () => {
    const { container } = render(<NoteList notes={[]} loading error={null} onRetry={vi.fn()} />);
    const region = container.querySelector('.note-list');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText(strings.inbox.emptyTitle)).toBeNull();
  });

  it('shows the network banner with Tentar de novo and keeps the last list on error', () => {
    const onRetry = vi.fn();
    render(<NoteList notes={[note({})]} loading={false} error="network" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(strings.common.errors.network);
    expect(screen.getByRole('button', { name: strings.common.retry })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Culpa no domingo' })).toBeInTheDocument();
  });

  it('renders one card per note with the Para levar chip for synced notes and chips for local ones', () => {
    const notes = [
      note({}),
      note({
        key: 'local-a',
        clientId: '22222222-2222-4222-8222-222222222222',
        sync: 'local',
        title: 'Agora sem internet',
      }),
      note({
        key: 'local-b',
        clientId: '33333333-3333-4333-8333-333333333333',
        sync: 'syncing',
        title: 'Enviando',
      }),
    ];
    render(<NoteList notes={notes} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByText(strings.inbox.chipParaLevar)).toBeInTheDocument();
    expect(screen.getByText(strings.inbox.chipLocal)).toBeInTheDocument();
    expect(screen.getByText(strings.inbox.chipSyncing)).toBeInTheDocument();
  });
});

describe('voice note cards', () => {
  it('shows the voz chip and the tags of a voice note', () => {
    render(
      <NoteList
        notes={[
          note({
            key: 'server-2',
            title: 'Cena de série disparou busca por certeza',
            source: 'voice',
            tags: [
              { id: 1, name: 'certeza', kind: 'custom' },
              { id: 2, name: 'Trabalho', kind: 'trigger' },
            ],
          }),
        ]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );
    const card = screen
      .getByRole('heading', { name: 'Cena de série disparou busca por certeza' })
      .closest('article');
    expect(card).toHaveAttribute('data-source', 'voice');
    expect(card?.querySelector('.tag-voice')).toHaveTextContent(strings.inbox.chipVoice);
    expect(card?.querySelectorAll('.ed-tags .tag-warm')).toHaveLength(2);
    // Stored lowercase before capitalization, shown with a capital first letter.
    expect(card?.querySelectorAll('.ed-tags .tag-warm')[0]).toHaveTextContent('Certeza');
    expect(screen.getByLabelText(strings.voice.card.tagsLabel)).toBeInTheDocument();
  });

  it('shows neither the voz chip nor a tag row on a text note', () => {
    render(<NoteList notes={[note({})]} loading={false} error={null} onRetry={vi.fn()} />);
    expect(document.querySelector('.tag-voice')).toBeNull();
    expect(document.querySelector('.ed-tags')).toBeNull();
  });

  it('shows the voz chip without tags on a voice note with none', () => {
    render(
      <NoteList
        notes={[note({ source: 'voice', tags: [] })]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
      />,
    );
    expect(document.querySelectorAll('.tag-voice')).toHaveLength(1);
    expect(document.querySelector('.ed-tags')).toBeNull();
  });
});

describe('NoteList with a search filter (Phase 3, D-07)', () => {
  it('shows the "no results" copy when the list is empty while a filter is active', () => {
    render(<NoteList notes={[]} loading={false} error={null} onRetry={vi.fn()} filtered />);
    expect(screen.getByRole('heading', { name: strings.inbox.noResultsTitle })).toBeInTheDocument();
    expect(screen.getByText(strings.inbox.noResultsBody)).toBeInTheDocument();
    expect(screen.queryByText(strings.inbox.emptyTitle)).toBeNull();
    expect(screen.queryByText(strings.inbox.emptyBody)).toBeNull();
  });

  it('keeps the Phase 1 empty state when nothing is filtered (AGD-03 boundary)', () => {
    render(<NoteList notes={[]} loading={false} error={null} onRetry={vi.fn()} filtered={false} />);
    expect(screen.getByRole('heading', { name: strings.inbox.emptyTitle })).toBeInTheDocument();
    expect(screen.getByText(strings.inbox.emptyBody)).toBeInTheDocument();
    expect(screen.queryByText(strings.inbox.noResultsTitle)).toBeNull();
    expect(screen.queryByText(strings.inbox.noResultsBody)).toBeNull();
  });

  it('is aria-busy while a search is in flight and keeps the cards on screen', () => {
    render(
      <NoteList
        notes={[note({})]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        filtered
        searching
      />,
    );
    expect(screen.getByLabelText(strings.inbox.listLabel)).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('heading', { name: 'Culpa no domingo' })).toBeInTheDocument();
    expect(screen.queryByText(strings.inbox.noResultsTitle)).toBeNull();
  });

  it('is not aria-busy when no search is in flight', () => {
    render(
      <NoteList notes={[]} loading={false} error={null} onRetry={vi.fn()} searching={false} />,
    );
    expect(screen.getByLabelText(strings.inbox.listLabel)).toHaveAttribute('aria-busy', 'false');
  });

  it('keeps the error banner over any empty copy, filtered or not (Phase 1 rule)', () => {
    render(<NoteList notes={[]} loading={false} error="network" onRetry={vi.fn()} filtered />);
    expect(screen.getByRole('alert')).toHaveTextContent(strings.common.errors.network);
    expect(screen.queryByText(strings.inbox.noResultsTitle)).toBeNull();
    expect(screen.queryByText(strings.inbox.emptyTitle)).toBeNull();
  });
});

describe('Phase 3 wiring (plan 03-05)', () => {
  it('a synced card is one button named after its title that opens the note sheet; a local card is not a button', async () => {
    const onOpenNote = vi.fn();
    render(
      <NoteList
        notes={[note({}), note({ key: 'local-1', serverId: null, sync: 'local' })]}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onOpenNote={onOpenNote}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1); // the synced card; the local card has no server note yet
    expect(buttons[0]).not.toHaveAttribute('aria-expanded'); // the Phase 1 expand toggle is gone
    await userEvent.click(buttons[0] as HTMLElement);
    expect(onOpenNote).toHaveBeenCalledWith(1, buttons[0]);
    expect(screen.getByText(strings.inbox.chipLocal)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
  });

  it('without onOpenNote nothing is a button (cards stay plain)', () => {
    render(<NoteList notes={[note({})]} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
