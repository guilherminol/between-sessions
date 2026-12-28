import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as aiApi from '@/features/ai/api';
import type { AiOutcome, AiRefusal, AiStatus, ThemesResult } from '@/features/ai/api';
import { getAiConsentState, resetAiConsentForTests } from '@/features/ai/useAiConsent';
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

/** `GET /api/ai/status`: Groq, external with ZDR; consent given or not yet. */
const STATUS: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};
const NOT_GIVEN: AiStatus = { ...STATUS, consent: { given: false, at: null } };

/** `POST /api/ai/agenda/themes` over the agenda below: every item exactly once. */
const THEMES: ThemesResult = {
  groups: [
    { title: 'Trabalho e a necessidade de certeza', note_ids: [13, 12, 14] },
    { title: 'Descanso e culpa', note_ids: [11] },
  ],
};

const getAiStatus = () => vi.mocked(aiApi.getAiStatus);
const groupAgendaThemes = () => vi.mocked(aiApi.groupAgendaThemes);

/** Makes the store know the consent record (the way `refresh()` does on a mounted AI surface). */
async function knowConsent(status: AiStatus): Promise<void> {
  getAiStatus().mockResolvedValue(status);
  await getAiConsentState().refresh();
}

const groupButton = (): HTMLElement => screen.getByRole('button', { name: copy.groupByTheme });
const radio = (name: string): HTMLElement => screen.getByRole('radio', { name });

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
  const onShare = vi.fn();
  const utils = render(
    <AgendaView
      onOpenNote={onOpenNote}
      onCloseSession={onCloseSession}
      onShare={onShare}
      {...props}
    />,
  );
  return { ...utils, onOpenNote, onCloseSession, onShare };
}

function item(title: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(title) });
}

