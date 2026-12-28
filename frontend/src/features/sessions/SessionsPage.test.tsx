import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { type AgendaRead, type AppointmentRead, getAgenda, getTimeline } from './api';
import { PostSessionFlow } from './PostSessionFlow';
import { SessionsPage } from './SessionsPage';
import { SESSIONS_VIEW_KEY } from './viewPreference';

vi.mock('./PostSessionFlow', () => ({
  PostSessionFlow: vi.fn(({ agenda, onClose, onSaved }) => (
    <div role="dialog" aria-label="flow">
      <p>flow for session {agenda.number}</p>
      <button type="button" onClick={onClose}>
        close
      </button>
      <button type="button" onClick={() => onSaved({ ...session, number: agenda.number })}>
        saved
      </button>
    </div>
  )),
}));
vi.mock('@/features/notes/NoteSheet', () => ({
  NoteSheet: vi.fn(({ noteId, onClose, onDeleted }) => (
    <div role="dialog" aria-label="sheet">
      note {noteId}
      <button type="button" onClick={onClose}>
        back
      </button>
      <button type="button" onClick={() => onDeleted(noteId)}>
        deleted
      </button>
    </div>
  )),
}));
vi.mock('@/features/inbox/api', () => ({ listTags: vi.fn(async () => []) }));
// Phase 5: the share sheet's step 2 previews on entry — the client is mocked like the sessions one
vi.mock('@/features/share/api', () => ({
  previewShare: vi.fn(async () => ({
    title: 'Resumo para a sessão',
    subtitle: 'Resumo pré-sessão · 26 de dez.',
    label: '',
    intro: '',
    notes: [
      { title: 'Culpa no domingo', body: 'Depois de uma semana…', date: '23 de dez.', tags: [] },
    ],
    commitments: [],
    text: 'Resumo para a sessão',
  })),
  createShare: vi.fn(),
  revokeShare: vi.fn(),
  synthesizeOpening: vi.fn(),
}));
vi.mock('./api', () => ({
  getAgenda: vi.fn(),
  setNextDate: vi.fn(),
  setCommitmentDone: vi.fn(),
  getTimeline: vi.fn(),
  editSession: vi.fn(),
  searchNotes: vi.fn(),
}));

const copy = strings.sessions;

const session: AppointmentRead = {
  id: 7,
  number: 7,
  held_on: '2026-12-24T00:00:00.000Z',
  resonated: null,
  mood: null,
  triage: { citado: 0, rola: 0, nao_rolar: 0 },
  commitments: [],
  notes: [],
};

const agenda: AgendaRead = {
  number: 7,
  next_appointment_on: '2027-01-07',
  commitments: [],
  items: [
    {
      id: 12,
      client_id: '11111111-1111-4111-8111-111111111111',
      title: 'Culpa no domingo',
      body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
      occurred_at: '2026-12-23T22:40:00Z',
      status: 'para_levar',
      source: 'text',
      raw_transcript: null,
      tags: [],
      has_audio: false,
      created_at: '2026-12-23T22:40:00Z',
      appointment_id: null,
    },
  ],
  rolled_from: 6,
};

function radio(name: string): HTMLElement {
  return screen.getByRole('radio', { name });
}

