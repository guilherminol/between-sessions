import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';

import { AiActions, type AiActionsProps } from './AiActions';

const n = strings.notes;
const TEXT = '  Percebi que penso tanto   antes de agir\nque travo.  ';

const GIVEN: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderActions(props: Partial<AiActionsProps> = {}) {
  const onPreview = vi.fn();
  const onRewrite = vi.fn();
  const onTags = vi.fn();
  // The sheet mounts the gate next to the row; the store opens it on a missing consent.
  render(
    <>
      <AiActions
        noteId={7}
        text={TEXT}
        given={null}
        onPreview={onPreview}
        onRewrite={onRewrite}
        onTags={onTags}
        {...props}
      />
      <ConsentGate />
    </>,
  );
  return { onPreview, onRewrite, onTags };
}

describe('AiActions (C3)', () => {
  beforeEach(() => {
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(GIVEN);
    vi.spyOn(aiApi, 'organizeText').mockResolvedValue({ ok: true, value: { body: 'ok' } });
    vi.spyOn(aiApi, 'rewriteText').mockResolvedValue({ ok: true, value: { body: 'ok' } });
    vi.spyOn(aiApi, 'suggestTags').mockResolvedValue({ ok: true, value: { tags: [] } });
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('renders ✦ Organizar texto and ✦ Sugerir tags under the note text', () => {
    renderActions({ given: true });
    expect(screen.getByRole('button', { name: n.aiOrganize })).toBeEnabled();
    expect(screen.getByRole('button', { name: n.aiTags })).toBeEnabled();
    expect(screen.queryByText(strings.ai.status.consentRequired)).toBeNull();
  });

  it('without consent both are disabled with the consentRequired hint and a tap makes no request', async () => {
    renderActions({ given: false });
    const organize = screen.getByRole('button', { name: n.aiOrganize });
    const tags = screen.getByRole('button', { name: n.aiTags });
    expect(organize).toBeDisabled();
    expect(tags).toBeDisabled();
    expect(screen.getByText(strings.ai.status.consentRequired)).toHaveAttribute('role', 'alert');
    await userEvent.click(organize);
    await userEvent.click(tags);
    expect(aiApi.organizeText).not.toHaveBeenCalled();
    expect(aiApi.suggestTags).not.toHaveBeenCalled();
  });

  it('a tap asks the consent store first, then calls organizeText(7, text); busy keeps the size with aria-busy and Organizando…', async () => {
    const pending = deferred<Awaited<ReturnType<typeof aiApi.organizeText>>>();
    vi.spyOn(aiApi, 'organizeText').mockReturnValue(pending.promise);
    const { onPreview } = renderActions();
    const organize = screen.getByRole('button', { name: n.aiOrganize });
    await userEvent.click(organize);
    await waitFor(() => expect(organize).toHaveAttribute('aria-busy', 'true'));
    expect(organize).toHaveTextContent(n.aiOrganizing);
    expect(organize).toBeDisabled();
    expect(aiApi.getAiStatus).toHaveBeenCalledTimes(1); // ensure() resolved the unknown state
    await waitFor(() => expect(aiApi.organizeText).toHaveBeenCalledWith(7, TEXT));
    await act(async () => {
      pending.resolve({
        ok: true,
        value: { body: 'Percebi que penso tanto antes de agir que travo.' },
      });
    });
    await waitFor(() =>
      expect(onPreview).toHaveBeenCalledWith('Percebi que penso tanto antes de agir que travo.'),
    );
    expect(organize).not.toHaveAttribute('aria-busy');
    expect(organize).toHaveTextContent(n.aiOrganize);
  });

  it('a declined consent (ensure → false) makes no request and shows nothing', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({
      ...GIVEN,
      consent: { given: false, at: null },
    });
    const { onPreview } = renderActions();
    await userEvent.click(screen.getByRole('button', { name: n.aiOrganize }));
    const gate = await screen.findByRole('alertdialog', { name: strings.ai.consent.title });
    await userEvent.click(within(gate).getByRole('button', { name: strings.ai.consent.decline }));
    await waitFor(() => expect(gate).not.toBeInTheDocument());
    expect(aiApi.organizeText).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('crisis shows the CVV block instead of a preview', async () => {
    vi.spyOn(aiApi, 'organizeText').mockResolvedValue({ ok: false, reason: 'crisis' });
    const { onPreview } = renderActions({ given: true });
    await userEvent.click(screen.getByRole('button', { name: n.aiOrganize }));
    const block = await screen.findByRole('region', { name: strings.ai.crisis.title });
    expect(block).toHaveTextContent('188');
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('refused and error answers show their status copy as alerts', async () => {
    vi.spyOn(aiApi, 'organizeText')
      .mockResolvedValueOnce({ ok: false, reason: 'refused' })
      .mockResolvedValueOnce({ ok: false, reason: 'error' });
    renderActions({ given: true });
    const organize = screen.getByRole('button', { name: n.aiOrganize });
    await userEvent.click(organize);
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.ai.status.refused);
    await userEvent.click(organize);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.error),
    );
  });

  it('a note over the organize cap shows aiTooLong without calling', async () => {
    vi.spyOn(aiApi, 'organizeText');
    renderActions({ given: true, text: 'x'.repeat(6001) });
    expect(screen.getByText(n.aiTooLong)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: n.aiOrganize }));
    expect(aiApi.organizeText).not.toHaveBeenCalled();
  });

  // --- ✦ Reescrever (Phase 4 polish): the second preview action, same door, same outcomes ---

  it('renders ✦ Reescrever between ✦ Organizar texto and ✦ Sugerir tags', () => {
    renderActions({ given: true });
    const row = screen.getByRole('group', { name: n.aiActionsLabel });
    expect(
      within(row)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([n.aiOrganize, n.aiRewrite, n.aiTags]);
    expect(within(row).getByRole('button', { name: n.aiRewrite })).toBeEnabled();
    expect(n.aiRewrite.startsWith('✦ Reescrever')).toBe(true);
  });

  it('✦ Reescrever asks the consent store first, calls rewriteText(7, text) and hands the body to the sheet; busy is Reescrevendo… with aria-busy', async () => {
    const pending = deferred<Awaited<ReturnType<typeof aiApi.rewriteText>>>();
    vi.spyOn(aiApi, 'rewriteText').mockReturnValue(pending.promise);
    const { onRewrite } = renderActions();
    const rewrite = screen.getByRole('button', { name: n.aiRewrite });
    await userEvent.click(rewrite);
    await waitFor(() => expect(rewrite).toHaveAttribute('aria-busy', 'true'));
    expect(rewrite).toHaveTextContent(n.aiRewriting);
    expect(rewrite).toBeDisabled();
    expect(aiApi.getAiStatus).toHaveBeenCalledTimes(1); // ensure() resolved the unknown state
    await waitFor(() => expect(aiApi.rewriteText).toHaveBeenCalledWith(7, TEXT));
    await act(async () => {
      pending.resolve({ ok: true, value: { body: 'Hoje eu percebo que penso demais e travo.' } });
    });
    await waitFor(() =>
      expect(onRewrite).toHaveBeenCalledWith('Hoje eu percebo que penso demais e travo.'),
    );
    expect(rewrite).not.toHaveAttribute('aria-busy');
    expect(rewrite).toHaveTextContent(n.aiRewrite);
    expect(aiApi.organizeText).not.toHaveBeenCalled();
    expect(aiApi.suggestTags).not.toHaveBeenCalled();
  });

  it('without consent ✦ Reescrever is disabled with the hint and a tap makes no request', async () => {
    renderActions({ given: false });
    const rewrite = screen.getByRole('button', { name: n.aiRewrite });
    expect(rewrite).toBeDisabled();
    expect(screen.getByText(strings.ai.status.consentRequired)).toHaveAttribute('role', 'alert');
    await userEvent.click(rewrite);
    expect(aiApi.rewriteText).not.toHaveBeenCalled();
  });

  it('✦ Reescrever shows the CVV block on a crisis answer and the status copy on a refusal', async () => {
    vi.spyOn(aiApi, 'rewriteText')
      .mockResolvedValueOnce({ ok: false, reason: 'crisis' })
      .mockResolvedValueOnce({ ok: false, reason: 'refused' });
    const { onRewrite } = renderActions({ given: true });
    const rewrite = screen.getByRole('button', { name: n.aiRewrite });
    await userEvent.click(rewrite);
    const block = await screen.findByRole('region', { name: strings.ai.crisis.title });
    expect(block).toHaveTextContent('188');
    expect(onRewrite).not.toHaveBeenCalled();
    await userEvent.click(rewrite);
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.ai.status.refused);
  });

  it('a note over the cap shows aiTooLong for the rewrite too, without calling', async () => {
    vi.spyOn(aiApi, 'rewriteText');
    renderActions({ given: true, text: 'x'.repeat(6001) });
    expect(screen.getByText(n.aiTooLong)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: n.aiRewrite }));
    expect(aiApi.rewriteText).not.toHaveBeenCalled();
  });

  it('✦ Sugerir tags calls suggestTags(7) and hands the tags to the sheet', async () => {
    vi.spyOn(aiApi, 'suggestTags').mockResolvedValue({
      ok: true,
      value: { tags: ['Ansiedade', 'Trabalho'] },
    });
    const { onTags } = renderActions({ given: true });
    const tags = screen.getByRole('button', { name: n.aiTags });
    await userEvent.click(tags);
    await waitFor(() => expect(aiApi.suggestTags).toHaveBeenCalledWith(7));
    await waitFor(() => expect(onTags).toHaveBeenCalledWith(['Ansiedade', 'Trabalho']));
    expect(tags).toHaveTextContent(n.aiTags);
  });
});
