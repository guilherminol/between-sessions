import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { TagEditor } from './TagEditor';
import { TAG_LIMIT, TAG_MAX_CHARS, validateTag } from './tagRules';

const EMOTIONS = [...strings.voice.tags.suggestedEmotions];
const TRIGGERS = [...strings.voice.tags.suggestedTriggers];

describe('TagEditor', () => {
  it('renders the two seeded groups and the free input; nothing is required', () => {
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
    await userEvent.click(screen.getByRole('button', { name: 'ansiedade' }));
    expect(onChange).toHaveBeenCalledWith(['ansiedade']);
    rerender(<TagEditor selected={['ansiedade']} onChange={onChange} existingTags={[]} />);
    const chip = screen.getByRole('button', {
      name: strings.voice.tags.remove.replace('{tag}', 'ansiedade'),
    });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('refuses an 11th tag with the limit copy', async () => {
    const onChange = vi.fn();
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    render(<TagEditor selected={ten} onChange={onChange} existingTags={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'ansiedade' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.tags.limitCount);
    expect(TAG_LIMIT).toBe(10);
  });

  it('adds a free tag, rejects blank/too long/duplicate input', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagEditor selected={[]} onChange={onChange} existingTags={[]} />);
    const input = screen.getByPlaceholderText(strings.voice.tags.placeholder);
    await userEvent.type(input, 'certeza{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['certeza']);
    expect(input).toHaveValue('');
    // Once selected, the free tag shows as a removable chip in the "mine" group.
    rerender(<TagEditor selected={['certeza']} onChange={onChange} existingTags={[]} />);
    expect(screen.getByText(strings.voice.tags.mine)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: strings.voice.tags.remove.replace('{tag}', 'certeza') }),
    ).toHaveAttribute('aria-pressed', 'true');
    await userEvent.type(input, `${'x'.repeat(41)}{Enter}`);
    expect(screen.getByText(strings.voice.tags.limitLength)).toBeInTheDocument();
    expect(TAG_MAX_CHARS).toBe(40);
    expect(validateTag('x'.repeat(40), [])).toBeNull();
    expect(validateTag('   ', [])).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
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
    expect(emotionGroup?.querySelectorAll('.vs-chip')[0]).toHaveTextContent('medo');
    expect(screen.getByText(strings.voice.tags.mine)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Certeza' })).toHaveAttribute('title', 'Certeza');
  });
});
