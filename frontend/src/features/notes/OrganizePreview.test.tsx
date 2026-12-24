import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { OrganizePreview, type OrganizePreviewProps } from './OrganizePreview';

const n = strings.notes;
const ORGANIZED = 'Percebi que penso tanto antes de agir que travo.';

function renderPreview(props: Partial<OrganizePreviewProps> = {}) {
  const onAccept = vi.fn<(body: string) => Promise<void>>(async () => undefined);
  const onClose = vi.fn();
  render(<OrganizePreview initial={ORGANIZED} onAccept={onAccept} onClose={onClose} {...props} />);
  return { onAccept, onClose };
}

describe('OrganizePreview (C4)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('is a region named Texto organizado with the badge, an editable serif textarea, the hint and both actions', () => {
    renderPreview();
    const region = screen.getByRole('region', { name: n.aiPreviewTitle });
    expect(region).toHaveTextContent(n.aiPreviewBadge);
    const textarea = screen.getByRole('textbox', { name: n.aiPreviewLabel });
    expect(textarea).toHaveValue(ORGANIZED);
    expect(textarea).toHaveClass('ai-card__input');
    expect(screen.getByText(n.aiPreviewHint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: n.aiDiscard })).toBeEnabled();
    expect(screen.getByRole('button', { name: n.aiAccept })).toBeEnabled();
  });

  it('Descartar closes without touching the note', async () => {
    const { onAccept, onClose } = renderPreview();
    await userEvent.click(screen.getByRole('button', { name: n.aiDiscard }));
    expect(onClose).toHaveBeenCalledWith('discarded');
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('Aceitar hands the edited draft to the sheet and closes as accepted', async () => {
    const { onAccept, onClose } = renderPreview();
    const textarea = screen.getByRole('textbox', { name: n.aiPreviewLabel });
    await userEvent.type(textarea, ' Editado.');
    await userEvent.click(screen.getByRole('button', { name: n.aiAccept }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(`${ORGANIZED} Editado.`));
    await waitFor(() => expect(onClose).toHaveBeenCalledWith('accepted'));
  });

  it('a failed accept keeps the preview open with the save error and the draft intact', async () => {
    const onAccept = vi.fn<(body: string) => Promise<void>>(async () => {
      throw new Error('offline');
    });
    const onClose = vi.fn();
    render(<OrganizePreview initial={ORGANIZED} onAccept={onAccept} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: n.aiAccept }));
    expect(await screen.findByRole('alert')).toHaveTextContent(n.saveError);
    expect(screen.getByRole('textbox', { name: n.aiPreviewLabel })).toHaveValue(ORGANIZED);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the actions are disabled while the accept request is in flight', async () => {
    let release!: () => void;
    const onAccept = vi.fn<(body: string) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(<OrganizePreview initial={ORGANIZED} onAccept={onAccept} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: n.aiAccept }));
    await waitFor(() => expect(screen.getByRole('button', { name: n.saving })).toBeDisabled());
    expect(screen.getByRole('button', { name: n.aiDiscard })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: n.aiAccept })).toBeEnabled());
  });
});
