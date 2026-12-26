import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';

import { QuestionsDrawer, type QuestionsDrawerProps } from './QuestionsDrawer';

const n = strings.notes;
const QUESTIONS = [
  'O que você percebeu nesse momento?',
  'O que ajudou você a seguir depois disso?',
];

const GIVEN: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

function renderDrawer(props: Partial<QuestionsDrawerProps> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <>
      <QuestionsDrawer
        noteId={7}
        saved={null}
        savedAt={null}
        provider="groq"
        given={null}
        onClose={onClose}
        onSaved={onSaved}
        {...props}
      />
      <ConsentGate />
    </>,
  );
  return { onClose, onSaved };
}

describe('QuestionsDrawer (C8)', () => {
  beforeEach(() => {
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(GIVEN);
    vi.spyOn(aiApi, 'askQuestions').mockResolvedValue({
      ok: true,
      value: { questions: QUESTIONS },
    });
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('is a modal dialog named Pergunta IA with the empty state and no chat input', async () => {
    renderDrawer();
    const dialog = await screen.findByRole('dialog', { name: n.askTitle });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText(n.askEmptyBody)).toBeInTheDocument();
    expect(within(dialog).getByText(n.askContext)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: n.askGenerate })).toBeEnabled();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(within(dialog).queryByRole('searchbox')).toBeNull();
    expect(within(dialog).queryByRole('list', { name: n.askLabel })).toBeNull();
    expect(aiApi.askQuestions).not.toHaveBeenCalled();
  });

  it('✦ Gerar perguntas asks consent, calls askQuestions(7) and lists the questions with the saved line', async () => {
    const { onSaved } = renderDrawer();
    const generate = await screen.findByRole('button', { name: n.askGenerate });
    await userEvent.click(generate);
    await waitFor(() => expect(aiApi.getAiStatus).toHaveBeenCalledTimes(1));
    const list = await screen.findByRole('list', { name: n.askLabel });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(QUESTIONS);
    expect(within(list).getAllByRole('listitem')[0]).toHaveClass('q__item');
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/^Salvas em .+ · geradas por Groq API$/);
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(vi.mocked(onSaved).mock.calls[0]![0]).toEqual(QUESTIONS);
    expect(
      within(screen.getByRole('dialog', { name: n.askTitle })).getByRole('button', {
        name: n.askRegenerate,
      }),
    ).toBeEnabled();
  });

  it('Gerar novas perguntas replaces the saved questions with the new answer', async () => {
    vi.mocked(aiApi.askQuestions).mockResolvedValueOnce({
      ok: true,
      value: { questions: ['O que veio depois disso?'] },
    });
    const { onSaved } = renderDrawer({ saved: QUESTIONS, savedAt: '2026-12-20T10:00:00Z' });
    await userEvent.click(await screen.findByRole('button', { name: n.askRegenerate }));
    const list = await screen.findByRole('list', { name: n.askLabel });
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual(['O que veio depois disso?']),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows the questions saved on the note on open, without a new call', async () => {
    renderDrawer({ saved: QUESTIONS, savedAt: '2026-12-20T10:00:00Z' });
    const list = await screen.findByRole('list', { name: n.askLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Groq API');
    expect(aiApi.askQuestions).not.toHaveBeenCalled();
  });

  it('crisis replaces everything with the CVV block: no questions, no generate button', async () => {
    vi.mocked(aiApi.askQuestions).mockResolvedValue({ ok: false, reason: 'crisis' });
    renderDrawer({ given: true });
    await userEvent.click(await screen.findByRole('button', { name: n.askGenerate }));
    const block = await screen.findByRole('region', { name: strings.ai.crisis.title });
    expect(block).toHaveTextContent('188');
    expect(within(block).getByRole('link', { name: strings.ai.crisis.phone })).toHaveAttribute(
      'href',
      'tel:188',
    );
    expect(screen.queryByRole('list', { name: n.askLabel })).toBeNull();
    expect(screen.queryByRole('button', { name: n.askGenerate })).toBeNull();
    expect(screen.queryByRole('button', { name: n.askRegenerate })).toBeNull();
  });

  it('refused and error answers show their copy and keep the drawer usable', async () => {
    vi.mocked(aiApi.askQuestions)
      .mockResolvedValueOnce({ ok: false, reason: 'refused' })
      .mockResolvedValueOnce({ ok: false, reason: 'error' });
    renderDrawer({ given: true });
    await userEvent.click(await screen.findByRole('button', { name: n.askGenerate }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.ai.status.refused);
    await userEvent.click(screen.getByRole('button', { name: n.askGenerate }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.error),
    );
    expect(screen.getByRole('button', { name: n.askGenerate })).toBeEnabled();
  });

  it('disabled with the consentRequired hint once consent was declined', async () => {
    renderDrawer({ given: false });
    const generate = await screen.findByRole('button', { name: n.askGenerate });
    expect(generate).toBeDisabled();
    expect(screen.getByText(strings.ai.status.consentRequired)).toHaveAttribute('role', 'alert');
    await userEvent.click(generate);
    expect(aiApi.askQuestions).not.toHaveBeenCalled();
  });

  it('busy keeps the button with aria-busy and Gerando…; Escape closes with focus back on nothing stuck', async () => {
    let release!: (value: Awaited<ReturnType<typeof aiApi.askQuestions>>) => void;
    vi.mocked(aiApi.askQuestions).mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { onClose } = renderDrawer({ given: true });
    const generate = await screen.findByRole('button', { name: n.askGenerate });
    await userEvent.click(generate);
    await waitFor(() => expect(generate).toHaveAttribute('aria-busy', 'true'));
    expect(generate).toHaveTextContent(n.askGenerating);
    expect(generate).toBeDisabled();
    await act(async () => {
      release({ ok: true, value: { questions: QUESTIONS } });
    });
    await screen.findByRole('list', { name: n.askLabel });
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
