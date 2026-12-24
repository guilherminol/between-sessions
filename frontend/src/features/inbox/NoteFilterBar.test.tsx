import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import type { TagWithCount } from './api';

import { NoteFilterBar } from './NoteFilterBar';

/** 14 tags in any order: the bar sorts them by usage and keeps the 12 most used. */
const TAGS: TagWithCount[] = Array.from({ length: 14 }, (_, i) => ({
  id: i + 1,
  name: `tag ${i + 1}`,
  kind: 'custom',
  usage_count: (i * 5) % 14, // 0, 5, 10, 1, 6, 11, 2, 7, 12, 3, 8, 13, 4, 9
}));

function renderBar(over: Partial<Parameters<typeof NoteFilterBar>[0]> = {}) {
  const props = {
    query: '',
    tag: null,
    tags: [] as TagWithCount[],
    onQueryChange: vi.fn(),
    onTagChange: vi.fn(),
    onClear: vi.fn(),
    ...over,
  };
  render(<NoteFilterBar {...props} />);
  return props;
}

const search = () => screen.getByRole('search', { name: strings.inbox.searchLabel });
const input = () => within(search()).getByRole('searchbox', { name: strings.inbox.searchLabel });

describe('NoteFilterBar (C6: search bar + tag chips)', () => {
  it('renders a search landmark holding a labelled <input type="search"> bounded to 200 chars', () => {
    renderBar();
    expect(input()).toHaveAttribute('type', 'search');
    expect(input()).toHaveAttribute('placeholder', strings.inbox.searchPlaceholder);
    expect(input()).toHaveAttribute('maxlength', '200');
  });

  it('shows the query it is given and reports every change upward', () => {
    const { onQueryChange } = renderBar({ query: 'cer' });
    expect(input()).toHaveValue('cer');
    fireEvent.change(input(), { target: { value: 'certeza' } });
    expect(onQueryChange).toHaveBeenCalledWith('certeza');
  });

  it('renders no chips row and no Limpar while there are no tags and nothing is active', () => {
    renderBar();
    expect(screen.queryByRole('group', { name: strings.inbox.filterLabel })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull();
  });

  it('renders the chips most used first, at most 12, capitalized, inside a group named Filtrar por tag', () => {
    renderBar({ tags: TAGS });
    const group = screen.getByRole('group', { name: strings.inbox.filterLabel });
    const chips = within(group).getAllByRole('button');
    // By usage_count desc over the shuffled fixture: 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2.
    expect(chips.map((c) => c.textContent)).toEqual([
      'Tag 12',
      'Tag 9',
      'Tag 6',
      'Tag 3',
      'Tag 14',
      'Tag 11',
      'Tag 8',
      'Tag 5',
      'Tag 2',
      'Tag 13',
      'Tag 10',
      'Tag 7',
    ]);
    expect(within(group).queryByText('Tag 4')).toBeNull(); // 1 use: below the 12-chip cut
    expect(within(group).queryByText('Tag 1')).toBeNull(); // never used
    for (const chip of chips) expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull();
  });

  it('presses the chip of the active tag whatever the casing (aria-pressed) and toggles it off on a second tap', async () => {
    const user = userEvent.setup();
    const { onTagChange } = renderBar({
      tags: [{ id: 2, name: 'trabalho', kind: 'trigger', usage_count: 3 }],
      tag: 'TRABALHO',
    });
    const chip = screen.getByRole('button', { name: 'Trabalho' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip).toHaveClass('chip--on');
    await user.click(chip);
    expect(onTagChange).toHaveBeenCalledWith(null);
  });

  it('reports a tag tap as the pressed chip', async () => {
    const user = userEvent.setup();
    const { onTagChange } = renderBar({
      tags: [{ id: 2, name: 'trabalho', kind: 'trigger', usage_count: 3 }],
    });
    await user.click(screen.getByRole('button', { name: 'Trabalho' }));
    expect(onTagChange).toHaveBeenCalledWith('trabalho');
  });

  it('shows Limpar while a query or a tag is active and hides it again once nothing is', () => {
    renderBar({ query: 'cer' });
    expect(screen.getByRole('button', { name: strings.inbox.clearFilter })).toBeInTheDocument();
    cleanup();
    renderBar({ tag: 'Trabalho', tags: TAGS });
    expect(screen.getByRole('button', { name: strings.inbox.clearFilter })).toBeInTheDocument();
    cleanup();
    renderBar({ tags: TAGS });
    expect(screen.queryByRole('button', { name: strings.inbox.clearFilter })).toBeNull();
  });

  it('Limpar asks the owner to reset both the query and the tag', async () => {
    const user = userEvent.setup();
    const { onClear } = renderBar({ query: 'cer', tag: 'Trabalho', tags: TAGS });
    await user.click(screen.getByRole('button', { name: strings.inbox.clearFilter }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('keeps a bare chips row (Limpar alone, no "filter by tag" group) when there are no tags but a query is active', () => {
    renderBar({ query: 'certeza' });
    expect(screen.queryByRole('group', { name: strings.inbox.filterLabel })).toBeNull();
    const clear = screen.getByRole('button', { name: strings.inbox.clearFilter });
    expect(clear).toHaveClass('chips__clear');
    expect(clear.closest('.chips')).not.toBeNull();
  });
});
