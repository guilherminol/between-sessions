import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { formatAppointmentDate } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import {
  type AgendaRead,
  type SessionNote,
  getAgenda,
  setCommitmentDone,
  setNextDate,
} from './api';
import { AgendaView } from './AgendaView';

vi.mock('./api', () => ({
  getAgenda: vi.fn(),
  setCommitmentDone: vi.fn(),
  setNextDate: vi.fn(),
}));

const copy = strings.sessions;

function note(overrides: Partial<SessionNote> = {}): SessionNote {
  return {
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
    ...overrides,
  };
}

const agenda: AgendaRead = {
  number: 7,
  next_appointment_on: '2027-01-07',
  commitments: [
    { id: 3, text: 'Caminhar 3 vezes', done: false },
    { id: 4, text: 'Dormir antes das 23h', done: true },
  ],
  // `para_levar` first (date desc), then the item that rolled from session 6
  items: [
    note({ id: 12 }),
    note({
      id: 13,
      title: 'Ansiedade antes da reunião',
      occurred_at: '2026-12-22T10:00:00Z',
      source: 'voice',
    }),
    note({ id: 14, title: 'Cansaço na sexta', occurred_at: '2026-12-20T10:00:00Z' }),
    note({
      id: 11,
      title: 'Cena de série disparou busca por certeza',
      status: 'rola',
      appointment_id: 6,
      occurred_at: '2026-12-18T10:00:00Z',
    }),
  ],
  rolled_from: 6,
};

function renderView(props: Partial<React.ComponentProps<typeof AgendaView>> = {}) {
  const onOpenNote = vi.fn();
  const onCloseSession = vi.fn();
  const utils = render(
    <AgendaView onOpenNote={onOpenNote} onCloseSession={onCloseSession} {...props} />,
  );
  return { ...utils, onOpenNote, onCloseSession };
}

function item(title: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(title) });
}

