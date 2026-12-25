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

  // --- Phase 4 polish: the same card for ✦ Reescrever, and the original-kept copy ---------------

  it('in rewrite mode it is the region Texto reescrito with its own label and the original-kept hint', () => {
    renderPreview({ mode: 'rewrite', keepsOriginal: true });
    const region = screen.getByRole('region', { name: n.aiRewriteTitle });
    expect(region).toHaveTextContent(n.aiPreviewBadge);
    expect(screen.queryByRole('region', { name: n.aiPreviewTitle })).toBeNull();
    expect(screen.getByRole('textbox', { name: n.aiRewriteLabel })).toHaveValue(ORGANIZED);
    expect(screen.queryByRole('textbox', { name: n.aiPreviewLabel })).toBeNull();
    expect(screen.getByText(n.aiRewriteHint)).toBeInTheDocument();
    expect(screen.queryByText(n.aiRewriteHintVoice)).toBeNull();
    expect(screen.getByRole('button', { name: n.aiAccept })).toBeEnabled();
    expect(screen.getByRole('button', { name: n.aiDiscard })).toBeEnabled();
  });

  it('in rewrite mode on a voice note the hint says the raw transcript never changes', () => {
    renderPreview({ mode: 'rewrite', keepsOriginal: false });
    expect(screen.getByRole('region', { name: n.aiRewriteTitle })).toBeInTheDocument();
    expect(screen.getByText(n.aiRewriteHintVoice)).toBeInTheDocument();
    expect(screen.queryByText(n.aiRewriteHint)).toBeNull();
  });

  it('in organize mode on a typed note the hint says the original is kept', () => {
    renderPreview({ keepsOriginal: true });
    expect(screen.getByRole('region', { name: n.aiPreviewTitle })).toBeInTheDocument();
    expect(screen.getByText(n.aiPreviewHintOriginal)).toBeInTheDocument();
    expect(screen.queryByText(n.aiPreviewHint)).toBeNull();
  });

  it('in organize mode on a voice note the hint stays the raw-transcript one (default)', () => {
    renderPreview();
    expect(screen.getByText(n.aiPreviewHint)).toBeInTheDocument();
    expect(screen.queryByText(n.aiPreviewHintOriginal)).toBeNull();
  });

  it('the hint mentions Texto original so the patient knows where the first version went', () => {
    renderPreview({ mode: 'rewrite', keepsOriginal: true });
    expect(n.aiRewriteHint).toContain(n.barOriginal);
    expect(n.aiPreviewHintOriginal).toContain(n.barOriginal);
    expect(n.aiRewriteHint).toMatch(/primeira pessoa|mais clara/);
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