describe('SessionsPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getAgenda).mockReset();
    vi.mocked(getTimeline).mockReset();
    vi.mocked(getAgenda).mockResolvedValue(agenda);
    vi.mocked(getTimeline).mockResolvedValue({ sessions: [], notes_since: [], last_held_on: null });
  });

  it('renders the Sessões title and the segmented view with Pauta checked by default', async () => {
    render(<SessionsPage />);
    expect(screen.getByRole('heading', { level: 2, name: copy.title })).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: copy.viewLabel });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual([copy.viewAgenda, copy.viewTimeline]);
    expect(radio(copy.viewAgenda)).toHaveAttribute('aria-checked', 'true');
    expect(radio(copy.viewAgenda)).toHaveAttribute('tabindex', '0');
    expect(radio(copy.viewTimeline)).toHaveAttribute('aria-checked', 'false');
    expect(radio(copy.viewTimeline)).toHaveAttribute('tabindex', '-1');
    expect(await screen.findByRole('heading', { name: 'Sessão #7' })).toBeInTheDocument();
    expect(screen.queryByRole('search')).toBeNull();
  });

  it('arrow keys move focus AND check the neighbouring view; the timeline renders the search', async () => {
    const user = userEvent.setup();
    render(<SessionsPage />);
    radio(copy.viewAgenda).focus();
    await user.keyboard('{ArrowRight}');
    expect(radio(copy.viewTimeline)).toHaveFocus();
    expect(radio(copy.viewTimeline)).toHaveAttribute('aria-checked', 'true');
    expect(radio(copy.viewTimeline)).toHaveAttribute('tabindex', '0');
    expect(radio(copy.viewAgenda)).toHaveAttribute('tabindex', '-1');
    expect(await screen.findByRole('search', { name: copy.searchLabel })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sessão #7' })).toBeNull();
    // wraps around like a native radio group (APG); Home and End go to the ends
    await user.keyboard('{ArrowDown}');
    expect(radio(copy.viewAgenda)).toHaveFocus();
    expect(radio(copy.viewAgenda)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{End}');
    expect(radio(copy.viewTimeline)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Home}');
    expect(radio(copy.viewAgenda)).toHaveAttribute('aria-checked', 'true');
  });

  it('switches by click and keeps the chosen view in sessionStorage across re-mounts', async () => {
    const first = render(<SessionsPage />);
    await userEvent.click(radio(copy.viewTimeline));
    expect(await screen.findByRole('search', { name: copy.searchLabel })).toBeInTheDocument();
    expect(sessionStorage.getItem(SESSIONS_VIEW_KEY)).toBe('timeline');
    first.unmount();

    render(<SessionsPage />);
    expect(radio(copy.viewTimeline)).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('search', { name: copy.searchLabel })).toBeInTheDocument();
    expect(getAgenda).toHaveBeenCalledTimes(1); // the agenda was never mounted again
  });

  it('falls back to Pauta when the stored view is unknown', () => {
    sessionStorage.setItem(SESSIONS_VIEW_KEY, 'something-else');
    render(<SessionsPage />);
    expect(radio(copy.viewAgenda)).toHaveAttribute('aria-checked', 'true');
  });

  it('forwards onOpenNote from an agenda item and tolerates the default no-op', async () => {
    const onOpenNote = vi.fn();
    const first = render(<SessionsPage onOpenNote={onOpenNote} />);
    await userEvent.click(await screen.findByRole('button', { name: /Culpa no domingo/ }));
    expect(onOpenNote).toHaveBeenCalledWith(12);
    first.unmount();

    render(<SessionsPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Culpa no domingo/ })); // no throw
  });

  it('Fechar sessão opens the post-session flow with the agenda; onSaved closes it and refetches the view', async () => {
    render(<SessionsPage />);
    await userEvent.click(await screen.findByRole('button', { name: copy.closeSession }));
    const flow = await screen.findByRole('dialog', { name: 'flow' });
    expect(flow).toHaveTextContent('flow for session 7');
    // React 19 calls a function component with (props, undefined): read the props directly
    expect(vi.mocked(PostSessionFlow).mock.calls[0]?.[0]).toMatchObject({
      agenda,
      onClose: expect.any(Function),
      onSaved: expect.any(Function),
    });
    expect(getAgenda).toHaveBeenCalledTimes(1);
    await userEvent.click(within(flow).getByRole('button', { name: 'saved' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'flow' })).toBeNull());
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'Sessão #7' })).toBeInTheDocument();
  });

  it('closing the flow from Voltar closes it without a refetch; onCloseSession overrides the built-in flow', async () => {
    const first = render(<SessionsPage />);
    await userEvent.click(await screen.findByRole('button', { name: copy.closeSession }));
    const flow = await screen.findByRole('dialog', { name: 'flow' });
    await userEvent.click(within(flow).getByRole('button', { name: 'close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'flow' })).toBeNull());
    expect(getAgenda).toHaveBeenCalledTimes(1);
    first.unmount();

    const onCloseSession = vi.fn();
    render(<SessionsPage onCloseSession={onCloseSession} />);
    await userEvent.click(await screen.findByRole('button', { name: copy.closeSession }));
    expect(onCloseSession).toHaveBeenCalledWith(agenda);
    expect(screen.queryByRole('dialog', { name: 'flow' })).toBeNull();
  });

  it('without onOpenNote the page mounts its own note sheet; Voltar closes it, a deletion closes it and refetches', async () => {
    render(<SessionsPage />);
    await screen.findByRole('button', { name: /Culpa no domingo/ });
    expect(getAgenda).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: /Culpa no domingo/ }));
    const sheet = screen.getByRole('dialog', { name: 'sheet' });
    expect(sheet).toHaveTextContent('note 12');
    await userEvent.click(within(sheet).getByRole('button', { name: 'back' }));
    expect(screen.queryByRole('dialog', { name: 'sheet' })).toBeNull();
    expect(getAgenda).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: /Culpa no domingo/ }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'sheet' })).getByRole('button', {
        name: 'deleted',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'sheet' })).toBeNull());
    expect(getAgenda).toHaveBeenCalledTimes(2);
  });

  it('renders the note sheet slot under the active view and refetches when refreshKey changes', async () => {
    const { rerender } = render(
      <SessionsPage refreshKey={0} noteSheet={<div role="dialog" aria-label="sheet" />} />,
    );
    await screen.findByRole('dialog', { name: 'sheet' });
    await screen.findByRole('heading', { name: 'Sessão #7' });
    expect(getAgenda).toHaveBeenCalledTimes(1);
    rerender(<SessionsPage refreshKey={1} noteSheet={<div role="dialog" aria-label="sheet" />} />);
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2));
  });

  describe('Compartilhar seleção → the share sheet (Phase 5, C1 / C2)', () => {
    const share = strings.share;
    const entry = (): HTMLElement => screen.getByRole('button', { name: share.entry });

    /** Opens the Pauta, taps the entry and answers the sheet (the page's agenda + the sheet's own read). */
    async function openSheet(): Promise<HTMLElement> {
      render(<SessionsPage />);
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(entry());
      const dialog = await screen.findByRole('dialog', { name: share.sheetTitle });
      await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ });
      return dialog;
    }

    it('mounts a full-screen modal dialog named by its title, with the pill and the two-step stepper', async () => {
      const dialog = await openSheet();
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveClass('ns');
      expect(within(dialog).getByText(share.privatePill)).toHaveClass('pill');
      const steps = within(dialog).getByRole('list', {
        name: `${share.steps.select} · ${share.steps.preview}`,
      });
      const items = within(steps).getAllByRole('listitem');
      expect(items.map((li) => li.textContent)).toEqual([share.steps.select, share.steps.preview]);
      expect(items[0]).toHaveAttribute('aria-current', 'step');
      expect(items[1]).not.toHaveAttribute('aria-current');
      // the sheet reads the agenda itself (D-01: the current agenda on top, nothing checked)
      expect(getAgenda).toHaveBeenCalledTimes(2);
      expect(within(dialog).queryByRole('button', { name: share.entry })).toBeNull();
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

    it('‹ Voltar on step 1 closes the sheet and returns focus to the entry; the Pauta is untouched', async () => {
      await openSheet();
      await userEvent.click(screen.getByRole('button', { name: share.back }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(entry()).toHaveFocus();
      expect(screen.getByRole('heading', { name: 'Sessão #7' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: copy.closeSession })).toBeInTheDocument();
      expect(getAgenda).toHaveBeenCalledTimes(2);
    });

    it('Escape on step 1 closes the sheet', async () => {
      const user = userEvent.setup();
      render(<SessionsPage />);
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await user.click(entry());
      await screen.findByRole('dialog', { name: share.sheetTitle });
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('Tab wraps inside the open sheet', async () => {
      const user = userEvent.setup();
      const dialog = await openSheet();
      const back = within(dialog).getByRole('button', { name: share.back });
      const search = within(dialog).getByRole('searchbox', { name: share.searchLabel });
      search.focus();
      await user.tab();
      expect(back).toHaveFocus();
      await user.tab({ shift: true });
      expect(search).toHaveFocus();
    });

    it('Ver prévia needs one note; it moves the stepper to step 2, Voltar goes back one step, Escape too, and only step 1 closes', async () => {
      const user = userEvent.setup();
      const dialog = await openSheet();
      const next = within(dialog).getByRole('button', { name: share.toPreview });
      expect(next).toBeDisabled();
      await user.click(within(dialog).getByRole('checkbox', { name: /Culpa no domingo/ }));
      await user.click(next);
      const step2 = await screen.findByRole('dialog', { name: share.previewTitle });
      expect(screen.queryByRole('dialog', { name: share.sheetTitle })).toBeNull();
      const items = within(step2).getAllByRole('listitem');
      expect(items[1]).toHaveAttribute('aria-current', 'step');
      expect(items[0]).not.toHaveAttribute('aria-current');
      await user.click(within(step2).getByRole('button', { name: share.back }));
      const back1 = await screen.findByRole('dialog', { name: share.sheetTitle });
      expect(within(back1).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step');
      await user.click(within(back1).getByRole('button', { name: share.toPreview }));
      await screen.findByRole('dialog', { name: share.previewTitle });
      await user.keyboard('{Escape}');
      await screen.findByRole('dialog', { name: share.sheetTitle });
      expect(screen.queryByRole('dialog', { name: share.previewTitle })).toBeNull();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
  });
});
