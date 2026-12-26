import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus, LocalPattern } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { PatternRadar, type PatternRadarProps } from './PatternRadar';

const n = strings.notes;

const GIVEN: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

const LOCAL: LocalPattern[] = [
  {
    kind: 'tag',
    tag: 'Ansiedade',
    count: 3,
    weeks: 4,
    note_ids: [3, 4, 5],
    notes: [
      { id: 3, title: 'Cena de série e a busca por certeza' },
      { id: 4, title: 'Ansiedade antes da reunião' },
      { id: 5, title: 'Peito apertado na terça' },
    ],
  },
  {
    kind: 'linked',
    tag: '',
    count: 1,
    weeks: 1,
    note_ids: [9],
    notes: [{ id: 9, title: 'Culpa no domingo' }],
  },
];

function renderRadar(props: Partial<PatternRadarProps> = {}) {
  const onOpenNote = vi.fn();
  render(<PatternRadar noteId={7} given={null} onOpenNote={onOpenNote} {...props} />);
  return { onOpenNote };
}

describe('PatternRadar (C6, hybrid)', () => {
  beforeEach(() => {
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(GIVEN);
    vi.spyOn(aiApi, 'localPatterns').mockResolvedValue({ ok: true, value: { local: LOCAL } });
    vi.spyOn(aiApi, 'synthesizePattern').mockResolvedValue({
      ok: true,
      value: {
        local: LOCAL,
        synth: 'Ansiedade e trabalho aparecem juntos nas últimas semanas.',
        note_ids: [3, 4],
        related: [
          { id: 3, title: 'Cena de série e a busca por certeza' },
          { id: 4, title: 'Ansiedade antes da reunião' },
        ],
      },
    });
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('on open reads the local recurrences through the GET and never calls the provider', async () => {
    renderRadar();
    const section = await screen.findByRole('region', { name: n.radarTitle });
    expect(section).toHaveClass('radar');
    expect(aiApi.localPatterns).toHaveBeenCalledWith(7);
    expect(aiApi.synthesizePattern).not.toHaveBeenCalled();
    expect(aiApi.getAiStatus).not.toHaveBeenCalled(); // the local part needs no consent
    const list = within(section).getByRole('list', { name: n.radarLocalLabel });
    const lines = within(list).getAllByRole('listitem');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent(
      interpolate(n.radarTagWeeksOther, { tag: 'Ansiedade', n: 3, weeks: 4 }),
    );
    expect(lines[1]).toHaveTextContent(interpolate(n.radarLinkedToOne, { n: 1 }));
    expect(within(section).getByRole('button', { name: n.radarSynthesize })).toBeEnabled();
    // No synthesis before the tap.
    expect(screen.queryByText(n.radarRelated)).toBeNull();
  });

  it('`ver` opens the first note of the recurrence and a linked title opens that note', async () => {
    const { onOpenNote } = renderRadar();
    const section = await screen.findByRole('region', { name: n.radarTitle });
    // `ver` names the note it opens and keeps its visible text inside the name (axe rule).
    await userEvent.click(
      within(section).getByRole('button', {
        name: interpolate(n.radarSeeNote, { title: 'Cena de série e a busca por certeza' }),
      }),
    );
    expect(onOpenNote).toHaveBeenCalledWith(3);
    expect(within(section).getByText(n.radarSee)).toBeVisible(); // the visible text stays `ver`
    await userEvent.click(
      within(section).getByRole('button', {
        name: interpolate(n.radarOpenNote, { title: 'Culpa no domingo' }),
      }),
    );
    expect(onOpenNote).toHaveBeenCalledWith(9);
  });

  it('✦ Sintetizar padrão asks consent, calls synthesizePattern(7) and shows the serif synthesis with the related links', async () => {
    const { onOpenNote } = renderRadar();
    const section = await screen.findByRole('region', { name: n.radarTitle });
    const button = within(section).getByRole('button', { name: n.radarSynthesize });
    await userEvent.click(button);
    await waitFor(() => expect(aiApi.getAiStatus).toHaveBeenCalledTimes(1));
    const synth = await within(section).findByText(
      'Ansiedade e trabalho aparecem juntos nas últimas semanas.',
    );
    expect(synth).toHaveClass('radar__synth');
    expect(within(section).getByText(n.radarRelated)).toBeInTheDocument();
    await userEvent.click(
      within(section).getByRole('button', {
        name: interpolate(n.radarOpenNote, { title: 'Ansiedade antes da reunião' }),
      }),
    );
    expect(onOpenNote).toHaveBeenCalledWith(4);
    expect(aiApi.synthesizePattern).toHaveBeenCalledTimes(1);
    expect(button).not.toHaveAttribute('aria-busy');
  });

  it('busy keeps the button with aria-busy and Sintetizando…', async () => {
    let release!: (value: Awaited<ReturnType<typeof aiApi.synthesizePattern>>) => void;
    vi.mocked(aiApi.synthesizePattern).mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    renderRadar({ given: true });
    const button = await screen.findByRole('button', { name: n.radarSynthesize });
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    expect(button).toHaveTextContent(n.radarSynthesizing);
    expect(button).toBeDisabled();
    release({ ok: true, value: { local: LOCAL, synth: 'ok', note_ids: [], related: [] } });
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  });

  it('a note without recurrences shows radarNothing and the synthesis button still works', async () => {
    vi.mocked(aiApi.localPatterns).mockResolvedValue({ ok: true, value: { local: [] } });
    renderRadar({ given: true });
    const section = await screen.findByRole('region', { name: n.radarTitle });
    expect(within(section).getByText(n.radarNothing)).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: n.radarSynthesize }));
    await waitFor(() => expect(aiApi.synthesizePattern).toHaveBeenCalledWith(7));
  });

  it('crisis, refused and error answers', async () => {
    vi.mocked(aiApi.synthesizePattern)
      .mockResolvedValueOnce({ ok: false, reason: 'crisis' })
      .mockResolvedValueOnce({ ok: false, reason: 'refused' })
      .mockResolvedValueOnce({ ok: false, reason: 'error' });
    renderRadar({ given: true });
    const section = await screen.findByRole('region', { name: n.radarTitle });
    const button = within(section).getByRole('button', { name: n.radarSynthesize });
    await userEvent.click(button);
    expect(await screen.findByRole('region', { name: strings.ai.crisis.title })).toHaveTextContent(
      '188',
    );
    expect(screen.queryByText(n.radarRelated)).toBeNull();
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.refused),
    );
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.error),
    );
    // The local lines stay in every case.
    expect(within(section).getByRole('list', { name: n.radarLocalLabel })).toBeInTheDocument();
  });

  it('disabled with the consentRequired hint once consent was declined', async () => {
    renderRadar({ given: false });
    const section = await screen.findByRole('region', { name: n.radarTitle });
    const button = within(section).getByRole('button', { name: n.radarSynthesize });
    expect(button).toBeDisabled();
    // One hint per sheet: the ✦ row above carries it, the radar does not repeat the alert.
    expect(within(section).queryByText(strings.ai.status.consentRequired)).toBeNull();
    await userEvent.click(button);
    expect(aiApi.synthesizePattern).not.toHaveBeenCalled();
  });

  it('a failed local read shows radarNothing quietly (the radar is free, never an error)', async () => {
    vi.mocked(aiApi.localPatterns).mockResolvedValue({ ok: false, reason: 'error' });
    renderRadar({ given: true });
    const section = await screen.findByRole('region', { name: n.radarTitle });
    expect(within(section).getByText(n.radarNothing)).toBeInTheDocument();
    expect(within(section).queryByRole('alert')).toBeNull();
  });
});
