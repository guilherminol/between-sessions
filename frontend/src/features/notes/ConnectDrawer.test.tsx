import { render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { type Candidate, candidates, link, type Connection, unlink } from './api';
import { ConnectDrawer, type ConnectDrawerProps } from './ConnectDrawer';

vi.mock('./api', async () => {
  const { mockNotesApi } = await import('./test-helpers');
  return mockNotesApi();
});

/** `GET /api/ai/status` in the drawer tests: consent already given, Groq with ZDR. */
const AI_GIVEN: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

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
    <ConnectDrawer
      noteId={7}
      connections={[]}
      onClose={onClose}
      onChange={onChange}
      given={null}
      {...props}
    />,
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

/** Phase 4 (plan 04-03, C7): `✦ Sugerir conexões` — the LLM over the local candidates, on demand. */
describe('ConnectDrawer · ✦ Sugerir conexões (C7)', () => {
  const SUGGESTED = [
    { note_id: 11, reason: 'As duas notas falam sobre o mesmo medo de errar.' },
    { note_id: 12, reason: 'A mesma busca por certeza aparece nas duas.' },
  ];

  beforeEach(() => {
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(AI_GIVEN);
    vi.spyOn(aiApi, 'suggestConnections').mockResolvedValue({
      ok: true,
      value: { suggestions: SUGGESTED },
    });
    vi.mocked(candidates).mockResolvedValue(SUGGESTIONS);
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  function renderAiDrawer(props: Partial<ConnectDrawerProps> = {}) {
    const onClose = vi.fn();
    const onChange = vi.fn<(list?: Connection[]) => Promise<void>>(async () => undefined);
    render(
      <>
        <ConnectDrawer
          noteId={7}
          connections={[]}
          onClose={onClose}
          onChange={onChange}
          given={null}
          {...props}
        />
        <ConsentGate />
      </>,
    );
    return { onClose, onChange };
  }

  it('sits above the search and does nothing on open', async () => {
    renderAiDrawer();
    const dialog = await screen.findByRole('dialog', { name: strings.notes.connectTitle });
    const button = within(dialog).getByRole('button', { name: strings.notes.aiConnect });
    expect(button).toBeEnabled();
    const search = within(dialog).getByRole('searchbox', {
      name: strings.notes.connectSearchLabel,
    });
    expect(button.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aiApi.suggestConnections).not.toHaveBeenCalled();
    expect(screen.queryByRole('list', { name: strings.notes.aiSuggestions })).toBeNull();
  });

  it('disabled with the consentRequired hint once consent was declined', async () => {
    renderAiDrawer({ given: false });
    const button = await screen.findByRole('button', { name: strings.notes.aiConnect });
    expect(button).toBeDisabled();
    expect(screen.getByText(strings.ai.status.consentRequired)).toHaveAttribute('role', 'alert');
    await userEvent.click(button);
    expect(aiApi.suggestConnections).not.toHaveBeenCalled();
  });

  it('a tap asks consent, calls suggestConnections(7) and lists the suggestions with the italic reason and Conectar', async () => {
    let release!: (value: Awaited<ReturnType<typeof aiApi.suggestConnections>>) => void;
    vi.mocked(aiApi.suggestConnections).mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    renderAiDrawer();
    const button = await screen.findByRole('button', { name: strings.notes.aiConnect });
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    expect(button).toHaveTextContent(strings.notes.aiConnecting);
    expect(button).toBeDisabled();
    expect(aiApi.getAiStatus).toHaveBeenCalledTimes(1);
    release({ ok: true, value: { suggestions: SUGGESTED } });
    await waitFor(() => expect(aiApi.suggestConnections).toHaveBeenCalledWith(7));
    const list = await screen.findByRole('list', { name: strings.notes.aiSuggestions });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Trabalho e ansiedade')).toHaveClass('sug__title');
    expect(within(items[0]!).getByText(SUGGESTED[0]!.reason)).toHaveClass('sug__reason');
    expect(screen.getByText(strings.notes.aiSuggestionsAbout)).toBeInTheDocument();
    expect(button).not.toHaveAttribute('aria-busy');
  });

  it('Conectar links in one tap through the Phase 3 route, the item moves to the linked list and leaves the suggestions', async () => {
    // The sheet reloads both lists after a link: the harness answers onChange with the linked note.
    const onChange = vi.fn<(list?: Connection[]) => Promise<void>>(async () => undefined);
    function Harness() {
      const [connections, setConnections] = useState<Connection[]>([]);
      return (
        <ConnectDrawer
          noteId={7}
          connections={connections}
          onClose={vi.fn()}
          given={null}
          onChange={async () => {
            await onChange();
            setConnections([{ ...LINKED, id: 11, title: 'Trabalho e ansiedade' }]);
          }}
        />
      );
    }
    render(
      <>
        <Harness />
        <ConsentGate />
      </>,
    );
    await userEvent.click(await screen.findByRole('button', { name: strings.notes.aiConnect }));
    const list = await screen.findByRole('list', { name: strings.notes.aiSuggestions });
    await userEvent.click(
      within(list).getAllByRole('button', { name: strings.notes.connectAction })[0]!,
    );
    await waitFor(() => expect(link).toHaveBeenCalledWith(7, 11));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    // Now linked (the Phase 3 route answered the linked list), no longer suggested.
    await waitFor(() =>
      expect(
        screen.getByRole('list', { name: strings.notes.connectionsSection }),
      ).toHaveTextContent('Trabalho e ansiedade'),
    );
    expect(
      within(list).queryAllByRole('button', { name: strings.notes.connectAction }),
    ).toHaveLength(1);
  });

  it('says everything the AI found is already connected', async () => {
    vi.mocked(aiApi.suggestConnections).mockResolvedValue({
      ok: true,
      value: { suggestions: [{ note_id: 9, reason: 'já conectada' }] },
    });
    renderAiDrawer({ connections: [LINKED] });
    await userEvent.click(await screen.findByRole('button', { name: strings.notes.aiConnect }));
    expect(await screen.findByText(strings.notes.aiSuggestionsNone)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: strings.notes.aiSuggestions })).toBeNull();
  });

  it('crisis shows the CVV block in place of the suggestions; refused and error show their copy', async () => {
    vi.mocked(aiApi.suggestConnections)
      .mockResolvedValueOnce({ ok: false, reason: 'crisis' })
      .mockResolvedValueOnce({ ok: false, reason: 'refused' })
      .mockResolvedValueOnce({ ok: false, reason: 'error' });
    renderAiDrawer();
    const button = await screen.findByRole('button', { name: strings.notes.aiConnect });
    await userEvent.click(button);
    expect(await screen.findByRole('region', { name: strings.ai.crisis.title })).toHaveTextContent(
      '188',
    );
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.refused),
    );
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.error),
    );
    // The local candidates stay below in every case.
    expect(await screen.findByText('Trabalho e ansiedade')).toBeInTheDocument();
  });
});
