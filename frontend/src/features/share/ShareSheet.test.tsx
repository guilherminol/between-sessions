import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAgenda, searchNotes } from '@/features/sessions/api';

import { strings } from '@/i18n';

import type { AgendaRead, SessionNote } from '@/features/sessions/api';
import { ShareSheet } from './ShareSheet';

import * as shareApi from './api';
import type { ShareDocument, SharePayload } from './api';

vi.mock('@/features/sessions/api', () => ({ getAgenda: vi.fn(), searchNotes: vi.fn() }));
/** The preview answers a document built from the payload (the server reads the notes from the ids). */
vi.mock('./api', () => ({
  previewShare: vi.fn(async (payload: SharePayload): Promise<ShareDocument> => ({
    title: 'Resumo para a sessão',
    subtitle: 'Resumo pré-sessão · 26 de dez.',
    label: payload.label ?? '',
    intro: payload.intro ?? '',
    notes: payload.note_ids.map((id) => ({
      title: `Nota ${id}`,
      body: 'Corpo.',
      date: '26 de dez.',
      tags: [],
    })),
    commitments: payload.include_commitments
      ? ['Pausar antes de responder no trabalho', 'Uma caminhada por lazer, sem meta']
      : [],
    text: 'Resumo para a sessão',
  })),
  createShare: vi.fn(),
  revokeShare: vi.fn(),
  synthesizeOpening: vi.fn(),
}));

const copy = strings.share;

