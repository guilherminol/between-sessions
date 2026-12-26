import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { getAiConsentState, resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { AiCard } from './AiCard';

const s = strings.ai.settings;

/** The same Intl shape the card uses for `Autorizado em {date}` (the sketch: "24 de dez."). */
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
function shortDate(iso: string): string {
  return SHORT_DATE.format(new Date(iso));
}

/** `GET /api/ai/status`: Groq with ZDR, consent given today, transcription on OpenAI. */
const GIVEN: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'openai', model: 'whisper-1', local: false },
};

const NONE: AiStatus = { ...GIVEN, consent: { given: false, at: null } };

beforeEach(() => {
  resetAiConsentForTests();
  vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(GIVEN);
  vi.spyOn(aiApi, 'revokeAiConsent').mockResolvedValue(undefined);
  vi.spyOn(aiApi, 'giveAiConsent').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

/** The card as Ajustes mounts it: next to the gate, which `Autorizar a IA` opens. */
function renderCard() {
  return render(
    <>
      <AiCard />
      <ConsentGate />
    </>,
  );
}

async function card(): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { level: 3, name: s.title });
  const section = heading.closest('section');
  if (!(section instanceof HTMLElement)) throw new Error('no card section');
  return section;
}

/** The three transparency rows by label, in order: provider, transcription, consent. */
function rows(card: HTMLElement): [HTMLElement, HTMLElement, HTMLElement] {
  const row = (label: string): HTMLElement => {
    const cell = within(card).getByText(label);
    const found = cell.closest('.ai-card__row');
    if (!(found instanceof HTMLElement)) throw new Error(`no row for ${label}`);
    return found;
  };
  return [row(s.providerLabel), row(s.sttLabel), row(s.consentLabel)];
}

function rowValue(row: HTMLElement): string {
  return row.querySelector('.ai-card__value')?.textContent ?? '';
}

async function openConfirm(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  renderCard();
  await card();
  await user.click(screen.getByRole('button', { name: s.revoke }));
  return screen.findByRole('alertdialog');
}

