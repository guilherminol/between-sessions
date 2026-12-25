import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { OriginalDrawer, type OriginalDrawerProps } from './OriginalDrawer';
import { verbatim } from './test-helpers';

const n = strings.notes;
const ORIGINAL = '  tipo fiquei   travada na reunião ';

function renderDrawer(props: Partial<OriginalDrawerProps> = {}) {
  const onClose = vi.fn();
  const onRestore = vi.fn<() => Promise<void>>(async () => undefined);
  render(<OriginalDrawer original={ORIGINAL} onClose={onClose} onRestore={onRestore} {...props} />);
  return { onClose, onRestore };
}

describe('OriginalDrawer (Phase 4 polish)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('is a modal dialog named Texto original: the immutable text read-only in the Texto bruto block, the hint and Restaurar original', () => {
    renderDrawer();
    const drawer = screen.getByRole('dialog', { name: n.originalTitle });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(within(drawer).getByText(verbatim(ORIGINAL))).toBeInTheDocument();
    expect(within(drawer).getByText(n.originalHeading)).toBeInTheDocument();
    expect(within(drawer).getByText(n.originalHint)).toBeInTheDocument();
    expect(within(drawer).queryByRole('textbox')).toBeNull(); // never edited here, like Texto bruto
    expect(drawer.querySelector('.vs-raw.ns-raw')).not.toBeNull(); // the same block as Texto bruto
    const restore = within(drawer).getByRole('button', { name: n.originalRestore });
    expect(restore).toBeEnabled();
    expect(restore).toHaveClass('ns__original-btn'); // 44 px target (the e2e measures it)
    expect(within(drawer).getByRole('button', { name: n.close })).toBeEnabled();
    expect(n.originalHeading).toContain('imutável');
  });

  it('Restaurar original awaits the sheet with both actions disabled, then closes the drawer', async () => {
    let release!: () => void;
    const onRestore = vi.fn<() => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const onClose = vi.fn();
    render(<OriginalDrawer original={ORIGINAL} onClose={onClose} onRestore={onRestore} />);
    await userEvent.click(screen.getByRole('button', { name: n.originalRestore }));
    expect(onRestore).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: n.saving })).toBeDisabled());
    expect(screen.getByRole('button', { name: n.close })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('a failed restore shows the save error, keeps the drawer open and lets the patient try again', async () => {
    const onRestore = vi.fn<() => Promise<void>>(async () => {
      throw new Error('offline');
    });
    const onClose = vi.fn();
    render(<OriginalDrawer original={ORIGINAL} onClose={onClose} onRestore={onRestore} />);
    await userEvent.click(screen.getByRole('button', { name: n.originalRestore }));
    expect(await screen.findByRole('alert')).toHaveTextContent(n.saveError);
    expect(screen.getByRole('dialog', { name: n.originalTitle })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(verbatim(ORIGINAL))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: n.originalRestore })).toBeEnabled();
    expect(screen.getByRole('button', { name: n.close })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
