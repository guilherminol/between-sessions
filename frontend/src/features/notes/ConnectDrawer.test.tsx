import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { type Candidate, candidates, link, type Connection, unlink } from './api';
import { ConnectDrawer, type ConnectDrawerProps } from './ConnectDrawer';

vi.mock('./api', async () => {
  const { mockNotesApi } = await import('./test-helpers');
  return mockNotesApi();
});

const LINKED: Connection = {
  id: 9,
  title: 'Culpa no domingo',
  occurred_at: new Date().toISOString(),
  status: 'citado',
  source: 'text',
};

const SUGGESTIONS: Candidate[] = [
  {
    id: 11,
    title: 'Trabalho e ansiedade',
    occurred_at: new Date().toISOString(),
    source: 'text',
    shared_tags: 2,
    snippet: null,
  },
  {
    id: 12,
    title: 'Certeza antes da decisão',
    occurred_at: new Date().toISOString(),
    source: 'voice',
    shared_tags: 1,
    snippet: null,
  },
  {
    id: 13,
    title: 'Perfeccionismo no trabalho',
    occurred_at: new Date().toISOString(),
    source: 'text',
    shared_tags: 0,
    snippet: '…preciso de certeza absoluta…',
  },
];

function renderDrawer(props: Partial<ConnectDrawerProps> = {}) {
  const onClose = vi.fn();
  const onChange = vi.fn<(list?: Connection[]) => Promise<void>>(async () => undefined);
  const utils = render(
    <ConnectDrawer noteId={7} connections={[]} onClose={onClose} onChange={onChange} {...props} />,
  );
  return { ...utils, onClose, onChange };
}

/** Focus lives inside the drawer and Escape/backdrop close it, never the sheet behind. */
describe('ConnectDrawer', () => {
  beforeEach(() => {
    vi.mocked(candidates).mockResolvedValue([]);
    vi.mocked(link).mockResolvedValue([LINKED]);
    vi.mocked(unlink).mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('is a modal dialog named Conectar com outra nota with a labeled search and the hint', async () => {
    renderDrawer();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName(strings.notes.connectTitle);
    const search = screen.getByRole('searchbox', { name: strings.notes.connectSearchLabel });
    expect(search).toHaveAttribute('placeholder', strings.notes.connectPlaceholder);
    expect(screen.getByText(strings.notes.connectHint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.notes.close })).toBeInTheDocument();
  });

  it('suggests locally on open and again after a debounced search', async () => {
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
    renderDrawer();
    expect(await screen.findByText('Trabalho e ansiedade')).toBeInTheDocument();
    expect(candidates).toHaveBeenCalledTimes(1);
    expect(vi.mocked(candidates).mock.calls[0]).toEqual([7, '']);
    await userEvent.type(screen.getByRole('searchbox'), 'certeza');
    await waitFor(() => expect(candidates).toHaveBeenCalledTimes(2));
    expect(vi.mocked(candidates).mock.calls[1]).toEqual([7, 'certeza']);
  });

  it('lists each candidate with its date and reason: shared tags first, then the excerpt', async () => {
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
    renderDrawer();
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Trabalho e ansiedade');
    expect(items[0]).toHaveTextContent(interpolate(strings.notes.connectOther, { n: 2 }));
    expect(items[1]).toHaveTextContent(strings.notes.connectOne);
    expect(items[2]).toHaveTextContent(strings.notes.connectSnippet);
    expect(items[2]).toHaveTextContent('…preciso de certeza absoluta…');
    expect(
      within(items[0]!).getAllByRole('button', { name: strings.notes.connectAction }),
    ).toHaveLength(1);
  });

  it('shows the excerpt only as text, never as markup', async () => {
    vi.mocked(candidates).mockResolvedValue([
      { ...SUGGESTIONS[2]!, snippet: '<b>certeza</b> & calma' },
    ]);
    renderDrawer();
    expect(await screen.findByText('<b>certeza</b> & calma')).toHaveClass('cand__snippet');
    expect(document.querySelector('.cand__snippet b')).toBeNull();
  });

  it('Conectar links in one tap and asks the owner to refresh both lists', async () => {
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
    const { onChange } = renderDrawer();
    await screen.findByText('Trabalho e ansiedade');
    await userEvent.click(
      within(screen.getByText('Trabalho e ansiedade').closest('li')!).getByRole('button', {
        name: strings.notes.connectAction,
      }),
    );
    expect(link).toHaveBeenCalledWith(7, 11);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('lists already-linked notes with Desvincular, which unlinks and refreshes', async () => {
    const { onChange } = renderDrawer({ connections: [LINKED] });
    const button = await screen.findByRole('button', {
      name: interpolate(strings.notes.unlinkFrom, { title: LINKED.title }),
    });
    expect(screen.getByText(LINKED.title)).toBeInTheDocument();
    await userEvent.click(button);
    expect(unlink).toHaveBeenCalledWith(7, 9);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('opens a linked note when the owner passes onOpenNote', async () => {
    const onOpenNote = vi.fn();
    renderDrawer({ connections: [LINKED], onOpenNote });
    await userEvent.click(await screen.findByRole('button', { name: LINKED.title }));
    expect(onOpenNote).toHaveBeenCalledWith(9);
  });

  it('says Nenhuma candidata. when nothing is suggested', async () => {
    renderDrawer();
    expect(await screen.findByText(strings.notes.connectNone)).toBeInTheDocument();
  });

  it('a failed link shows connectError and keeps the drawer', async () => {
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
    vi.mocked(link).mockRejectedValueOnce(new ApiError(500, 'boom'));
    const { onClose } = renderDrawer();
    await userEvent.click(
      within((await screen.findByText('Trabalho e ansiedade')).closest('li')!).getByRole('button', {
        name: strings.notes.connectAction,
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.connectError);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a failed unlink shows unlinkError', async () => {
    vi.mocked(unlink).mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderDrawer({ connections: [LINKED] });
    await userEvent.click(
      await screen.findByRole('button', {
        name: interpolate(strings.notes.unlinkFrom, { title: LINKED.title }),
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.unlinkError);
  });

  it('a failed suggestion load shows connectError', async () => {
    vi.mocked(candidates).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderDrawer();
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.connectError);
  });

  it('moves focus in, traps Tab, and returns focus to the opener on close', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Conectar';
    document.body.appendChild(opener);
    opener.focus();
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
    const { unmount } = renderDrawer();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled])',
    );
    focusables[focusables.length - 1]?.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(focusables[0]);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    unmount();
    expect(document.activeElement).toBe(opener);
    document.body.removeChild(opener);
  });

  it('closes on Escape and on the backdrop; the key never reaches the document (the sheet behind)', async () => {
    const documentEscape = vi.fn();
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') documentEscape();
    };
    document.addEventListener('keydown', listener);
    const { onClose } = renderDrawer();
    await screen.findByText(strings.notes.connectNone);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(documentEscape).not.toHaveBeenCalled();
    const backdrop = document.querySelector('.vs-backdrop');
    expect(backdrop).not.toBeNull();
    await userEvent.click(backdrop as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
    document.removeEventListener('keydown', listener);
  });
});