describe('AgendaView', () => {
  beforeEach(() => {
    vi.mocked(getAgenda).mockReset();
    vi.mocked(setCommitmentDone).mockReset();
    vi.mocked(setNextDate).mockReset();
    vi.mocked(getAgenda).mockResolvedValue(agenda);
    vi.mocked(setCommitmentDone).mockResolvedValue(undefined);
  });

  it('shows the session number, the next appointment date and the Para levar items, rolled ones last', async () => {
    renderView();
    expect(await screen.findByRole('heading', { name: 'Sessão #7' })).toBeInTheDocument();
    expect(
      screen.getByText(
        interpolate(copy.nextAppointment, { date: formatAppointmentDate('2027-01-07') }),
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
    // the three para_levar items come before the one that rolled from session 6
    const items = screen.getAllByRole('button').filter((b) => b.classList.contains('agenda-item'));
    expect(items.map((b) => b.querySelector('.ed-title')?.textContent)).toEqual([
      'Culpa no domingo',
      'Ansiedade antes da reunião',
      'Cansaço na sexta',
      'Cena de série disparou busca por certeza',
    ]);
    expect(within(items[3] as HTMLElement).getByText('Rolou da #6')).toBeInTheDocument();
    expect(screen.getAllByText(strings.inbox.chipParaLevar)).toHaveLength(3);
    expect(within(items[1] as HTMLElement).getByText(strings.inbox.chipVoice)).toBeInTheDocument();
    expect(screen.getByText(copy.itemsHint)).toBeInTheDocument();
  });

  it('marks the region busy while the agenda loads and renders nothing else', () => {
    vi.mocked(getAgenda).mockReturnValue(new Promise(() => undefined));
    const { container } = renderView();
    const region = container.querySelector('.agenda');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('heading', { name: /Sessão #/ })).toBeNull();
  });

  it('shows the load error with Tentar de novo and reloads on retry', async () => {
    vi.mocked(getAgenda).mockRejectedValueOnce(new Error('network error'));
    renderView();
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    await userEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByRole('heading', { name: 'Sessão #7' })).toBeInTheDocument();
    expect(getAgenda).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('edits the next date: Editar shows a date input, Salvar data saves and Cancelar closes', async () => {
    vi.mocked(setNextDate).mockResolvedValue({ next_appointment_on: '2027-01-14' });
    renderView();
    await screen.findByRole('heading', { name: 'Sessão #7' });
    await userEvent.click(screen.getByRole('button', { name: copy.editDate }));
    const input = screen.getByLabelText(copy.nextAppointmentLabel);
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveValue('2027-01-07');
    fireEvent.change(input, { target: { value: '2027-01-14' } });
    await userEvent.click(screen.getByRole('button', { name: copy.saveDate }));
    await waitFor(() => expect(setNextDate).toHaveBeenCalledWith('2027-01-14'));
    expect(
      await screen.findByText(
        interpolate(copy.nextAppointment, { date: formatAppointmentDate('2027-01-14') }),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.nextAppointmentLabel)).toBeNull();
    // Cancelar leaves the edit mode without a call
    await userEvent.click(screen.getByRole('button', { name: copy.editDate }));
    await userEvent.click(screen.getByRole('button', { name: copy.cancelDate }));
    expect(screen.queryByLabelText(copy.nextAppointmentLabel)).toBeNull();
    expect(setNextDate).toHaveBeenCalledTimes(1);
  });

  it('shows an undated appointment as "a definir" and lets the date be cleared', async () => {
    vi.mocked(getAgenda).mockResolvedValue({ ...agenda, next_appointment_on: null });
    vi.mocked(setNextDate).mockResolvedValue({ next_appointment_on: null });
    renderView();
    await screen.findByText(copy.nextAppointmentUndated);
    await userEvent.click(screen.getByRole('button', { name: copy.editDate }));
    expect(screen.getByLabelText(copy.nextAppointmentLabel)).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: copy.saveDate }));
    await waitFor(() => expect(setNextDate).toHaveBeenCalledWith(null));
    await screen.findByText(copy.nextAppointmentUndated);
  });

  it('keeps the date input and shows the load error when saving the date fails', async () => {
    vi.mocked(setNextDate).mockRejectedValue(new Error('network error'));
    renderView();
    await screen.findByRole('heading', { name: 'Sessão #7' });
    await userEvent.click(screen.getByRole('button', { name: copy.editDate }));
    const input = screen.getByLabelText(copy.nextAppointmentLabel);
    fireEvent.change(input, { target: { value: '2027-01-14' } });
    await userEvent.click(screen.getByRole('button', { name: copy.saveDate }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    expect(screen.getByLabelText(copy.nextAppointmentLabel)).toHaveValue('2027-01-14');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(screen.getByRole('button', { name: copy.cancelDate }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('lists the week commitments with native checkboxes and toggles done on the server', async () => {
    renderView();
    const group = await screen.findByRole('group', { name: copy.commitmentsTitle });
    const boxes = within(group).getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    expect(boxes[1]).toBeChecked();
    expect(boxes[1]?.closest('.check-item')).toHaveAttribute('data-done', 'true');
    await userEvent.click(boxes[0] as HTMLElement);
    expect(setCommitmentDone).toHaveBeenCalledWith(3, true);
    await waitFor(() => expect(boxes[0]).toBeChecked());
    expect(boxes[0]?.closest('.check-item')).toHaveAttribute('data-done', 'true');
    await userEvent.click(boxes[1] as HTMLElement);
    expect(setCommitmentDone).toHaveBeenCalledWith(4, false);
    await waitFor(() => expect(boxes[1]).not.toBeChecked());
    expect(screen.getByText(copy.commitmentsHint)).toBeInTheDocument();
  });

  it('reverts the checkbox and shows the load error when the toggle fails; Tentar de novo reloads', async () => {
    vi.mocked(setCommitmentDone).mockRejectedValue(new Error('network error'));
    renderView();
    const group = await screen.findByRole('group', { name: copy.commitmentsTitle });
    const box = within(group).getAllByRole('checkbox')[0] as HTMLElement;
    await userEvent.click(box);
    await waitFor(() => expect(setCommitmentDone).toHaveBeenCalledWith(3, true));
    await waitFor(() => expect(box).not.toBeChecked());
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadError);
    await userEvent.click(screen.getByRole('button', { name: copy.retry }));
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('opens the note sheet when an item is tapped; the card content is its accessible name', async () => {
    const { onOpenNote } = renderView();
    await screen.findByRole('heading', { name: 'Sessão #7' });
    const card = item('Culpa no domingo');
    expect(card).not.toHaveAttribute('aria-label');
    expect(card).not.toHaveAccessibleDescription();
    expect(card).toHaveClass('ed-note', 'agenda-item');
    await userEvent.click(card);
    expect(onOpenNote).toHaveBeenCalledWith(12);
    await userEvent.click(item('Cena de série'));
    expect(onOpenNote).toHaveBeenCalledWith(11);
  });

  it('calls onCloseSession with the agenda from Fechar sessão', async () => {
    const { onCloseSession } = renderView();
    await screen.findByRole('heading', { name: 'Sessão #7' });
    const cta = screen.getByRole('button', { name: copy.closeSession });
    expect(cta).toHaveClass('agenda-cta__btn');
    await userEvent.click(cta);
    expect(onCloseSession).toHaveBeenCalledWith(agenda);
    expect(screen.getByText(copy.closeSessionHint)).toBeInTheDocument();
  });

  it('shows the empty state instead of the item list when there are no items', async () => {
    vi.mocked(getAgenda).mockResolvedValue({
      ...agenda,
      items: [],
      commitments: [],
      next_appointment_on: null,
      rolled_from: null,
    });
    renderView();
    expect(await screen.findByRole('heading', { name: copy.emptyTitle })).toBeInTheDocument();
    expect(screen.getByText(copy.emptyBody)).toBeInTheDocument();
    expect(screen.queryByText(/Para levar ·/)).toBeNull();
    expect(screen.getByText(copy.commitmentsEmpty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.closeSession })).toBeInTheDocument();
  });

  it('refetches when reloadKey changes', async () => {
    const { rerender } = renderView({ reloadKey: 0 });
    await screen.findByRole('heading', { name: 'Sessão #7' });
    expect(getAgenda).toHaveBeenCalledTimes(1);
    rerender(<AgendaView onOpenNote={vi.fn()} onCloseSession={vi.fn()} reloadKey={1} />);
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2));
  });
});