describe('AiCard', () => {
  it('renders Inteligência artificial with the provider row (Groq API + ZDR badge), the transcription row and the authorized consent row', async () => {
    renderCard();
    const section = await card();
    expect(section).toHaveClass('panel', 'ai-card');
    expect(within(section).getByText(s.hint)).toBeInTheDocument();
    const [provider, stt, consent] = rows(section);
    expect(within(provider).getByText('Groq API')).toHaveClass('ai-card__name');
    expect(within(provider).getByText(s.badgeExternalZdr)).toHaveClass('ai-card__badge');
    expect(within(stt).getByText('OpenAI')).toBeInTheDocument();
    // The status carries no ZDR flag for transcription: the badge stays neutral, never a claim
    expect(within(stt).getByText(s.badgeExternal)).toHaveClass('ai-card__badge');
    expect(rowValue(consent)).toBe(
      interpolate(s.consentGiven, { date: shortDate('2026-12-24T10:00:00-03:00') }),
    );
    expect(rowValue(consent)).toBe('Autorizado em 24 de dez.');
    expect(screen.getByRole('button', { name: s.revoke })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.authorize })).toBeNull();
  });

  it('reads local: true as Local · nada sai do servidor and names the local provider', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({
      ...GIVEN,
      provider: 'ollama-local',
      local: true,
      zdr: false,
      stt: { provider: 'faster-whisper-local', model: 'large-v3', local: true },
    });
    renderCard();
    const [provider, stt] = rows(await card());
    expect(within(provider).getByText('Ollama (local)')).toBeInTheDocument();
    expect(within(provider).getByText(s.badgeLocal)).toHaveClass(
      'ai-card__badge',
      'ai-card__badge--local',
    );
    expect(within(stt).getByText(s.badgeLocal)).toHaveClass(
      'ai-card__badge',
      'ai-card__badge--local',
    );
  });

  it('an unknown provider code falls back to the neutral badge (PRV-04 boundary)', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({ ...GIVEN, provider: 'azure-openai' });
    renderCard();
    const [provider] = rows(await card());
    expect(within(provider).getByText('azure-openai')).toBeInTheDocument();
    expect(within(provider).getByText(s.badgeExternal)).toHaveClass('ai-card__badge');
    expect(within(provider).queryByText(s.badgeExternalZdr)).toBeNull();
  });

  it('shows Ainda não autorizado when at is null and consent was never given, with Autorizar a IA', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue(NONE);
    renderCard();
    const [, , consent] = rows(await card());
    expect(rowValue(consent)).toBe(s.consentNone);
    expect(screen.getByRole('button', { name: s.authorize })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.revoke })).toBeNull();
  });

  it('Autorizar a IA opens the ConsentGate (C1) and closes it once consent is recorded', async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiStatus).mockResolvedValue(NONE);
    renderCard();
    await card();
    await user.click(screen.getByRole('button', { name: s.authorize }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAccessibleName(strings.ai.consent.title);
    vi.mocked(aiApi.getAiStatus).mockResolvedValue(GIVEN);
    await user.click(within(dialog).getByRole('button', { name: strings.ai.consent.accept }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aiApi.giveAiConsent).toHaveBeenCalledTimes(1);
    expect(getAiConsentState().given).toBe(true);
    expect(await screen.findByRole('button', { name: s.revoke })).toBeInTheDocument();
  });

  it('shows Carregando… while the status loads', async () => {
    let release!: (status: AiStatus) => void;
    vi.mocked(aiApi.getAiStatus).mockImplementationOnce(
      () =>
        new Promise<AiStatus>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    renderCard();
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(screen.queryByRole('button', { name: s.authorize })).toBeNull();
    await act(async () => {
      release(GIVEN);
    });
    expect(screen.getByRole('button', { name: s.revoke })).toBeInTheDocument();
  });

  it('a failed status load shows the error copy with Tentar de novo, which loads again', async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiStatus).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderCard();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(strings.ai.status.error);
    expect(screen.getByRole('button', { name: strings.common.retry })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: strings.common.retry }));
    expect(screen.getByRole('button', { name: s.revoke })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Revogar consentimento opens the inline alertdialog (Revogar o uso de IA?) with focus on Cancelar', async () => {
    const user = userEvent.setup();
    const confirm = await openConfirm(user);
    expect(confirm).toHaveAccessibleName(s.revokeTitle);
    expect(confirm).toHaveAccessibleDescription(s.revokeBody);
    expect(confirm).toHaveTextContent(s.revokeBody);
    expect(confirm).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).toBe(
      within(confirm).getByRole('button', { name: strings.common.cancel }),
    );
    expect(within(confirm).getByRole('button', { name: s.revokeConfirm })).toHaveClass(
      'btn--danger',
    );
    expect(screen.queryByRole('button', { name: s.revoke })).toBeNull();
  });

  it('Cancelar and Escape keep the consent and return focus to Revogar consentimento', async () => {
    const user = userEvent.setup();
    const confirm = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(aiApi.revokeAiConsent).not.toHaveBeenCalled();
    const revoke = screen.getByRole('button', { name: s.revoke });
    expect(document.activeElement).toBe(revoke);
    await user.click(revoke);
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(aiApi.revokeAiConsent).not.toHaveBeenCalled();
    // the actions row re-mounts with the confirm gone: focus is on the revoke action again
    expect(document.activeElement).toBe(screen.getByRole('button', { name: s.revoke }));
    expect(
      within(await card()).getByText(interpolate(s.consentGiven, { date: '24 de dez.' })),
    ).toBeInTheDocument();
  });

  it('Revogar calls revokeAiConsent, shows Revogado em {date} and offers Autorizar a IA', async () => {
    const user = userEvent.setup();
    // given on mount; the status after the revoke answers not given (at null), as the server does
    vi.mocked(aiApi.getAiStatus).mockResolvedValueOnce(GIVEN).mockResolvedValue(NONE);
    const confirm = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(aiApi.revokeAiConsent).toHaveBeenCalledTimes(1);
    const [, , consent] = rows(await card());
    expect(rowValue(consent)).toBe(
      interpolate(s.consentRevoked, { date: shortDate(new Date().toISOString()) }),
    );
    expect(rowValue(consent)).toMatch(/^Revogado em \d{1,2} de /);
    expect(getAiConsentState().given).toBe(false);
    const authorize = screen.getByRole('button', { name: s.authorize });
    expect(authorize).toBeInTheDocument();
    expect(document.activeElement).toBe(authorize);
  });

  it('shows the revoke timestamp of the server when it sends one', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({
      ...NONE,
      consent: { given: false, at: null, revoked_at: '2026-12-20T09:00:00-03:00' },
    });
    renderCard();
    const [, , consent] = rows(await card());
    expect(rowValue(consent)).toBe(
      interpolate(s.consentRevoked, { date: shortDate('2026-12-20T09:00:00-03:00') }),
    );
  });

  it('a failed revoke keeps the confirm open with the error copy and the consent; Cancelar still works', async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.revokeAiConsent).mockRejectedValueOnce(new ApiError(0, 'network error'));
    const confirm = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(strings.ai.status.error);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(getAiConsentState().given).toBe(true);
    expect(within(confirm).getByRole('button', { name: strings.common.cancel })).toBeEnabled();
    await user.click(within(confirm).getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('waits while the revoke is in flight: aria-busy, both buttons disabled, Escape ignored', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.mocked(aiApi.revokeAiConsent).mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    vi.mocked(aiApi.getAiStatus).mockResolvedValueOnce(GIVEN).mockResolvedValue(NONE);
    const confirm = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(within(confirm).getByRole('button', { name: s.revokeConfirm })).toBeDisabled();
    expect(within(confirm).getByRole('button', { name: strings.common.cancel })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('button', { name: s.authorize })).toBeInTheDocument();
  });
});

describe('settings.css · IA card', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/settings/settings.css'), 'utf8');

  it('keeps the Ajustes rhythm (24 px between cards) and uses design tokens only', () => {
    expect(css).toMatch(/\.settings\s*\{[^}]*gap:\s*var\(--space-6\)/);
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
  });

  it('colors the badges per the UI spec: secondary for external, primary for local; 44 px revoke action', () => {
    expect(css).toMatch(
      /\.ai-card__badge\s*\{[^}]*color:\s*var\(--color-secondary-text\)[^}]*background:\s*var\(--color-secondary-soft\)/s,
    );
    expect(css).toMatch(
      /\.ai-card__badge--local\s*\{[^}]*color:\s*var\(--color-primary-text\)[^}]*background:\s*var\(--color-primary-soft\)/s,
    );
    expect(css).toMatch(/\.ai-card__revoke\s*\{[^}]*min-height:\s*44px/s);
  });
});
