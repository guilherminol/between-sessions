import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { TagEditor } from './TagEditor';
import { TAG_LIMIT, TAG_MAX_CHARS, displayTag, normalizeTag, validateTag } from './tagRules';

const EMOTIONS = [...strings.voice.tags.suggestedEmotions];
const TRIGGERS = [...strings.voice.tags.suggestedTriggers];

describe('displayTag', () => {
  it('capitalizes the first letter UTF-8 safely and collapses whitespace', () => {
    expect(displayTag('término da terapia')).toBe('Término da terapia');
    expect(displayTag('álívio')).toBe('Álívio'); // the accent stays where it is
    expect(displayTag('  trabalho   do   dia ')).toBe('Trabalho do dia');
    expect(displayTag('SONO')).toBe('SONO'); // only the first letter is touched
    expect(displayTag('a')).toBe('A');
    expect(displayTag('   ')).toBe('');
    // Comparisons stay case-insensitive: any casing is the same tag.
    expect(normalizeTag('Término da terapia')).toBe('término da terapia');
  });
});

describe('TagEditor', () => {
  it('renders the two seeded groups and the free input; nothing is required', () => {
    expect(EMOTIONS[0]).toBe('Ansiedade'); // seeds come capitalized (owner's choice)
    expect(TRIGGERS).toEqual([
      'Trabalho',
      'Família',
      'Relacionamento',
      'Sono',
      'Dinheiro',
      'Saúde',
    ]);
    render(<TagEditor selected={[]} onChange={vi.fn()} existingTags={[]} />);
    expect(screen.getByText(strings.voice.tags.emotions)).toBeInTheDocument();
    expect(screen.getByText(strings.voice.tags.triggers)).toBeInTheDocument();
    for (const name of [...EMOTIONS, ...TRIGGERS]) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.getByPlaceholderText(strings.voice.tags.placeholder)).toBeInTheDocument();
  });

  it('toggles chips with aria-pressed and the Remover label', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagEditor selected={[]} onChange={onChange} existingTags={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ansiedade' }));
    expect(onChange).toHaveBeenCalledWith(['Ansiedade']);
    // A tag selected in any casing (older saved data) is matched and shown capitalized.
    rerender(<TagEditor selected={['ansiedade']} onChange={onChange} existingTags={[]} />);
    const chip = screen.getByRole('button', {
      name: strings.voice.tags.remove.replace('{tag}', 'Ansiedade'),
    });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('refuses an 11th tag with the limit copy', async () => {
    const onChange = vi.fn();
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    render(<TagEditor selected={ten} onChange={onChange} existingTags={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ansiedade' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.tags.limitCount);
    expect(TAG_LIMIT).toBe(10);
  });

  it('adds a free tag, rejects blank/too long/duplicate input', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagEditor selected={[]} onChange={onChange} existingTags={[]} />);
    const input = screen.getByPlaceholderText(strings.voice.tags.placeholder);
    await userEvent.type(input, 'certeza{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['Certeza']); // stored capitalized
    expect(input).toHaveValue('');
    // Once selected, the free tag shows as a removable chip in the "mine" group.
    rerender(<TagEditor selected={['Certeza']} onChange={onChange} existingTags={[]} />);
    expect(screen.getByText(strings.voice.tags.mine)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: strings.voice.tags.remove.replace('{tag}', 'Certeza') }),
    ).toHaveAttribute('aria-pressed', 'true');
    await userEvent.type(input, `${'x'.repeat(41)}{Enter}`);
    expect(screen.getByText(strings.voice.tags.limitLength)).toBeInTheDocument();
    expect(TAG_MAX_CHARS).toBe(40);
    expect(validateTag('x'.repeat(40), [])).toBeNull();
    expect(validateTag('   ', [])).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('capitalizes a free tag with accents and never duplicates it in another casing', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagEditor selected={[]} onChange={onChange} existingTags={[]} />);
    const input = screen.getByPlaceholderText(strings.voice.tags.placeholder);
    await userEvent.type(input, '  término   da terapia {Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['Término da terapia']);
    rerender(<TagEditor selected={['Término da terapia']} onChange={onChange} existingTags={[]} />);
    expect(
      screen.getByRole('button', {
        name: strings.voice.tags.remove.replace('{tag}', 'Término da terapia'),
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await userEvent.type(input, 'TÉRMINO DA TERAPIA{Enter}');
    expect(onChange).toHaveBeenCalledTimes(1); // silently kept, no second chip
    expect(input).toHaveValue('');
  });

  it('shows a seed stored lowercase before capitalization once, capitalized', () => {
    render(
      <TagEditor
        selected={[]}
        onChange={vi.fn()}
        existingTags={[{ id: 7, name: 'ansiedade', kind: 'emotion', usage_count: 3 }]}
      />,
    );
    const chips = screen.getAllByRole('button', { name: 'Ansiedade' });
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveAttribute('title', 'Ansiedade');
    expect(screen.queryByRole('button', { name: 'ansiedade' })).toBeNull();
  });

  it('shows the owner tags first in their group and custom ones in their own group', () => {
    render(
      <TagEditor
        selected={[]}
        onChange={vi.fn()}
        existingTags={[
          { id: 1, name: 'medo', kind: 'emotion', usage_count: 4 },
          { id: 2, name: 'Certeza', kind: 'custom', usage_count: 2 },
        ]}
      />,
    );
    const emotionGroup = screen.getByText(strings.voice.tags.emotions).parentElement;
    expect(emotionGroup?.querySelectorAll('.vs-chip')[0]).toHaveTextContent('Medo'); // stored 'medo'
    expect(screen.getByText(strings.voice.tags.mine)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Certeza' })).toHaveAttribute('title', 'Certeza');
  });
});