function tag(id: number, name: string) {
  return { id, name, kind: 'custom' as const };
}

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
  next_appointment_on: null,
  commitments: [
    { id: 3, text: 'Pausar antes de responder no trabalho', done: false },
    { id: 4, text: 'Uma caminhada por lazer, sem meta', done: false },
    { id: 5, text: 'Dizer não a uma tarefa extra', done: true },
  ],
  items: [
    note({ id: 12, tags: [tag(1, 'culpa')] }),
    note({
      id: 13,
      title: 'Ansiedade antes da reunião',
      occurred_at: '2026-12-22T10:00:00Z',
      source: 'voice',
      tags: [tag(2, 'ansiedade'), tag(3, 'trabalho')],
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

/** A Caderno note that is not on the agenda (what `searchNotes` answers). */
const HIT: SessionNote = note({
  id: 21,
  title: 'Sono ruim depois de ver notícias',
  occurred_at: '2026-12-09T10:00:00Z',
  status: 'citado',
  tags: [tag(4, 'sono'), tag(5, 'saúde')],
});

const agendaRegion = (): HTMLElement => screen.getByRole('region', { name: copy.agendaTitle });
const otherRegion = (): HTMLElement => screen.getByRole('region', { name: copy.otherTitle });
/** The `role="status"` counter line (`{n} selecionada(s) · o restante fica só com você`). */
const counter = (): HTMLElement => screen.getByText(/selecionadas? · o restante fica só com você/);
/** The two items of the stepper, read from the stepper list alone (step 2 may hold other lists). */
const STEPPER_NAME = `${copy.steps.select} · ${copy.steps.preview}`;
const steps = (dialog: HTMLElement): HTMLElement[] =>
  within(within(dialog).getByRole('list', { name: STEPPER_NAME })).getAllByRole('listitem');

async function openSheet(): Promise<HTMLElement> {
  render(<ShareSheet onClose={vi.fn()} />);
  const dialog = screen.getByRole('dialog', { name: copy.sheetTitle });
  await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ });
  return dialog;
}

describe('ShareSheet (the shell and step 1)', () => {
  beforeEach(() => {
    vi.mocked(getAgenda).mockReset();
    vi.mocked(searchNotes).mockReset();
    vi.mocked(getAgenda).mockResolvedValue(agenda);
    vi.mocked(searchNotes).mockResolvedValue([]);
  });

  it('is a modal dialog named by its title, with the pill and the stepper, and reads the agenda itself on mount', async () => {
    let answer!: (value: AgendaRead) => void;
    vi.mocked(getAgenda).mockReturnValue(
      new Promise<AgendaRead>((resolve) => {
        answer = resolve;
      }),
    );
    const { container } = render(<ShareSheet onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: copy.sheetTitle });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('ns');
    expect(container.querySelector('.vs-root')).not.toBeNull();
    expect(within(dialog).getByText(copy.privatePill)).toHaveClass('pill');
    expect(within(dialog).getByText(copy.sheetTitle)).toHaveClass('sh__title');
    const steps = within(dialog).getByRole('list', {
      name: `${copy.steps.select} · ${copy.steps.preview}`,
    });
    expect(within(steps).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step');
    expect(getAgenda).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole('status')).toHaveTextContent(strings.common.loading);
    await act(async () => {
      answer(agenda);
    });
    expect(
      await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ }),
    ).not.toBeChecked();
    expect(within(dialog).queryByText(strings.common.loading)).toBeNull();
    expect(searchNotes).not.toHaveBeenCalled(); // no search before a query
  });

  it('shows the load error with Tentar de novo and reloads the agenda', async () => {
    vi.mocked(getAgenda).mockRejectedValueOnce(new Error('network error'));
    const { container } = render(<ShareSheet onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: copy.sheetTitle });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(copy.status.loadError);
    expect(container.querySelector('.sh__foot')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: strings.common.retry }));
    expect(
      await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ }),
    ).toBeInTheDocument();
    expect(getAgenda).toHaveBeenCalledTimes(2);
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('searches the Caderno through searchNotes once per burst of keystrokes, after the debounce, with {q, tag: null}', async () => {
    await openSheet();
    const search = screen.getByRole('searchbox', { name: copy.searchLabel });
    await userEvent.type(search, 'notícias');
    expect(searchNotes).not.toHaveBeenCalled(); // the debounce has not elapsed
    await waitFor(() => expect(searchNotes).toHaveBeenCalledTimes(1));
    expect(searchNotes).toHaveBeenCalledWith({ q: 'notícias', tag: null });
    // an answered empty search says so; clearing the field drops the message without a request
    expect(await screen.findByText(copy.searchNone)).toHaveAttribute('role', 'status');
    await userEvent.clear(search);
    await waitFor(() => expect(screen.queryByText(copy.searchNone)).toBeNull());
    expect(searchNotes).toHaveBeenCalledTimes(1);
  });

  it('renders a hit that is already in the agenda with já na pauta; checking it checks the agenda row, once', async () => {
    vi.mocked(searchNotes).mockResolvedValue([agenda.items[1] as SessionNote]);
    await openSheet();
    await userEvent.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'Ansiedade');
    const hit = await within(otherRegion()).findByRole('checkbox', {
      name: /Ansiedade antes da reunião/,
    });
    expect(within(otherRegion()).getByText(copy.alreadyAgenda)).toBeInTheDocument();
    await userEvent.click(hit);
    expect(
      within(agendaRegion()).getByRole('checkbox', { name: /Ansiedade antes da reunião/ }),
    ).toBeChecked();
    expect(counter()).toHaveTextContent('1 selecionada · o restante fica só com você');
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: copy.toPreview }),
    ).toBeEnabled();
  });

  it('a hit outside the agenda can be checked on its own; the agenda rows stay unchecked', async () => {
    vi.mocked(searchNotes).mockResolvedValue([HIT]);
    await openSheet();
    await userEvent.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'notícias');
    await userEvent.click(
      await within(otherRegion()).findByRole('checkbox', { name: /Sono ruim/ }),
    );
    expect(counter()).toHaveTextContent('1 selecionada');
    for (const box of within(agendaRegion()).getAllByRole('checkbox'))
      expect(box).not.toBeChecked();
    expect(within(otherRegion()).queryByText(copy.alreadyAgenda)).toBeNull();
  });

  it('names in the footer, outside the scroll area, what never enters a share; Ver prévia stays disabled until one note is chosen', async () => {
    const dialog = await openSheet();
    const body = dialog.querySelector('.ns__body');
    const foot = dialog.querySelector('.sh__foot');
    expect(foot).not.toBeNull();
    expect(foot?.parentElement).toBe(dialog);
    expect(body?.contains(foot as Node)).toBe(false);
    expect(foot).toHaveTextContent(copy.neverEnters);
    expect(copy.neverEnters).toContain('texto bruto');
    expect(copy.neverEnters).toContain('texto original');
    expect(copy.neverEnters).toContain('áudios');
    expect(copy.neverEnters).toContain('rascunhos offline');
    expect(copy.neverEnters).toContain('perguntas da IA');
    const next = within(foot as HTMLElement).getByRole('button', { name: copy.toPreview });
    expect(next).toBeDisabled();
    // the commitments alone never enable it: a share needs at least one note
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Incluir os combinados/ }));
    expect(next).toBeDisabled();
    await userEvent.click(
      within(agendaRegion()).getByRole('checkbox', { name: /Cansaço na sexta/ }),
    );
    expect(next).toBeEnabled();
  });

  it('caps the selection at the 40 notes SharePayload accepts: the 41st is refused with the tooMany notice', async () => {
    const items = Array.from({ length: 40 }, (_, i) =>
      note({ id: 100 + i, title: `Nota ${i + 1}` }),
    );
    vi.mocked(getAgenda).mockResolvedValue({ ...agenda, commitments: [], items });
    vi.mocked(searchNotes).mockResolvedValue([HIT]);
    render(<ShareSheet onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: copy.sheetTitle });
    await within(dialog).findByRole('checkbox', { name: /Nota 40/ });
    for (const box of within(agendaRegion()).getAllByRole('checkbox')) fireEvent.click(box);
    expect(counter()).toHaveTextContent('40 selecionadas');
    await userEvent.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'notícias');
    await userEvent.click(
      await within(otherRegion()).findByRole('checkbox', { name: /Sono ruim/ }),
    );
    expect(counter()).toHaveTextContent('40 selecionadas');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(copy.status.tooMany);
    expect(within(otherRegion()).getByRole('checkbox', { name: /Sono ruim/ })).not.toBeChecked();
    // unchecking one note makes room again and clears the notice
    await userEvent.click(within(agendaRegion()).getByRole('checkbox', { name: /Nota 40/ }));
    await userEvent.click(within(otherRegion()).getByRole('checkbox', { name: /Sono ruim/ }));
    expect(counter()).toHaveTextContent('40 selecionadas');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(otherRegion()).getByRole('checkbox', { name: /Sono ruim/ })).toBeChecked();
  });

  it('keeps the search failing calmly: the last results stay and the load error is shown', async () => {
    vi.mocked(searchNotes).mockResolvedValueOnce([HIT]).mockRejectedValueOnce(new Error('network'));
    await openSheet();
    const search = screen.getByRole('searchbox', { name: copy.searchLabel });
    await userEvent.type(search, 'notícias');
    await within(otherRegion()).findByRole('checkbox', { name: /Sono ruim/ });
    await userEvent.type(search, 's');
    expect(await within(otherRegion()).findByRole('alert')).toHaveTextContent(
      copy.status.loadError,
    );
    expect(within(otherRegion()).getByRole('checkbox', { name: /Sono ruim/ })).toBeInTheDocument();
  });
});

