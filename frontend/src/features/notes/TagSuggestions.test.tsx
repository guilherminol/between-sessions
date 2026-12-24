import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { TagSuggestions, type TagSuggestionsProps } from './TagSuggestions';

const n = strings.notes;

function renderSuggestions(props: Partial<TagSuggestionsProps> = {}) {
  const onAdd = vi.fn();
  const onDismiss = vi.fn();
  render(
    <TagSuggestions
      suggestions={['Ansiedade', 'trabalho', 'família']}
      selected={['Ansiedade']}
      onAdd={onAdd}
      onDismiss={onDismiss}
      {...props}
    />,
  );
  return { onAdd, onDismiss };
}

describe('TagSuggestions (C5)', () => {
  it('renders one ghost chip per suggestion that is not on the note yet, the hint and Dispensar', () => {
    renderSuggestions();
    const group = screen.getByRole('group', { name: n.aiTagsHint });
    expect(group).toHaveClass('ai-sug');
    expect(
      within(group).queryByRole('button', { name: interpolate(n.aiAddTag, { tag: 'Ansiedade' }) }),
    ).toBeNull();
    const trabalho = within(group).getByRole('button', {
      name: interpolate(n.aiAddTag, { tag: 'Trabalho' }),
    });
    expect(trabalho).toHaveClass('vs-chip', 'vs-chip--ghost');
    expect(
      within(group).getByRole('button', { name: interpolate(n.aiAddTag, { tag: 'Família' }) }),
    ).toBeVisible();
    expect(within(group).getByRole('button', { name: n.aiDismiss })).toBeEnabled();
  });

  it('a tap on a ghost chip adds the tag capitalized; Dispensar clears without a request', async () => {
    const { onAdd, onDismiss } = renderSuggestions();
    await userEvent.click(
      screen.getByRole('button', { name: interpolate(n.aiAddTag, { tag: 'Trabalho' }) }),
    );
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith('Trabalho');
    await userEvent.click(screen.getByRole('button', { name: n.aiDismiss }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('says every suggestion is already on the note instead of offering chips', () => {
    renderSuggestions({ selected: ['Ansiedade', 'Trabalho', 'Família'] });
    expect(screen.getByText(n.aiTagsNone)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Adicionar tag/ })).toBeNull();
  });

  it('renders nothing without suggestions', () => {
    renderSuggestions({ suggestions: [] });
    expect(screen.queryByRole('group', { name: n.aiTagsHint })).toBeNull();
  });
});
