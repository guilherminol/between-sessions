import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ThemesResult } from '@/features/ai/api';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { type SessionNote } from './api';
import { ThemeGroups } from './ThemeGroups';
import { isPartition } from './themes';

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

const items: SessionNote[] = [
  note({ id: 12 }),
  note({ id: 13, title: 'Ansiedade antes da reunião', source: 'voice' }),
  note({ id: 14, title: 'Cansaço na sexta' }),
  note({
    id: 11,
    title: 'Cena de série disparou busca por certeza',
    status: 'rola',
    appointment_id: 6,
  }),
];

/** The agenda above as the backend partitions it (plan 04-01: every item exactly once). */
const GROUPS: ThemesResult['groups'] = [
  { title: 'Trabalho e a necessidade de certeza', note_ids: [13, 12, 14] },
  { title: 'Descanso e culpa', note_ids: [11] },
];

function renderGroups(groups: ThemesResult['groups'] = GROUPS, notes: SessionNote[] = items) {
  const onOpenNote = vi.fn();
  const utils = render(
    <ThemeGroups groups={groups} items={notes} rolledFrom={6} onOpenNote={onOpenNote} />,
  );
  return { ...utils, onOpenNote };
}

const region = (title: string): HTMLElement => screen.getByRole('region', { name: title });

describe('ThemeGroups', () => {
  it('renders one region per theme, named by it, with the serif title and the count (3 notas / 1 nota)', () => {
    renderGroups();
    const trabalho = region('Trabalho e a necessidade de certeza');
    const descanso = region('Descanso e culpa');
    expect(trabalho).toHaveClass('theme-group');
    const title = within(trabalho).getByRole('heading', { level: 4 });
    expect(title).toHaveClass('theme-group__title');
    expect(title).toHaveTextContent('Trabalho e a necessidade de certeza');
    expect(within(trabalho).getByText(interpolate(copy.themeCountOther, { n: 3 }))).toHaveClass(
      'theme-group__count',
    );
    // an agenda with one item in a group reads "1 nota"
    expect(
      within(descanso).getByText(interpolate(copy.themeCountOne, { n: 1 })),
    ).toBeInTheDocument();
  });

  it('renders every agenda id exactly once across the groups, in the order the groups give', () => {
    renderGroups();
    const cards = screen.getAllByRole('button').filter((b) => b.classList.contains('agenda-item'));
    expect(cards.map((b) => b.querySelector('.ed-title')?.textContent)).toEqual([
      'Ansiedade antes da reunião',
      'Culpa no domingo',
      'Cansaço na sexta',
      'Cena de série disparou busca por certeza',
    ]);
    expect(new Set(cards).size).toBe(items.length);
  });

  it('uses the same item buttons as the chronological list: the card is the button, its content is the name, onOpenNote(id)', async () => {
    const { onOpenNote } = renderGroups();
    const card = within(region('Descanso e culpa')).getByRole('button', {
      name: /Cena de série/,
    });
    expect(card).toHaveClass('ed-note', 'agenda-item');
    expect(card).not.toHaveAttribute('aria-label');
    expect(within(card).getByText(interpolate(copy.rolledFrom, { n: 6 }))).toBeInTheDocument();
    await userEvent.click(card);
    expect(onOpenNote).toHaveBeenCalledWith(11);
    await userEvent.click(
      within(region('Trabalho e a necessidade de certeza')).getAllByRole(
        'button',
      )[1] as HTMLElement,
    );
    expect(onOpenNote).toHaveBeenCalledWith(12);
  });

  it.each([
    [
      'an item shown twice',
      [
        { title: 'Trabalho', note_ids: [13, 12, 14, 12] },
        { title: 'Descanso', note_ids: [11] },
      ],
    ],
    [
      'an item left out',
      [
        { title: 'Trabalho', note_ids: [13, 12] },
        { title: 'Descanso', note_ids: [11] },
      ],
    ],
    [
      'an id that is not on the agenda',
      [
        { title: 'Trabalho', note_ids: [13, 12, 14, 99] },
        { title: 'Descanso', note_ids: [11] },
      ],
    ],
  ])(
    'renders nothing for a partition with %s (AIS-04: a wrong grouping is never shown)',
    (_, groups) => {
      const { container } = renderGroups(groups as ThemesResult['groups']);
      expect(container.querySelector('.theme-group')).toBeNull();
      expect(screen.queryByRole('region')).toBeNull();
    },
  );
});

describe('isPartition', () => {
  const ids = [12, 13, 14, 11];

  it('is true when every id appears exactly once, whatever the order and the number of groups', () => {
    expect(isPartition(GROUPS, ids)).toBe(true);
    expect(isPartition([{ title: 'Tudo', note_ids: [11, 14, 13, 12] }], ids)).toBe(true);
    expect(isPartition([], [])).toBe(true);
  });

  it('is false when an item is missing, repeated or foreign to the agenda', () => {
    expect(isPartition([{ title: 'A', note_ids: [12, 13, 14] }], ids)).toBe(false);
    expect(
      isPartition(
        [
          { title: 'A', note_ids: [12, 13] },
          { title: 'B', note_ids: [13, 14, 11] },
        ],
        ids,
      ),
    ).toBe(false);
    expect(isPartition([{ title: 'A', note_ids: [12, 13, 14, 11, 99] }], ids)).toBe(false);
    expect(isPartition([{ title: 'A', note_ids: [12] }], [])).toBe(false);
  });
});
