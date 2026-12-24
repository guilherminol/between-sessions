import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as api from '@/features/auth/api';
import { mockAuth } from '@/features/auth/test-helpers';
import * as aiApi from '@/features/ai/api';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { formatDayMonth } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { mockSystemAppearance, resetAppearance } from '@/test/appearance';

import { SettingsPage } from './SettingsPage';

vi.mock('@/features/inbox/idb', () => ({ clearLocalData: vi.fn(async () => undefined) }));

/** `GET /api/ai/status` for the IA card: Groq, external with ZDR, consent not given yet. */
const AI_STATUS = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: false, at: null },
  stt: { provider: 'groq', local: false },
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <SettingsPage />
    </MemoryRouter>,
  );
}

describe('SettingsPage', () => {
  beforeEach(() => {
    mockAuth();
    resetAppearance();
    mockSystemAppearance('light');
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(AI_STATUS);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the title, the lede and the cards in order: Acesso, Aparência, Privacidade, IA', async () => {
    renderPage();
    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.settings.lede)).toBeInTheDocument();
    expect(
      (await screen.findAllByRole('heading', { level: 3 })).map((heading) => heading.textContent),
    ).toEqual([
      strings.auth.panel.title,
      strings.settings.appearance.title,
      strings.settings.privacyTitle,
      strings.ai.settings.title,
    ]);
    expect(
      screen.getByRole('radiogroup', { name: strings.settings.appearance.label }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.settings.privacyNote)).toBeInTheDocument();
    await screen.findByText(strings.auth.panel.emptyPasskeysTitle);
  });

  it('mounts the IA card (C2) after Privacidade as a card of the Ajustes rhythm, and the consent gate', async () => {
    renderPage();
    const heading = await screen.findByRole('heading', {
      level: 3,
      name: strings.ai.settings.title,
    });
    const card = heading.closest('section');
    expect(card).toHaveClass('panel', 'ai-card');
    // A direct child of .settings (a flex column with the 24 px gap): the card breathes like the others
    expect(card?.parentElement).toHaveClass('settings');
    const siblings = Array.from(card?.parentElement?.children ?? []);
    const privacy = screen.getByText(strings.settings.privacyTitle).closest('.sess-header');
    expect(siblings.indexOf(privacy as Element)).toBeLessThan(siblings.indexOf(card as Element));
    expect(siblings.indexOf(card as Element)).toBe(siblings.length - 1);
    expect(card).toHaveTextContent(strings.ai.settings.consentNone);
    expect(card).toHaveTextContent(strings.ai.settings.badgeExternalZdr);
    // the gate lives on the page: Autorizar a IA opens it right there
    await userEvent.click(screen.getByRole('button', { name: strings.ai.settings.authorize }));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName(strings.ai.consent.title);
  });

  it('shows when each passkey was added', async () => {
    vi.mocked(api.listCredentials).mockResolvedValue([
      { id: 1, name: 'Passkey 1', created_at: '2026-12-23T10:00:00Z' },
    ]);
    renderPage();
    const row = within(await screen.findByRole('list')).getByRole('listitem');
    expect(within(row).getByText('Passkey 1')).toBeInTheDocument();
    expect(
      within(row).getByText(
        interpolate(strings.settings.passkeyAddedOn, {
          date: formatDayMonth(new Date('2026-12-23T10:00:00Z')),
        }),
      ),
    ).toHaveClass('panel__row-meta');
    expect(
      within(row).getByRole('button', { name: strings.auth.panel.remove }),
    ).toBeInTheDocument();
  });
});
