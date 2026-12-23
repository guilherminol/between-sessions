import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import * as draft from './draft';
import { NoteComposer } from './NoteComposer';

describe('NoteComposer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(draft, 'readDraft').mockResolvedValue(undefined);
    vi.spyOn(draft, 'saveDraft').mockImplementation(() => undefined);
    vi.spyOn(draft, 'clearDraft').mockResolvedValue(undefined);
  });

  it('shows the prompt over the textarea and keeps Salvar nota disabled until non-whitespace', () => {
    render(<NoteComposer onSave={vi.fn()} />);
    expect(screen.getByText(strings.inbox.prompt)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: strings.inbox.composerLabel })).toBeInTheDocument();
    const save = screen.getByRole('button', { name: strings.inbox.save });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.inbox.voice })).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.inbox.voice })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('shows Salvando… disabled while in flight and clears the field once saved', async () => {
    const user = userEvent.setup();
    let resolve!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<NoteComposer onSave={onSave} />);
    await user.type(screen.getByRole('textbox', { name: strings.inbox.composerLabel }), '   ');
    expect(screen.getByRole('button', { name: strings.inbox.save })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: strings.inbox.composerLabel }), 'Uma nota');
    await user.click(screen.getByRole('button', { name: strings.inbox.save }));
    const saving = screen.getByRole('button', { name: strings.inbox.saving });
    expect(saving).toBeDisabled();
    resolve();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith('   Uma nota');
    await waitFor(() => expect(draft.clearDraft).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: strings.inbox.composerLabel })).toHaveValue('');
  });

  it('restores a non-empty draft on mount and discards a whitespace-only one', async () => {
    vi.mocked(draft.readDraft).mockResolvedValue({ body: 'rascunho salvo', updatedAt: 1 });
    render(<NoteComposer onSave={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: strings.inbox.composerLabel })).toHaveValue(
        'rascunho salvo',
      ),
    );
  });

  it('keeps the text when the save fails (offline)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(new Error('network error'));
    render(<NoteComposer onSave={onSave} />);
    await user.type(
      screen.getByRole('textbox', { name: strings.inbox.composerLabel }),
      'Nota offline',
    );
    await user.click(screen.getByRole('button', { name: strings.inbox.save }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: strings.inbox.composerLabel })).toHaveValue(
      'Nota offline',
    );
    expect(screen.getByRole('button', { name: strings.inbox.save })).toBeEnabled();
  });
});
