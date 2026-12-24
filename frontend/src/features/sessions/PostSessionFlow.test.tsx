import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { deleteRecording, transcribeRecording } from '@/features/voice/lib';
import {
  FakeMediaRecorder,
  FakeMediaStream,
  recorderMocks,
  resetRecorderMocks,
} from '@/test/recorder-mocks';

import { type AgendaRead, type AppointmentRead, closeSession } from './api';
import { PostSessionFlow } from './PostSessionFlow';

vi.mock('./api', () => ({
  getAgenda: vi.fn(),
  setNextDate: vi.fn(),
  setCommitmentDone: vi.fn(),
  getTimeline: vi.fn(),
  editSession: vi.fn(),
  searchNotes: vi.fn(),
  closeSession: vi.fn(),
}));
vi.mock('@/features/voice/lib', async () => {
  const { mockEngine } = await import('@/features/voice/ui/test-helpers');
  return mockEngine();
});
vi.mock('@/features/voice/api', () => ({ listTags: vi.fn() }));

const copy = strings.sessions;
const ps = copy.postSession;

const titles = ['Culpa no domingo', 'Ansiedade antes da reunião', 'Cansaço na sexta'];

const agenda: AgendaRead = {
  number: 7,
  next_appointment_on: '2027-01-07',
  commitments: [],
  items: titles.map((title, i) => ({
    id: 12 + i,
    client_id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`,
    title,
    body: `Corpo da nota ${i + 1}.`,
    occurred_at: '2026-12-23T22:40:00Z',
    status: 'para_levar',
    source: 'text',
    raw_transcript: null,
    tags: [],
    has_audio: false,
    created_at: '2026-12-23T22:40:00Z',
    appointment_id: null,
  })),
  rolled_from: 6,
};

const session: AppointmentRead = {
  id: 7,
  number: 7,
  held_on: '2026-12-24T00:00:00.000Z',
  resonated: null,
  mood: null,
  triage: { citado: 1, rola: 0, nao_rolar: 0 },
  commitments: [{ id: 9, text: 'Caminhar 3 vezes', done: false }],
  notes: [{ id: 12, title: titles[0] ?? '', status: 'citado' }],
};

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function renderFlow(props: Partial<React.ComponentProps<typeof PostSessionFlow>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<PostSessionFlow agenda={agenda} onClose={onClose} onSaved={onSaved} {...props} />);
  return { onClose, onSaved };
}

function dialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Sessão #7 · registro' });
}

/** The stepper step `n` as its button (named `1 Pauta`, `2 O que ficou`, `3 Combinados`). */
function step(n: number): HTMLButtonElement {
  return within(dialog()).getByRole('button', { name: `${n} ${ps.steps[n - 1] ?? ''}` });
}

/** `‹ Voltar`, `Fechar` and the three stepper buttons: everything that navigates. */
function navigation(): HTMLButtonElement[] {
  return [
    within(dialog()).getByRole('button', { name: ps.back }),
    within(dialog()).getByRole('button', { name: ps.close }),
    step(1),
    step(2),
    step(3),
  ];
}

function back(): HTMLButtonElement {
  return within(dialog()).getByRole('button', { name: ps.back });
}

function close(): HTMLButtonElement {
  return within(dialog()).getByRole('button', { name: ps.close });
}

function group(title: string): HTMLElement {
  return within(dialog()).getByRole('radiogroup', { name: `Destino de: ${title}` });
}

function counter(): HTMLElement {
  return within(dialog()).getByText(/sem decidir|citado|rolam/);
}

async function goToStep2(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(within(dialog()).getByRole('button', { name: ps.skip }));
  expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
}

async function goToStep3(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await goToStep2(user);
  await user.click(within(dialog()).getByRole('button', { name: ps.next }));
  expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
}

/** Answers on every step the way a patient would leave them before wandering back and forth. */
async function fillEveryStep(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }));
  await user.click(within(dialog()).getByRole('button', { name: ps.next }));
  await user.type(
    screen.getByRole('textbox', { name: ps.resonatedLabel }),
    'Percebi que penso tanto.',
  );
  await user.click(screen.getByRole('radio', { name: copy.mood.mexido }));
  await user.click(within(dialog()).getByRole('button', { name: ps.next }));
  await user.type(
    screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder }),
    'Caminhar 3 vezes',
  );
  await user.click(within(dialog()).getByRole('button', { name: ps.addCommitment }));
  await user.type(screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder }), 'Rascunho');
}

/** Waits for the fake recorder to exist, then pushes one chunk through dataavailable. */
async function emitChunk(): Promise<void> {
  await waitFor(() => expect(FakeMediaRecorder.instances.length).toBeGreaterThan(0));
  await act(async () => {
    FakeMediaRecorder.instances[0]?.emit();
  });
}

describe('PostSessionFlow', () => {
  beforeEach(() => {
    vi.mocked(closeSession).mockReset();
    vi.mocked(closeSession).mockResolvedValue(session);
  });

  it('is a modal dialog with a clickable stepper on Pauta, one triage radiogroup per item and the live counter', () => {
    renderFlow();
    const el = dialog();
    expect(el).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(step(1)).toHaveAttribute('type', 'button');
    expect(step(1)).toHaveAttribute('aria-current', 'step');
    expect(step(2)).not.toHaveAttribute('aria-current');
    expect(step(3)).not.toHaveAttribute('aria-current');
    expect(step(1).textContent).toBe('1 Pauta');
    expect(step(2).textContent).toBe('2 O que ficou');
    expect(step(3).textContent).toBe('3 Combinados');
    expect(back()).toBeInTheDocument(); // step 1: ‹ Voltar closes the flow
    expect(close()).toBeInTheDocument();
    expect(close()).toBeEnabled();
    for (const title of titles) {
      const g = group(title);
      const radios = within(g).getAllByRole('radio');
      expect(radios.map((r) => r.textContent)).toEqual([ps.citado, ps.rola, ps.naoRolar]);
      expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
      expect(radios[0]).toHaveAttribute('tabindex', '0'); // first option is the tab stop when unchecked
      expect(radios[1]).toHaveAttribute('tabindex', '-1');
    }
    const live = counter();
    expect(live).toHaveTextContent('3 sem decidir (rolam sozinhos)');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(within(el).getByRole('button', { name: ps.skip })).toBeInTheDocument();
    expect(within(el).getByRole('button', { name: ps.next })).toBeInTheDocument();
  });

  it('updates the live counter with PT-BR plurals as items are triaged; arrows move and check', async () => {
    const user = userEvent.setup();
    renderFlow();
    await user.click(within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }));
    expect(counter()).toHaveTextContent('1 citado · 2 sem decidir (rolam sozinhos)');
    await user.click(within(group(titles[1] as string)).getByRole('radio', { name: ps.rola }));
    expect(counter()).toHaveTextContent('1 citado · 1 rola · 1 sem decidir (rola sozinho)');
    await user.click(within(group(titles[2] as string)).getByRole('radio', { name: ps.naoRolar }));
    expect(counter()).toHaveTextContent('1 citado · 1 rola · 1 não rolar');
    const first = within(group(titles[0] as string)).getByRole('radio', { name: ps.citado });
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    first.focus();
    await user.keyboard('{ArrowRight}');
    const rola = within(group(titles[0] as string)).getByRole('radio', { name: ps.rola });
    expect(rola).toHaveFocus();
    expect(rola).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('aria-checked', 'false');
    expect(counter()).toHaveTextContent('2 rolam');
  });

  it('Pular moves to step 2 and leaves the undecided items out of the triage payload', async () => {
    const user = userEvent.setup();
    renderFlow();
    await goToStep2(user);
    expect(step(2)).toHaveAttribute('aria-current', 'step');
    expect(step(1)).not.toHaveAttribute('aria-current');
    await user.click(within(dialog()).getByRole('button', { name: ps.skip }));
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: ps.skip })); // Pular on the last step finishes
    await waitFor(() => expect(closeSession).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(closeSession).mock.calls[0]?.[0];
    expect(payload?.triage).toEqual([]); // undecided items roll by themselves on the server (AGD-02)
    expect(payload?.commitments).toEqual([]);
  });

  it('step 2 has the resonated textarea, the dictation button, the optional hint and a single-select mood', async () => {
    const user = userEvent.setup();
    renderFlow();
    await goToStep2(user);
    const el = dialog();
    const textarea = within(el).getByRole('textbox', { name: ps.resonatedLabel });
    expect(textarea).toHaveAttribute('placeholder', ps.resonatedPlaceholder);
    expect(within(el).getByRole('button', { name: ps.dictate })).toBeInTheDocument();
    expect(within(el).getByText(ps.resonatedOptional)).toBeInTheDocument();
    const moods = within(el).getByRole('radiogroup', { name: ps.moodLabel });
    const radios = within(moods).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual([
      copy.mood.mais_leve,
      copy.mood.pensativo,
      copy.mood.mexido,
      copy.mood.cansado,
    ]);
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    await user.click(within(moods).getByRole('radio', { name: copy.mood.mais_leve }));
    expect(within(moods).getByRole('radio', { name: copy.mood.mais_leve })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(moods).getByRole('radio', { name: copy.mood.pensativo }));
    expect(within(moods).getByRole('radio', { name: copy.mood.pensativo })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(moods).getByRole('radio', { name: copy.mood.mais_leve })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.type(textarea, 'Percebi que penso tanto antes de agir.');
    await user.click(within(el).getByRole('button', { name: ps.next }));
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
  });

  it('step 3 adds and removes commitments with the length and count limits', async () => {
    const user = userEvent.setup();
    renderFlow();
    await goToStep3(user);
    const el = dialog();
    expect(within(el).getByText(ps.commitmentsEmpty)).toBeInTheDocument();
    const input = within(el).getByRole('textbox', { name: ps.newCommitmentPlaceholder });
    await user.type(input, 'Caminhar 3 vezes');
    await user.click(within(el).getByRole('button', { name: ps.addCommitment }));
    expect(
      within(el).getByRole('button', { name: 'Remover Caminhar 3 vezes' }),
    ).toBeInTheDocument();
    expect(within(el).queryByText(ps.commitmentsEmpty)).toBeNull();
    expect(input).toHaveValue('');
    // too long: refused with the copy, not added
    await user.type(input, 'a'.repeat(121));
    await user.click(within(el).getByRole('button', { name: ps.addCommitment }));
    expect(await within(el).findByRole('alert')).toHaveTextContent(ps.commitmentTooLong);
    expect(within(el).getAllByRole('button', { name: /^Remover / })).toHaveLength(1);
    await user.clear(input);
    // blank: nothing happens
    await user.type(input, '   ');
    await user.clear(input);
    await user.click(within(el).getByRole('button', { name: ps.addCommitment }));
    expect(within(el).getAllByRole('button', { name: /^Remover / })).toHaveLength(1);
    // up to 10; the 11th shows the limit copy
    for (let i = 2; i <= 10; i++) {
      await user.type(input, `Combinado ${i}`);
      await user.click(within(el).getByRole('button', { name: ps.addCommitment }));
    }
    expect(within(el).getAllByRole('button', { name: /^Remover / })).toHaveLength(10);
    await user.type(input, 'O décimo primeiro');
    await user.click(within(el).getByRole('button', { name: ps.addCommitment }));
    expect(await within(el).findByRole('alert')).toHaveTextContent(ps.commitmentsLimit);
    await user.click(within(el).getByRole('button', { name: 'Remover Combinado 10' }));
    expect(within(el).getAllByRole('button', { name: /^Remover / })).toHaveLength(9);
    expect(within(el).queryByRole('alert')).toBeNull();
  });

  it('Salvar e fechar a sessão posts the triage, resonated, mood and commitments, then confirms and calls onSaved', async () => {
    const user = userEvent.setup();
    let resolve!: (s: AppointmentRead) => void;
    vi.mocked(closeSession).mockReturnValue(new Promise<AppointmentRead>((r) => (resolve = r)));
    const { onSaved, onClose } = renderFlow();
    await user.click(within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }));
    await user.click(within(group(titles[2] as string)).getByRole('radio', { name: ps.naoRolar }));
    await user.click(within(dialog()).getByRole('button', { name: ps.next }));
    await user.type(screen.getByRole('textbox', { name: ps.resonatedLabel }), '  Percebi que…  ');
    await user.click(screen.getByRole('radio', { name: copy.mood.mais_leve }));
    await user.click(within(dialog()).getByRole('button', { name: ps.next }));
    await user.type(
      screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder }),
      'Caminhar 3 vezes',
    );
    await user.click(within(dialog()).getByRole('button', { name: ps.addCommitment }));
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));

    await waitFor(() => expect(closeSession).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(closeSession).mock.calls[0]?.[0];
    expect(payload).toEqual({
      held_on: expect.stringMatching(ISO_WITH_OFFSET),
      triage: [
        { note_id: 12, status: 'citado' },
        { note_id: 14, status: 'nao_rolar' },
      ], // the undecided item (13) rolls by itself on the server
      resonated: 'Percebi que…',
      mood: 'mais_leve',
      commitments: ['Caminhar 3 vezes'],
    });
    const finish = within(dialog()).getByRole('button', { name: ps.saving });
    expect(finish).toBeDisabled();
    await act(async () => {
      resolve(session);
    });
    expect(await within(dialog()).findByRole('status')).toHaveTextContent('Sessão #7 registrada.');
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(session));
    expect(onClose).not.toHaveBeenCalled(); // the parent decides when the flow goes away
  });

  it('keeps the flow open with the save error when the server refuses, then lets the patient retry', async () => {
    const user = userEvent.setup();
    vi.mocked(closeSession).mockRejectedValueOnce(new ApiError(422, 'unknown note'));
    const { onSaved } = renderFlow();
    await goToStep3(user);
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(ps.saveError);
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });

  it('on step 1, ‹ Voltar closes the flow; so does Escape (the parent unmounts the flow)', async () => {
    const user = userEvent.setup();
    const { onClose } = renderFlow();
    await user.click(back());
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(closeSession).not.toHaveBeenCalled();
  });

  it('‹ Voltar goes back one step at a time (3 → 2 → 1) keeping every answer, then closes on step 1', async () => {
    const user = userEvent.setup();
    const { onClose, onSaved } = renderFlow();
    await fillEveryStep(user);
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();

    await user.click(back());
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    expect(step(2)).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('textbox', { name: ps.resonatedLabel })).toHaveValue(
      'Percebi que penso tanto.',
    );
    expect(screen.getByRole('radio', { name: copy.mood.mexido })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(back());
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(step(1)).toHaveAttribute('aria-current', 'step');
    expect(
      within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(counter()).toHaveTextContent('1 citado · 2 sem decidir (rolam sozinhos)');

    // Forward again with Continuar: step 3 still has the commitment and the draft
    await user.click(within(dialog()).getByRole('button', { name: ps.next }));
    await user.click(within(dialog()).getByRole('button', { name: ps.next }));
    expect(
      within(dialog()).getByRole('button', { name: 'Remover Caminhar 3 vezes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder })).toHaveValue(
      'Rascunho',
    );

    // Back down to step 1 and out: nothing is saved
    await user.click(back());
    await user.click(back());
    await user.click(back());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeSession).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('the stepper jumps straight to any step, keeps everything and marks the current one', async () => {
    const user = userEvent.setup();
    const { onClose } = renderFlow();
    // Straight from 1 to 3, then 2, then 1, filling each step on the way
    await user.click(step(3));
    expect(screen.getByText('Passo 3 de 3')).toBeInTheDocument();
    expect(step(3)).toHaveAttribute('aria-current', 'step');
    expect(step(1)).not.toHaveAttribute('aria-current');
    await user.type(
      screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder }),
      'Caminhar 3 vezes',
    );
    await user.click(within(dialog()).getByRole('button', { name: ps.addCommitment }));
    await user.type(screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder }), 'Rascunho');

    await user.click(step(2));
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    expect(step(2)).toHaveAttribute('aria-current', 'step');
    await user.type(
      screen.getByRole('textbox', { name: ps.resonatedLabel }),
      'Percebi que penso tanto.',
    );
    await user.click(screen.getByRole('radio', { name: copy.mood.mexido }));

    await user.click(step(1));
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    await user.click(within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }));

    // Every step kept its answers through the jumps, on any order
    await user.click(step(3));
    expect(
      within(dialog()).getByRole('button', { name: 'Remover Caminhar 3 vezes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: ps.newCommitmentPlaceholder })).toHaveValue(
      'Rascunho',
    );
    await user.click(step(1));
    expect(step(1)).toHaveAttribute('aria-current', 'step');
    expect(
      within(group(titles[0] as string)).getByRole('radio', { name: ps.citado }),
    ).toHaveAttribute('aria-checked', 'true');
    await user.click(step(2));
    expect(screen.getByRole('textbox', { name: ps.resonatedLabel })).toHaveValue(
      'Percebi que penso tanto.',
    );
    expect(screen.getByRole('radio', { name: copy.mood.mexido })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(closeSession).not.toHaveBeenCalled();

    // Finishing from a jump posts everything that was answered on every step
    await user.click(step(3));
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));
    await waitFor(() => expect(closeSession).toHaveBeenCalledTimes(1));
    expect(vi.mocked(closeSession).mock.calls[0]?.[0]).toMatchObject({
      triage: [{ note_id: 12, status: 'citado' }],
      resonated: 'Percebi que penso tanto.',
      mood: 'mexido',
      commitments: ['Caminhar 3 vezes'],
    });
  });

  it('Fechar leaves the flow without saving from step 2 and step 3', async () => {
    const user = userEvent.setup();
    const { onClose, onSaved } = renderFlow();
    await fillEveryStep(user);
    await user.click(close());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeSession).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('Fechar, ‹ Voltar and the stepper are disabled while saving and after saved', async () => {
    const user = userEvent.setup();
    let resolve!: (s: AppointmentRead) => void;
    vi.mocked(closeSession).mockReturnValue(new Promise<AppointmentRead>((r) => (resolve = r)));
    const { onClose } = renderFlow();
    await goToStep3(user);
    for (const button of navigation()) expect(button).toBeEnabled();
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));
    await waitFor(() => expect(closeSession).toHaveBeenCalledTimes(1));
    for (const button of navigation()) expect(button).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      resolve(session);
    });
    expect(await within(dialog()).findByRole('status')).toHaveTextContent('Sessão #7 registrada.');
    for (const button of navigation()) expect(button).toBeDisabled();
  });

  it('traps focus inside the dialog and ignores Escape while saving', async () => {
    const user = userEvent.setup();
    let resolve!: (s: AppointmentRead) => void;
    vi.mocked(closeSession).mockReturnValue(new Promise<AppointmentRead>((r) => (resolve = r)));
    const { onClose } = renderFlow();
    await waitFor(() => expect(back()).toHaveFocus());
    await goToStep3(user);
    await user.click(within(dialog()).getByRole('button', { name: ps.finish }));
    await waitFor(() => expect(closeSession).toHaveBeenCalledTimes(1));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      resolve(session);
    });
  });
});

describe('PostSessionFlow · dictation (fake microphone)', () => {
  beforeEach(() => {
    resetRecorderMocks();
    recorderMocks.supported = new Set(['audio/webm;codecs=opus']);
    recorderMocks.stream = new FakeMediaStream();
    vi.mocked(closeSession).mockReset();
    vi.mocked(closeSession).mockResolvedValue(session);
  });
  afterEach(() => {
    resetRecorderMocks();
  });

  async function openDictation(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await goToStep2(user);
    await user.click(within(dialog()).getByRole('button', { name: ps.dictate }));
    await screen.findByText(strings.voice.recording.prompt);
  }

  it('Ditar por voz opens the recorder sheet, announces the dictation state and appends the transcript', async () => {
    const user = userEvent.setup();
    renderFlow();
    await goToStep2(user);
    await user.type(within(dialog()).getByRole('textbox', { name: ps.resonatedLabel }), 'Já');
    await user.click(within(dialog()).getByRole('button', { name: ps.dictate }));
    await screen.findByText(strings.voice.recording.prompt);
    const sheet = screen.getByRole('dialog', { name: strings.voice.recording.title });
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    const status = within(dialog()).getByRole('status');
    expect(status).toHaveTextContent(ps.dictating);
    expect(within(dialog()).getByText(ps.dictatingHint)).toBeInTheDocument();
    expect(within(dialog()).queryByText(ps.resonatedOptional)).toBeNull();
    // the Phase 2 recorder panel, untouched: prompt, Pausar, Concluir e transcrever, safe pill
    expect(
      within(sheet).getByRole('button', { name: strings.voice.recording.pause }),
    ).toBeInTheDocument();
    await emitChunk();
    const finish = within(sheet).getByRole('button', { name: strings.voice.recording.finish });
    await waitFor(() => expect(finish).toBeEnabled());
    expect(within(sheet).getByText(strings.voice.recording.safePillOne)).toBeInTheDocument();
    await user.click(finish);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: strings.voice.recording.title })).toBeNull(),
    );
    const textarea = within(dialog()).getByRole('textbox', { name: ps.resonatedLabel });
    expect(textarea).toHaveValue('Já Percebi que penso tanto antes de agir\n\nque travo.');
    expect(textarea).toHaveFocus(); // back where the patient was writing
    expect(transcribeRecording).toHaveBeenCalledWith(expect.any(Number));
    expect(deleteRecording).toHaveBeenCalledWith(expect.any(Number)); // chunks removed after use
    expect(within(dialog()).getByRole('button', { name: ps.dictate })).toBeInTheDocument();
    expect(within(dialog()).getByText(ps.resonatedOptional)).toBeInTheDocument();
  });

  it('lands the transcript without a leading space on an empty textarea', async () => {
    const user = userEvent.setup();
    renderFlow();
    await openDictation(user);
    await emitChunk();
    const finish = within(
      screen.getByRole('dialog', { name: strings.voice.recording.title }),
    ).getByRole('button', { name: strings.voice.recording.finish });
    await waitFor(() => expect(finish).toBeEnabled());
    await user.click(finish);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: strings.voice.recording.title })).toBeNull(),
    );
    expect(within(dialog()).getByRole('textbox', { name: ps.resonatedLabel })).toHaveValue(
      'Percebi que penso tanto antes de agir\n\nque travo.',
    );
  });

  it('Descartar closes the sheet without text and the dictation state ends', async () => {
    const user = userEvent.setup();
    renderFlow();
    await openDictation(user);
    await emitChunk();
    const sheet = screen.getByRole('dialog', { name: strings.voice.recording.title });
    await user.click(within(sheet).getByRole('button', { name: strings.voice.recording.discard }));
    await user.click(
      within(sheet).getByRole('button', { name: strings.voice.recording.confirmDiscard }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: strings.voice.recording.title })).toBeNull(),
    );
    expect(within(dialog()).getByRole('textbox', { name: ps.resonatedLabel })).toHaveValue('');
    expect(transcribeRecording).not.toHaveBeenCalled();
    expect(within(dialog()).queryByRole('status')).toBeNull();
    expect(within(dialog()).getByText(ps.resonatedOptional)).toBeInTheDocument();
  });

  it('shows the dictation error with Tentar de novo when the transcription fails', async () => {
    const user = userEvent.setup();
    vi.mocked(transcribeRecording).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderFlow();
    await openDictation(user);
    await emitChunk();
    const sheet = screen.getByRole('dialog', { name: strings.voice.recording.title });
    const finish = within(sheet).getByRole('button', { name: strings.voice.recording.finish });
    await waitFor(() => expect(finish).toBeEnabled());
    await user.click(finish);
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent(ps.dictationError);
    await user.click(within(sheet).getByRole('button', { name: copy.retry }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: strings.voice.recording.title })).toBeNull(),
    );
    expect(within(dialog()).getByRole('textbox', { name: ps.resonatedLabel })).toHaveValue(
      'Percebi que penso tanto antes de agir\n\nque travo.',
    );
  });
});
