import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import * as shareApi from './api';
import type { ShareCreated } from './api';
import * as shareText from './shareText';
import { ShareLinkBox } from './ShareLinkBox';

const copy = strings.share;

/** An instant on the device's local clock, so the formatted line reads the same in every TZ. */
const localIso = (day: number, hour: number, minute: number): string =>
  new Date(2026, 11, day, hour, minute).toISOString();

/** `POST /api/shares` 201: a 24 h link, created at 22:41 on the 26th. */
const CREATED: ShareCreated = {
  id: 5,
  url: 'http://localhost:8080/s/k9x2Q7vLm3RtY8uJc4ZnB1wEx5aHq0P_6iNdD',
  mode: 'hours24',
  created_at: localIso(26, 22, 41),
  expires_at: localIso(27, 22, 41),
  label: '',
  note_count: 2,
};

const SINGLE: ShareCreated = {
  ...CREATED,
  id: 6,
  mode: 'single_use',
  expires_at: null,
};

const revokeShare = () => vi.mocked(shareApi.revokeShare);
const copyToClipboard = () => vi.mocked(shareText.copyToClipboard);
const region = (): HTMLElement => screen.getByRole('region', { name: copy.linkRegion });
const confirm = (): HTMLElement => screen.getByRole('alertdialog', { name: copy.revokeTitle });

/** Renders the box as step 2 does: the owner holds the copied flag and flips it through a rerender. */
function renderBox(created: ShareCreated = CREATED) {
  const onRevoked = vi.fn();
  const onCopied = vi.fn();
  const props = { created, onRevoked, onCopied };
  const utils = render(<ShareLinkBox {...props} copied={false} />);
  const setCopied = (value: boolean) => utils.rerender(<ShareLinkBox {...props} copied={value} />);
  return { ...utils, onRevoked, onCopied, setCopied };
}

