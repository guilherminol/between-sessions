import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import * as aiApi from './api';
import type { AiStatus } from './api';
import { ConsentGate } from './ConsentGate';
import { getAiConsentState, resetAiConsentForTests, useAiConsent } from './useAiConsent';

/** `GET /api/ai/status`: Groq, external, ZDR, no consent yet. */
const STATUS: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: false, at: null },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

const GIVEN: AiStatus = { ...STATUS, consent: { given: true, at: '2026-12-24T10:00:00-03:00' } };

const OPENER = 'Organizar texto';
const consent = strings.ai.consent;

const getAiStatus = () => vi.mocked(aiApi.getAiStatus);
const giveAiConsent = () => vi.mocked(aiApi.giveAiConsent);

/** The element focused when the gate opened, the way an AI button would be. */
function Harness() {
  const { ensure } = useAiConsent();
  return (
    <>
      <button type="button" onClick={() => void ensure()}>
        {OPENER}
      </button>
      <ConsentGate />
    </>
  );
}

/** Opens the gate through the store (the path every AI action takes) and returns the dialog. */
async function openGate(status: AiStatus = STATUS): Promise<HTMLElement> {
  getAiStatus().mockResolvedValueOnce(status);
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole('button', { name: OPENER }));
  return screen.findByRole('alertdialog');
}

function acceptButton(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole('button', { name: consent.accept });
}