describe('ShareSheet · the two steps', () => {
  const OPENER = 'abrir compartilhamento';

  /** The page around the sheet: the opener the focus returns to, the mount on demand. */
  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          {OPENER}
        </button>
        {open ? <ShareSheet onClose={() => setOpen(false)} /> : null}
      </>
    );
  }

  beforeEach(() => {
    vi.mocked(getAgenda).mockReset();
    vi.mocked(searchNotes).mockReset();
    vi.mocked(getAgenda).mockResolvedValue(agenda);
    vi.mocked(searchNotes).mockResolvedValue([]);
  });

  it('lands on ‹ Voltar, needs one note for Ver prévia, and goes back one step on Voltar and on Escape; only step 1 closes, with focus back on the opener', async () => {
    render(<Host />);
    const opener = screen.getByRole('button', { name: OPENER });
    await userEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: copy.sheetTitle });
    const back = within(dialog).getByRole('button', { name: copy.back });
    expect(back).toHaveFocus();
    await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ });
    const next = within(dialog).getByRole('button', { name: copy.toPreview });
    expect(next).toBeDisabled();
    await userEvent.click(next);
    expect(screen.getByRole('dialog', { name: copy.sheetTitle })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Culpa no domingo/ }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Incluir os combinados/ }));
    await userEvent.click(next);
    const step2 = await screen.findByRole('dialog', { name: copy.previewTitle });
    const items = steps(step2);
    expect(items.map((li) => li.textContent)).toEqual([copy.steps.select, copy.steps.preview]);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(within(step2).getByRole('button', { name: copy.back })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    const step1 = await screen.findByRole('dialog', { name: copy.sheetTitle });
    expect(screen.queryByRole('dialog', { name: copy.previewTitle })).toBeNull();
    // going back keeps the selection
    expect(within(step1).getByRole('checkbox', { name: /Culpa no domingo/ })).toBeChecked();
    expect(within(step1).getByRole('checkbox', { name: /Incluir os combinados/ })).toBeChecked();
    expect(steps(step1)[0]).toHaveAttribute('aria-current', 'step');

    await userEvent.click(within(step1).getByRole('button', { name: copy.toPreview }));
    await screen.findByRole('dialog', { name: copy.previewTitle });
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: copy.back }),
    );
    await screen.findByRole('dialog', { name: copy.sheetTitle });
    expect(screen.getByRole('dialog', { name: copy.sheetTitle })).toBeInTheDocument();

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: copy.back }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: OPENER })).toHaveFocus();
  });

  it('step 2 fetches the preview with the selection payload; Editar seleção keeps the selection and the typed draft for the next preview', async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole('button', { name: OPENER }));
    const dialog = await screen.findByRole('dialog', { name: copy.sheetTitle });
    await within(dialog).findByRole('checkbox', { name: /Culpa no domingo/ });
    expect(shareApi.previewShare).not.toHaveBeenCalled(); // nothing is previewed before step 2
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Culpa no domingo/ }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Incluir os combinados/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: copy.toPreview }));
    const step2 = await screen.findByRole('dialog', { name: copy.previewTitle });
    expect(await within(step2).findByText('De Anônimo · 1 nota')).toBeInTheDocument();
    expect(shareApi.previewShare).toHaveBeenCalledTimes(1);
    expect(shareApi.previewShare).toHaveBeenCalledWith({
      note_ids: [12],
      include_commitments: true,
      label: '',
      intro: '',
    });
    await userEvent.type(within(step2).getByRole('textbox', { name: copy.introLabel }), 'Olá');
    await userEvent.type(within(step2).getByRole('textbox', { name: copy.labelField }), 'Gui');
    await userEvent.click(within(step2).getByRole('button', { name: copy.editSelection }));
    const step1 = await screen.findByRole('dialog', { name: copy.sheetTitle });
    expect(within(step1).getByRole('checkbox', { name: /Culpa no domingo/ })).toBeChecked();
    expect(within(step1).getByRole('checkbox', { name: /Incluir os combinados/ })).toBeChecked();
    await userEvent.click(
      within(step1).getByRole('checkbox', { name: /Ansiedade antes da reunião/ }),
    );
    await userEvent.click(within(step1).getByRole('button', { name: copy.toPreview }));
    const again = await screen.findByRole('dialog', { name: copy.previewTitle });
    expect(await within(again).findByText('De Gui · 2 notas')).toBeInTheDocument();
    expect(shareApi.previewShare).toHaveBeenCalledTimes(2);
    expect(shareApi.previewShare).toHaveBeenLastCalledWith({
      note_ids: [12, 13],
      include_commitments: true,
      label: 'Gui',
      intro: 'Olá',
    });
    expect(within(again).getByRole('textbox', { name: copy.introLabel })).toHaveValue('Olá');
    expect(shareApi.createShare).not.toHaveBeenCalled();
    expect(shareApi.synthesizeOpening).not.toHaveBeenCalled();
  });
});
