import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AiStatus } from '@/features/ai/api';
import * as aiApi from '@/features/ai/api';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { TransparencyDrawer } from './TransparencyDrawer';

const p = strings.privacy.processors;
const badges = strings.ai.settings;

/** `GET /api/ai/status` of the default stack: Groq for the LLM and for transcription, ZDR on. */
const EXTERNAL: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00Z' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

/** A self-hoster with both providers on the box. */
const LOCAL: AiStatus = {
  provider: 'ollama-local',
  model: 'qwen2.5:7b',
  local: true,
  zdr: false,
  consent: { given: true, at: '2026-12-24T10:00:00Z' },
  stt: { provider: 'faster-whisper-local', model: 'large-v3', local: true },
};

beforeEach(() => {
  resetAiConsentForTests();
  vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(EXTERNAL);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function drawer(): HTMLElement {
  const dialog = screen.getByRole('dialog', { name: strings.privacy.openTransparency });
  if (!(dialog instanceof HTMLElement)) throw new Error('no drawer');
  return dialog;
}

function items(): HTMLElement[] {
  return within(drawer())
    .getAllByRole('listitem')
    .filter((item) => item.classList.contains('proc__item'));
}

/** The processor item whose serif name is `1. Armazenamento` &c. */
function item(name: string): HTMLElement {
  const found = items().find((candidate) => within(candidate).queryByText(name) !== null);
  if (!found) throw new Error(`no item ${name}`);
  return found;
}

async function openDrawer(): Promise<HTMLElement> {
  render(<TransparencyDrawer onClose={vi.fn()} />);
  await screen.findByText(p.storage);
  return drawer();
}

describe('TransparencyDrawer', () => {
  it('is a modal bottom sheet named Quem processa seus dados that reads the consent status and lists the three processors in order', async () => {
    const sheet = await openDrawer();
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(aiApi.getAiStatus).toHaveBeenCalled();
    expect(items().map((entry) => entry.querySelector('.proc__name')?.textContent)).toEqual([
      p.storage,
      p.stt,
      p.ai,
    ]);
    expect(within(sheet).getByRole('button', { name: strings.notes.close })).toBeInTheDocument();
    expect(sheet).toHaveTextContent(p.drawerHint);
    // both external processors of this stack are Groq: two links to the same official policy
    const links = within(sheet).getAllByRole('link', { name: /Política de privacidade/ });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('href', strings.privacy.terms.groq);
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('storage is always Local · nada sai do servidor, with the SQLCipher / audio sentence and the erase retention', async () => {
    await openDrawer();
    const storage = item(p.storage);
    expect(within(storage).getByText(badges.badgeLocal)).toHaveClass(
      'proc__badge',
      'proc__badge--local',
    );
    expect(storage).toHaveTextContent(p.storageBody);
    expect(storage).toHaveTextContent(p.storageRetention);
    expect(within(storage).queryByRole('link')).toBeNull();
  });

  it('with an external stack, transcription and AI carry the ZDR badge, the provider · model line, the ZDR retention and the official Groq policy link', async () => {
    await openDrawer();
    const stt = item(p.stt);
    expect(within(stt).getByText(badges.badgeExternalZdr)).toHaveClass('proc__badge');
    expect(stt).toHaveTextContent(`Groq API · whisper-large-v3-turbo`);
    expect(stt).toHaveTextContent(
      interpolate(p.sttBody, { provider: 'Groq API', model: 'whisper-large-v3-turbo' }),
    );
    expect(stt).toHaveTextContent('sem retenção (ZDR) na conta');
    expect(stt).toHaveTextContent(p.retentionZdr);
    const sttLink = within(stt).getByRole('link');
    expect(sttLink).toHaveTextContent(
      interpolate(p.privacyLink, { provider: aiApi.providerName('groq') }),
    );
    expect(sttLink).toHaveAttribute('href', 'https://groq.com/privacy-policy/');
    expect(sttLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(sttLink).toHaveAttribute('target', '_blank');
    expect(stt).not.toHaveTextContent(p.localNoLink);

    const ai = item(p.ai);
    expect(within(ai).getByText(badges.badgeExternalZdr)).toHaveClass('proc__badge');
    expect(ai).toHaveTextContent(`Groq API · openai/gpt-oss-120b`);
    expect(ai).toHaveTextContent(
      p.aiBody.replace('{provider}', 'Groq API').replace('{model}', 'openai/gpt-oss-120b'),
    );
    expect(ai).toHaveTextContent(p.retentionZdr);
    expect(within(ai).getByRole('link')).toHaveAttribute('href', strings.privacy.terms.groq);
  });

  it('with a local stack, both external items read Local · nada sai do servidor, no external link, and the transcription body carries the status model', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue(LOCAL);
    await openDrawer();
    expect(document.querySelectorAll('.proc__badge--local')).toHaveLength(3);
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.querySelector('a[href^="http"]')).toBeNull();
    const stt = item(p.stt);
    expect(stt).toHaveTextContent('faster-whisper-local · large-v3');
    expect(stt).toHaveTextContent(p.retentionLocal);
    expect(stt).toHaveTextContent(p.localNoLink);
    const ai = item(p.ai);
    expect(ai).toHaveTextContent('Ollama (local) · qwen2.5:7b');
    expect(ai).toHaveTextContent(p.retentionLocal);
    expect(ai).toHaveTextContent(p.localNoLink);
    expect(screen.queryByText(badges.badgeExternalZdr)).toBeNull();
    expect(screen.queryByText(p.retentionZdr)).toBeNull();
  });

  it('an external provider the server does not flag as ZDR keeps the neutral badge and its link, and no retention line claims anything (PRV-04 boundary)', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({
      ...EXTERNAL,
      provider: 'openrouter',
      model: 'openai/gpt-oss-120b',
      zdr: false,
      stt: { provider: 'openai', model: 'whisper-1', local: false },
    });
    await openDrawer();
    const ai = item(p.ai);
    expect(within(ai).getByText(badges.badgeExternal)).toHaveClass('proc__badge');
    expect(within(ai).queryByText(badges.badgeExternalZdr)).toBeNull();
    expect(ai).not.toHaveTextContent(p.retentionZdr);
    expect(ai).not.toHaveTextContent(p.retentionLocal);
    // OpenRouter has an official policy page; the OpenAI STT code is in the terms table too, so it
    // links — its display name is the code itself (`ai.providers` has no `openai` entry, as on the IA card)
    expect(within(ai).getByRole('link')).toHaveAttribute('href', strings.privacy.terms.openrouter);
    const stt = item(p.stt);
    expect(stt).toHaveTextContent('openai · whisper-1');
    expect(within(stt).getByRole('link')).toHaveAttribute('href', strings.privacy.terms.openai);
    expect(stt).not.toHaveTextContent(p.localNoLink);
  });

  it('Fechar, Escape and the backdrop call onClose; focus lands on Fechar on open and returns to the opener', async () => {
    const user = userEvent.setup();
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const view = render(<TransparencyDrawer onClose={onClose} />);
    await screen.findByText(p.storage);
    const close = within(drawer()).getByRole('button', { name: strings.notes.close });
    expect(document.activeElement).toBe(close);
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    // focus returns to the opener when the page unmounts the drawer (what onClose does there)
    view.unmount();
    expect(document.activeElement).toBe(opener);

    const second = render(<TransparencyDrawer onClose={onClose} />);
    await screen.findByText(p.storage);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    second.unmount();

    const third = render(<TransparencyDrawer onClose={onClose} />);
    await screen.findByText(p.storage);
    await user.click(document.querySelector('.vs-backdrop') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);
    third.unmount();
    opener.remove();
  });

  it('shows Carregando… while the status is unknown', async () => {
    let release!: (status: AiStatus) => void;
    vi.mocked(aiApi.getAiStatus).mockImplementationOnce(
      () =>
        new Promise<AiStatus>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    render(<TransparencyDrawer onClose={vi.fn()} />);
    expect(within(drawer()).getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(screen.queryByText(p.storage)).toBeNull();
    release(EXTERNAL);
    expect(await screen.findByText(p.storage)).toBeInTheDocument();
  });

  it('a failed status load shows the error copy with Tentar de novo, which loads again', async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiStatus).mockRejectedValueOnce(new ApiError(0, 'network error'));
    render(<TransparencyDrawer onClose={vi.fn()} />);
    const alert = await within(drawer()).findByRole('alert');
    expect(alert).toHaveTextContent(strings.ai.status.error);
    await user.click(within(alert).getByRole('button', { name: strings.common.retry }));
    await waitFor(() => expect(screen.getByText(p.storage)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(aiApi.getAiStatus).toHaveBeenCalledTimes(2);
  });

  it('carries its DOM id so the row button can point at it (aria-controls)', async () => {
    render(<TransparencyDrawer onClose={vi.fn()} id="the-drawer" />);
    await screen.findByText(p.storage);
    const target = document.getElementById('the-drawer');
    expect(target).toContainElement(drawer());
  });
});

describe('privacy.css · processors drawer', () => {
  // Read inside the test: a missing stylesheet must fail the test, not the file at collection
  const css = (): string =>
    readFileSync(resolve(process.cwd(), 'src/features/privacy/privacy.css'), 'utf8');

  it('uses design tokens only; the policy link is a 44 px target; local badges take the primary palette', () => {
    expect(css()).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
    expect(css()).toMatch(/\.proc__link\s*\{[^}]*min-height:\s*44px/s);
    expect(css()).toMatch(
      /\.proc__badge--local\s*\{[^}]*color:\s*var\(--color-primary-text\)[^}]*background:\s*var\(--color-primary-soft\)/s,
    );
  });
});