/** Only the two consent requests are spied; the provider names and the store stay real. */
beforeEach(() => {
  resetAiConsentForTests();
  vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(STATUS);
  vi.spyOn(aiApi, 'giveAiConsent').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('ConsentGate', () => {
  it('renders nothing while the gate is closed', () => {
    render(<Harness />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(consent.title)).toBeNull();
  });

  it('is a modal alertdialog named by its title and described by the facts and the legal line', async () => {
    const dialog = await openGate();
    expect(dialog).toHaveAccessibleName(consent.title);
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(consent.sendBody));
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(consent.neverBody));
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(consent.legal));
    expect(within(dialog).getByText(consent.eyebrow)).toHaveClass('ai-consent__eyebrow');
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(consent.title);
    expect(dialog).toHaveClass('ai-consent');
  });

  it('shows the three bold-lead facts and the legal line, in order', async () => {
    const dialog = await openGate();
    const paragraphs = Array.from(dialog.querySelectorAll('p')).map((p) => p.textContent);
    expect(paragraphs).toEqual([
      `${consent.sendTitle} ${consent.sendBody}`,
      `${consent.whoTitle} ${interpolate(consent.whoBodyExternal, { provider: 'Groq API' })}`,
      `${consent.neverTitle} ${consent.neverBody}`,
      consent.legal,
    ]);
    const leads = Array.from(dialog.querySelectorAll('strong')).map((lead) => lead.textContent);
    expect(leads).toEqual([consent.sendTitle, consent.whoTitle, consent.neverTitle]);
    expect(dialog.querySelector('.ai-consent__legal')).toHaveTextContent(consent.legal);
  });

  it('names the external provider (status.local false): API externa sem retenção de dados', async () => {
    const external = await openGate(STATUS);
    expect(external).toHaveTextContent(
      'Groq API, API externa sem retenção de dados. Você pode trocar o provedor nos Ajustes.',
    );
    expect(external).not.toHaveTextContent('rodando no seu próprio servidor');
  });

  it('follows status.local: the who sentence switches to the local copy naming the provider', async () => {
    const local: AiStatus = { ...STATUS, provider: 'ollama-local', local: true, zdr: false };
    getAiStatus().mockResolvedValueOnce(local);
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: OPENER }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Ollama (local), rodando no seu próprio servidor. Nada sai daqui.',
    );
    expect(dialog).not.toHaveTextContent('API externa sem retenção');
  });

  it('lands focus on Entendi e autorizo and wraps Tab inside the gate', async () => {
    const user = userEvent.setup();
    getAiStatus().mockResolvedValue(STATUS);
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: OPENER }));
    const dialog = await screen.findByRole('alertdialog');
    const accept = acceptButton(dialog);
    expect(document.activeElement).toBe(accept);
    await user.tab();
    expect(document.activeElement).toBe(
      within(dialog).getByRole('button', { name: consent.decline }),
    );
    await user.tab();
    expect(document.activeElement).toBe(accept);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(
      within(dialog).getByRole('button', { name: consent.decline }),
    );
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(within(dialog).getByRole('button', { name: consent.accept })).toHaveClass(
      'btn--primary',
    );
  });

  it('Escape declines: the gate closes, nothing is sent and focus returns to the opener', async () => {
    const user = userEvent.setup();
    getAiStatus().mockResolvedValue(STATUS);
    render(<Harness />);
    const opener = screen.getByRole('button', { name: OPENER });
    await user.click(opener);
    await screen.findByRole('alertdialog');
    expect(document.activeElement).not.toBe(opener);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(getAiConsentState().gateOpen).toBe(false);
    expect(giveAiConsent()).not.toHaveBeenCalled();
    expect(getAiConsentState().given).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('Agora não declines: the gate closes and focus returns to the opener', async () => {
    const user = userEvent.setup();
    getAiStatus().mockResolvedValue(STATUS);
    render(<Harness />);
    const opener = screen.getByRole('button', { name: OPENER });
    await user.click(opener);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: consent.decline }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(giveAiConsent()).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('Entendi e autorizo records the consent, closes the gate and authorizes', async () => {
    const user = userEvent.setup();
    getAiStatus().mockResolvedValueOnce(STATUS).mockResolvedValue(GIVEN);
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: OPENER }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(acceptButton(dialog));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(giveAiConsent()).toHaveBeenCalledTimes(1);
    expect(getAiConsentState().given).toBe(true);
    expect(getAiConsentState().status).toEqual(GIVEN);
  });

  it('shows aria-busy and Registrando… while saving; both buttons wait and Escape is ignored', async () => {
    let release!: () => void;
    giveAiConsent().mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    getAiStatus().mockResolvedValue(STATUS);
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: OPENER }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).not.toHaveAttribute('aria-busy');
    await user.click(acceptButton(dialog));
    const busy = within(dialog).getByRole('button', { name: consent.saving });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toBeDisabled();
    expect(busy).toHaveClass('btn--primary');
    expect(within(dialog).getByRole('button', { name: consent.decline })).toBeDisabled();
    expect(dialog).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button', { name: consent.accept })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('a failed request keeps the gate open with the error copy and nothing authorized; the patient can still decline', async () => {
    giveAiConsent().mockRejectedValueOnce(new ApiError(0, 'network error'));
    getAiStatus().mockResolvedValue(STATUS);
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: OPENER });
    await user.click(opener);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(acceptButton(dialog));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(consent.error);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(consent.error));
    expect(getAiConsentState().given).toBe(false);
    expect(getAiConsentState().error).toBe(true);
    expect(within(dialog).getByRole('button', { name: consent.accept })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: consent.decline }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getAiConsentState().given).toBe(false);
  });

  it('is driven by the store: two mounted gates never disagree and close together', async () => {
    const user = userEvent.setup();
    getAiStatus().mockResolvedValue(STATUS);
    render(
      <>
        <Harness />
        <ConsentGate />
      </>,
    );
    await user.click(screen.getByRole('button', { name: OPENER }));
    expect(await screen.findAllByRole('alertdialog')).toHaveLength(2);
    await user.click(acceptButton(screen.getAllByRole('alertdialog')[0] as HTMLElement));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(giveAiConsent()).toHaveBeenCalledTimes(1);
  });
});

describe('ai.css', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/ai/ai.css'), 'utf8');

  it('highlights the consent card with the 2 px primary border and a serif title, tokens only', () => {
    expect(css).toMatch(/\.ai-consent\s*\{[^}]*border:\s*2px solid var\(--color-primary\)/);
    expect(css).toMatch(/\.ai-consent__title\s*\{[^}]*font-family:\s*var\(--font-serif\)/);
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
  });

  it('keeps 44 px touch targets on the gate buttons and the crisis link color on a token', () => {
    expect(css).toMatch(/\.ai-consent__row \.btn\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.ai-crisis__body a\s*\{[^}]*color:\s*var\(--color-primary-text\)/);
    expect(css).toMatch(/\.ai-crisis\s*\{[^}]*background:\s*var\(--color-surface-subtle\)/);
  });
});