describe('ShareLinkBox (C7 / C8)', () => {
  beforeEach(() => {
    vi.spyOn(shareApi, 'revokeShare').mockResolvedValue(undefined);
    vi.spyOn(shareText, 'copyToClipboard').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is a region named Link temporário: the active head, the expiry line from expires_at, the url in <code>, the WhatsApp meta and Copiar; Revogar link sits outside the region', () => {
    renderBox();
    const box = region();
    expect(box).toHaveClass('linkbox');
    expect(within(box).getByText(copy.linkActive)).toHaveClass('linkbox__title');
    expect(within(box).getByText('expira em 27 de dez. 22:41')).toHaveClass('linkbox__expiry');
    const code = within(box).getByText(/^http:\/\/localhost:8080\/s\//);
    expect(code.tagName).toBe('CODE');
    expect(code).toHaveTextContent(CREATED.url);
    expect(within(box).getByRole('status')).toHaveTextContent(copy.linkMeta);
    expect(within(box).getByRole('button', { name: copy.copy })).toHaveClass('btn--primary');
    // a 24 h link stores no read count
    expect(box.textContent).not.toMatch(/leitura/);
    const revoke = screen.getByRole('button', { name: copy.revoke });
    expect(revoke).toHaveClass('ns__text-btn--danger');
    expect(box.contains(revoke)).toBe(false);
    expect(revoke.closest('.sh__revoke-row')).not.toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(revokeShare()).not.toHaveBeenCalled();
  });

  it('a 1 leitura link reads expira após 1 leitura', () => {
    renderBox(SINGLE);
    expect(within(region()).getByText(copy.expiresAfterRead)).toBeInTheDocument();
    expect(screen.queryByText(/expira em/)).toBeNull();
  });

  it('Copiar copies the url in one tap and reports onCopied; while the flag is on the button reads ✓ Copiado and the line ✓ Link copiado! Cole no WhatsApp ou no e-mail.', async () => {
    const { onCopied, setCopied } = renderBox();
    const box = region();
    await userEvent.click(within(box).getByRole('button', { name: copy.copy }));
    expect(copyToClipboard()).toHaveBeenCalledTimes(1);
    expect(copyToClipboard()).toHaveBeenCalledWith(CREATED.url);
    expect(onCopied).toHaveBeenCalledTimes(1);
    expect(within(box).getByRole('button', { name: copy.copy })).toBeInTheDocument();
    setCopied(true);
    expect(within(box).getByRole('button', { name: copy.copied })).toHaveClass('is-copied');
    expect(within(box).getByRole('status')).toHaveTextContent(
      '✓ Link copiado! Cole no WhatsApp ou no e-mail.',
    );
    expect(within(box).queryByRole('alert')).toBeNull();
    setCopied(false);
    expect(within(box).getByRole('button', { name: copy.copy })).toBeInTheDocument();
    expect(within(box).getByRole('status')).toHaveTextContent(copy.linkMeta);
  });

  it('a failed copy keeps Copiar, reports nothing copied and shows status.copyError as role=alert', async () => {
    copyToClipboard().mockResolvedValue(false);
    const { onCopied } = renderBox();
    const box = region();
    await userEvent.click(within(box).getByRole('button', { name: copy.copy }));
    expect(await within(box).findByRole('alert')).toHaveTextContent(copy.status.copyError);
    expect(within(box).getByRole('button', { name: copy.copy })).toBeInTheDocument();
    expect(within(box).getByRole('status')).toHaveTextContent(copy.linkMeta);
    expect(onCopied).not.toHaveBeenCalled();
    // the next successful copy clears the error and reports the copy
    copyToClipboard().mockResolvedValue(true);
    await userEvent.click(within(box).getByRole('button', { name: copy.copy }));
    await waitFor(() => expect(onCopied).toHaveBeenCalledTimes(1));
    expect(within(box).queryByRole('alert')).toBeNull();
  });

  it('Revogar link opens the inline alertdialog Revogar este link? outside the region with Cancelar focused; Cancelar and Escape close it without a call and focus returns to Revogar link', async () => {
    renderBox();
    const box = region();
    await userEvent.click(screen.getByRole('button', { name: copy.revoke }));
    const dialog = confirm();
    expect(box.contains(dialog)).toBe(false);
    expect(dialog).toHaveAccessibleDescription(copy.revokeBody);
    const cancel = within(dialog).getByRole('button', { name: strings.common.cancel });
    expect(cancel).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: copy.revokeConfirm })).toHaveClass(
      'btn--danger',
    );
    expect(within(box).getByRole('button', { name: copy.copy })).toBeEnabled(); // the box stays usable
    await userEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('button', { name: copy.revoke })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: copy.revoke }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('button', { name: copy.revoke })).toHaveFocus();
    expect(revokeShare()).not.toHaveBeenCalled();
  });

  it('confirming revokes through revokeShare(id); both buttons are disabled in flight (a double tap is one call) and onRevoked reports the answer', async () => {
    let answer!: () => void;
    revokeShare().mockReturnValue(
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
    );
    const { onRevoked } = renderBox();
    await userEvent.click(screen.getByRole('button', { name: copy.revoke }));
    const dialog = confirm();
    const confirmButton = within(dialog).getByRole('button', { name: copy.revokeConfirm });
    await userEvent.dblClick(confirmButton);
    expect(revokeShare()).toHaveBeenCalledTimes(1);
    expect(revokeShare()).toHaveBeenCalledWith(5);
    expect(dialog).toHaveAttribute('aria-busy', 'true');
    expect(within(confirm()).getByRole('button', { name: strings.common.cancel })).toBeDisabled();
    expect(within(confirm()).getByRole('button', { name: copy.revokeConfirm })).toBeDisabled();
    expect(onRevoked).not.toHaveBeenCalled();
    await act(async () => {
      answer();
    });
    await waitFor(() => expect(onRevoked).toHaveBeenCalledTimes(1));
  });

  it('a failed revoke keeps the box visible with status.revokeError in role=alert; trying twice stays calm, and a later revoke still goes through', async () => {
    revokeShare().mockRejectedValue(new Error('network error'));
    const { onRevoked } = renderBox();
    await userEvent.click(screen.getByRole('button', { name: copy.revoke }));
    let dialog = confirm();
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: copy.revokeConfirm }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(copy.status.revokeError);
    expect(dialog).toHaveAccessibleDescription(`${copy.revokeBody} ${copy.status.revokeError}`);
    expect(region()).toBeInTheDocument();
    expect(onRevoked).not.toHaveBeenCalled();
    await userEvent.click(within(confirm()).getByRole('button', { name: copy.revokeConfirm }));
    expect(await within(confirm()).findByRole('alert')).toHaveTextContent(copy.status.revokeError);
    expect(within(confirm()).getAllByRole('alert')).toHaveLength(1);
    expect(revokeShare()).toHaveBeenCalledTimes(2);
    expect(region()).toBeInTheDocument();
    await userEvent.click(within(confirm()).getByRole('button', { name: strings.common.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('button', { name: copy.revoke })).toHaveFocus();
    revokeShare().mockResolvedValue(undefined);
    await userEvent.click(screen.getByRole('button', { name: copy.revoke }));
    dialog = confirm();
    await userEvent.click(within(dialog).getByRole('button', { name: copy.revokeConfirm }));
    await waitFor(() => expect(onRevoked).toHaveBeenCalledTimes(1));
    expect(revokeShare()).toHaveBeenCalledTimes(3);
  });
});