describe('AgendaView', () => {
  beforeEach(async () => {
    vi.mocked(getAgenda).mockReset();
    vi.mocked(setCommitmentDone).mockReset();
    vi.mocked(setNextDate).mockReset();
    vi.mocked(getAgenda).mockResolvedValue(agenda);
    vi.mocked(setCommitmentDone).mockResolvedValue(undefined);
    // Phase 4: consent is given by default, so the ✦ button is enabled and no gate opens
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(STATUS);
    vi.spyOn(aiApi, 'giveAiConsent').mockResolvedValue(undefined);
    vi.spyOn(aiApi, 'groupAgendaThemes').mockResolvedValue({ ok: true, value: THEMES });
    await knowConsent(STATUS);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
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
    rerender(
      <AgendaView onOpenNote={vi.fn()} onCloseSession={vi.fn()} onShare={vi.fn()} reloadKey={1} />,
    );
    await waitFor(() => expect(getAgenda).toHaveBeenCalledTimes(2));
  });
  describe('AgendaView · ✦ Agrupar por tema (Phase 4, C11)', () => {
    it('keeps the chronological list by default: the ✦ button with its hint, Ordem cronológica checked, Por tema disabled and no AI call', async () => {
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      const button = groupButton();
      expect(button).toBeEnabled();
      expect(button).toHaveClass('agenda-themes__btn');
      expect(button).toHaveAccessibleDescription(copy.groupByThemeHint);
      expect(screen.getByText(copy.groupByThemeHint)).toBeInTheDocument();
      const seg = screen.getByRole('radiogroup', { name: copy.orderLabel });
      expect(
        within(seg)
          .getAllByRole('radio')
          .map((r) => r.textContent),
      ).toEqual([copy.orderChrono, copy.orderTheme]);
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.orderChrono)).toHaveAttribute('tabindex', '0');
      expect(radio(copy.orderTheme)).toBeDisabled();
      expect(radio(copy.orderTheme)).toHaveAttribute('aria-checked', 'false');
      expect(radio(copy.orderTheme)).toHaveAttribute('tabindex', '-1');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(groupAgendaThemes()).not.toHaveBeenCalled();
    });

    it('is disabled with the consent hint in role=alert when the AI was not authorized; a tap does nothing', async () => {
      await knowConsent(NOT_GIVEN);
      getAiStatus().mockClear();
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      expect(groupButton()).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.consentRequired);
      expect(groupButton()).toHaveAccessibleDescription(strings.ai.status.consentRequired);
      await userEvent.click(groupButton());
      expect(groupAgendaThemes()).not.toHaveBeenCalled();
      expect(getAiStatus()).not.toHaveBeenCalled();
    });

    it('is disabled when the agenda is empty (nothing to group), without a consent hint', async () => {
      vi.mocked(getAgenda).mockResolvedValue({
        ...agenda,
        items: [],
        commitments: [],
        next_appointment_on: null,
        rolled_from: null,
      });
      renderView();
      await screen.findByRole('heading', { name: copy.emptyTitle });
      expect(groupButton()).toBeDisabled();
      expect(screen.getByText(copy.groupByThemeHint)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('asks through ensure() before the request: the first tap of an unknown consent looks the status up, busy reads Agrupando… with aria-busy, then Por tema shows the groups', async () => {
      resetAiConsentForTests(); // consent unknown: ensure() has to look it up before any request
      getAiStatus().mockClear();
      let answer!: (outcome: AiOutcome<ThemesResult>) => void;
      groupAgendaThemes().mockReturnValue(
        new Promise<AiOutcome<ThemesResult>>((resolve) => {
          answer = resolve;
        }),
      );
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await waitFor(() => expect(groupAgendaThemes()).toHaveBeenCalledTimes(1));
      expect(groupAgendaThemes()).toHaveBeenCalledWith();
      // ensure() ran first: the status lookup precedes the request
      expect(getAiStatus()).toHaveBeenCalledTimes(1);
      expect(getAiStatus().mock.invocationCallOrder[0]).toBeLessThan(
        groupAgendaThemes().mock.invocationCallOrder[0] as number,
      );
      const busy = screen.getByRole('button', { name: copy.grouping });
      expect(busy).toHaveAttribute('aria-busy', 'true');
      expect(busy).toBeDisabled();
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      await act(async () => answer({ ok: true, value: THEMES }));
      const trabalho = await screen.findByRole('region', {
        name: 'Trabalho e a necessidade de certeza',
      });
      expect(within(trabalho).getByText('3 notas')).toBeInTheDocument();
      expect(radio(copy.orderTheme)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.orderTheme)).toHaveAttribute('tabindex', '0');
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'false');
      expect(screen.getByText(copy.themesHint)).toBeInTheDocument();
      expect(screen.queryByText('Para levar · 3')).toBeNull();
      expect(screen.queryByRole('button', { name: copy.groupByTheme })).toBeNull();
      expect(screen.queryByRole('button', { name: copy.grouping })).toBeNull();
    });

    it('mounts the consent gate: the first tap opens it, and Agora não stops before any request with the button disabled', async () => {
      resetAiConsentForTests();
      getAiStatus().mockResolvedValue(NOT_GIVEN);
      getAiStatus().mockClear();
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await userEvent.click(groupButton());
      const gate = await screen.findByRole('alertdialog', { name: strings.ai.consent.title });
      await userEvent.click(within(gate).getByRole('button', { name: strings.ai.consent.decline }));
      await waitFor(() => expect(groupButton()).toBeDisabled());
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.consentRequired);
      expect(groupAgendaThemes()).not.toHaveBeenCalled();
      expect(getAiStatus()).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
    });

    it('goes through the gate on the unknown consent, records it and then groups', async () => {
      resetAiConsentForTests();
      getAiStatus().mockResolvedValueOnce(NOT_GIVEN).mockResolvedValue(STATUS);
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      const gate = await screen.findByRole('alertdialog');
      await userEvent.click(within(gate).getByRole('button', { name: strings.ai.consent.accept }));
      expect(await screen.findByRole('region', { name: 'Descanso e culpa' })).toBeInTheDocument();
      expect(aiApi.giveAiConsent).toHaveBeenCalledTimes(1);
      expect(groupAgendaThemes()).toHaveBeenCalledTimes(1);
    });

    it('Ordem cronológica goes back with no request and no note touched; Por tema shows the groups already fetched', async () => {
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await screen.findByRole('region', { name: 'Trabalho e a necessidade de certeza' });
      expect(radio(copy.orderChrono)).toHaveAttribute('tabindex', '-1');
      await userEvent.click(radio(copy.orderChrono));
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: /certeza/ })).toBeNull();
      expect(screen.queryByText(copy.themesHint)).toBeNull();
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.orderTheme)).toBeEnabled();
      expect(groupButton()).toBeEnabled();
      await userEvent.click(radio(copy.orderTheme));
      expect(await screen.findByRole('region', { name: 'Descanso e culpa' })).toBeInTheDocument();
      expect(groupAgendaThemes()).toHaveBeenCalledTimes(1);
      expect(setCommitmentDone).not.toHaveBeenCalled();
      expect(setNextDate).not.toHaveBeenCalled();
    });

    it('switches the order with the arrow keys, like the Pauta | Linha do tempo control', async () => {
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await screen.findByRole('region', { name: 'Descanso e culpa' });
      radio(copy.orderTheme).focus();
      await userEvent.keyboard('{ArrowLeft}');
      expect(radio(copy.orderChrono)).toHaveFocus();
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      await userEvent.keyboard('{ArrowRight}');
      expect(radio(copy.orderTheme)).toHaveFocus();
      expect(radio(copy.orderTheme)).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('region', { name: 'Descanso e culpa' })).toBeInTheDocument();
      expect(groupAgendaThemes()).toHaveBeenCalledTimes(1);
    });

    it('keeps Ordem cronológica checked on the arrows while there is nothing to show by theme', async () => {
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      radio(copy.orderChrono).focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(radio(copy.orderChrono)).toHaveFocus();
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
    });

    it('shows the crisis block in place of the groups on a crisis answer; going back and forth makes no new request', async () => {
      groupAgendaThemes().mockResolvedValue({ ok: false, reason: 'crisis' });
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      const crisis = await screen.findByRole('region', { name: strings.ai.crisis.title });
      expect(within(crisis).getByRole('link', { name: strings.ai.crisis.phone })).toHaveAttribute(
        'href',
        strings.ai.crisis.phoneHref,
      );
      expect(radio(copy.orderTheme)).toHaveAttribute('aria-checked', 'true');
      expect(screen.queryByText(copy.themesHint)).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByText('Para levar · 3')).toBeNull();
      await userEvent.click(radio(copy.orderChrono));
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: strings.ai.crisis.title })).toBeNull();
      await userEvent.click(radio(copy.orderTheme));
      expect(screen.getByRole('region', { name: strings.ai.crisis.title })).toBeInTheDocument();
      expect(groupAgendaThemes()).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['refused', strings.ai.status.refused],
      ['error', strings.ai.status.error],
    ])(
      'keeps the chronological list with the status copy in role=alert on a %s answer',
      async (reason, text) => {
        groupAgendaThemes().mockResolvedValue({ ok: false, reason: reason as AiRefusal });
        renderView();
        await screen.findByRole('heading', { name: 'Sessão #7' });
        await userEvent.click(groupButton());
        expect(await screen.findByRole('alert')).toHaveTextContent(text);
        expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
        expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
        expect(radio(copy.orderTheme)).toBeDisabled();
        expect(groupButton()).toBeEnabled();
        expect(groupButton()).toHaveTextContent(copy.groupByTheme);
      },
    );

    it('says nothing more when the consent was declined on the 403 path inside the request', async () => {
      groupAgendaThemes().mockResolvedValue({ ok: false, reason: 'consent' });
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await waitFor(() => expect(groupButton()).toBeEnabled());
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
      expect(radio(copy.orderTheme)).toBeDisabled();
    });

    it.each([
      ['leaves an item out', [{ title: 'Trabalho e certeza', note_ids: [13, 12, 14] }]],
      [
        'shows an item twice',
        [
          { title: 'Trabalho e certeza', note_ids: [13, 12, 14, 12] },
          { title: 'Descanso e culpa', note_ids: [11] },
        ],
      ],
    ])(
      'falls back to the chronological list with themesEmpty when the grouping %s (AIS-04)',
      async (_, groups) => {
        groupAgendaThemes().mockResolvedValue({
          ok: true,
          value: { groups: groups as ThemesResult['groups'] },
        });
        renderView();
        await screen.findByRole('heading', { name: 'Sessão #7' });
        await userEvent.click(groupButton());
        expect(await screen.findByRole('alert')).toHaveTextContent(copy.themesEmpty);
        expect(screen.getByText('Para levar · 3')).toBeInTheDocument();
        expect(radio(copy.orderTheme)).toBeDisabled();
        expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
        expect(screen.queryByRole('region', { name: 'Trabalho e certeza' })).toBeNull();
        expect(screen.queryByRole('region', { name: 'Descanso e culpa' })).toBeNull();
        expect(screen.queryByText(copy.themesHint)).toBeNull();
        expect(groupButton()).toBeEnabled();
      },
    );

    it('drops a grouping that no longer describes the agenda (a note was deleted) back to the chronological list', async () => {
      const { rerender } = renderView({ reloadKey: 0 });
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await screen.findByRole('region', { name: 'Descanso e culpa' });
      // the note sheet deletes note 14: the agenda refetches without it
      vi.mocked(getAgenda).mockResolvedValue({
        ...agenda,
        items: agenda.items.filter((n) => n.id !== 14),
      });
      rerender(
        <AgendaView
          onOpenNote={vi.fn()}
          onCloseSession={vi.fn()}
          onShare={vi.fn()}
          reloadKey={1}
        />,
      );
      await waitFor(() => expect(screen.getByText('Para levar · 2')).toBeInTheDocument());
      expect(screen.queryByRole('region', { name: /certeza/ })).toBeNull();
      expect(radio(copy.orderChrono)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.orderTheme)).toBeDisabled();
    });

    it('opens a note from the groups through the same onOpenNote', async () => {
      const { onOpenNote } = renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      const descanso = await screen.findByRole('region', { name: 'Descanso e culpa' });
      await userEvent.click(within(descanso).getByRole('button', { name: /Cena de série/ }));
      expect(onOpenNote).toHaveBeenCalledWith(11);
    });
  });

  describe('AgendaView · Compartilhar seleção (Phase 5, C1)', () => {
    const share = strings.share;

    it('shows the entry under the session card with its hint; a tap calls onShare and writes nothing', async () => {
      const { onShare } = renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      const entry = screen.getByRole('button', { name: share.entry });
      expect(entry).toHaveClass('btn', 'btn--secondary');
      const row = entry.closest('.share-entry');
      expect(row).not.toBeNull();
      // under the session card: the row follows the agenda head in DOM order
      expect(row?.previousElementSibling).toHaveClass('agenda-head');
      expect(row?.nextElementSibling).toHaveClass('check-card');
      const hint = within(row as HTMLElement).getByText(share.entryHint);
      expect(hint).toHaveClass('hint');
      await userEvent.click(entry);
      expect(onShare).toHaveBeenCalledTimes(1);
      expect(onShare).toHaveBeenCalledWith();
      expect(setCommitmentDone).not.toHaveBeenCalled();
      expect(setNextDate).not.toHaveBeenCalled();
      expect(groupAgendaThemes()).not.toHaveBeenCalled();
    });

    it('keeps the entry in place in the Por tema order and in the empty agenda', async () => {
      renderView();
      await screen.findByRole('heading', { name: 'Sessão #7' });
      await userEvent.click(groupButton());
      await screen.findByRole('region', { name: 'Descanso e culpa' });
      expect(screen.getByRole('button', { name: share.entry })).toBeEnabled();
      expect(screen.getByText(share.entryHint)).toBeInTheDocument();
    });
  });
});
