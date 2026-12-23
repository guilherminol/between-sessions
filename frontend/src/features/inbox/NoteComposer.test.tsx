import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { NoteComposer } from './NoteComposer';

vi.mock('./api', () => ({
  createNote: vi.fn(async () => ({
    id: 1,
    client_id: '11111111-1111-4111-8111-111111111111',
    title: 't',
    body: 'b',
    occurred_at: '2026-12-23T10:00:00Z',
    status: 'para_levar',
    created_at: '2026-12-23T10:00:00Z',
  })),
}));

vi.mock('./queue', () => ({ enqueue: vi.fn() }));

describe('NoteComposer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the prompt from i18n over the textarea and keeps Salvar nota disabled', () => {
    render(<NoteComposer onSaved={vi.fn()} />);
    expect(screen.getByText(strings.inbox.prompt)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: strings.inbox.save });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.inbox.voice })).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.inbox.voice })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('enables Salvar nota only with non-whitespace text and saves once', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<NoteComposer onSaved={onSaved} />);
    const textarea = screen.getByRole('textbox', { name: strings.inbox.composerLabel });
    const save = screen.getByRole('button', { name: strings.inbox.save });
    await user.type(textarea, '   ');
    expect(save).toBeDisabled();
    await user.type(textarea, 'Uma nota');
    expect(save).toBeEnabled();
    await user.click(save);
    expect(await screen.findByRole('button', { name: strings.inbox.save })).toBeDisabled();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
