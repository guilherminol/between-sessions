import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as api from '@/features/auth/api';
import { mockAuth } from '@/features/auth/test-helpers';
import * as aiApi from '@/features/ai/api';
import { resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { clearLocalData } from '@/features/inbox/idb';
import * as privacyApi from '@/features/privacy/api';
import type { DataSummary } from '@/features/privacy/api';
import * as shareApi from '@/features/share/api';
import { strings } from '@/i18n';
import { formatDayMonth } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { mockSystemAppearance, resetAppearance } from '@/test/appearance';

import { SettingsPage } from './SettingsPage';

vi.mock('@/features/inbox/idb', () => ({ clearLocalData: vi.fn(async () => undefined) }));

/** jsdom's `location.assign` cannot be spied on; the window's `location` descriptor is configurable here. */
const originalLocation = window.location;
function mockLocation(): ReturnType<typeof vi.fn> {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, assign },
  });
  return assign;
}
function restoreLocation(): void {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
}

/** `GET /api/ai/status` for the IA card: Groq, external with ZDR, consent not given yet. */
const AI_STATUS = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: false, at: null },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

/** `GET /api/data` for the Privacidade e dados card: no kept audio, one active link. */
const SUMMARY: DataSummary = {
  notes: 3,
  audio_files: 0,
  tags: 2,
  sessions: 1,
  commitments: 1,
  active_links: 1,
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
    vi.spyOn(privacyApi, 'getDataSummary').mockResolvedValue(SUMMARY);
    vi.spyOn(privacyApi, 'downloadExport').mockResolvedValue(undefined);
    vi.spyOn(privacyApi, 'eraseAll').mockResolvedValue(undefined);
    vi.spyOn(shareApi, 'listShares').mockResolvedValue([]);
  });

  afterEach(() => {
    restoreLocation();
    vi.restoreAllMocks();
  });

  it('shows the title, the lede and the cards in order: Acesso, Aparência, Privacidade e dados, IA — the placeholder heading is gone', async () => {
    renderPage();
    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.settings.lede)).toBeInTheDocument();
    const headings = await screen.findAllByRole('heading', { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      strings.auth.panel.title,
      strings.settings.appearance.title,
      strings.privacy.title,
      strings.ai.settings.title,
    ]);
    // The card of plan 05-07 (C11): a .panel named by its heading, with the four blocks inside
    const privacy = screen.getByRole('heading', { level: 3, name: strings.privacy.title });
    const card = privacy.closest('section');
    expect(card).toHaveClass('panel', 'priv-card');
    expect(card).toHaveAttribute('aria-labelledby');
    expect(
      within(card as HTMLElement)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent),
    ).toEqual([
      strings.privacy.linksTitle,
      strings.privacy.exportTitle,
      strings.privacy.transparencyTitle,
      strings.privacy.eraseTitle,
    ]);
    expect(document.querySelector('.sess-header')).toBeNull();
    expect(privacyApi.getDataSummary).toHaveBeenCalled();
    expect(shareApi.listShares).toHaveBeenCalled();
    expect(
      screen.getByRole('radiogroup', { name: strings.settings.appearance.label }),
    ).toBeInTheDocument();
    await screen.findByText(strings.auth.panel.emptyPasskeysTitle);
  });

  it('mounts the IA card (C2) right after Privacidade e dados as a card of the Ajustes rhythm, and the consent gate', async () => {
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
    const privacy = screen
      .getByRole('heading', { level: 3, name: strings.privacy.title })
      .closest('section');
    expect(privacy).toHaveClass('panel', 'priv-card');
    expect(privacy?.parentElement).toBe(card?.parentElement);
    expect(siblings.indexOf(privacy as Element)).toBe(siblings.indexOf(card as Element) - 1);
    expect(siblings.indexOf(card as Element)).toBe(siblings.length - 1);
    // the IA card keeps its own revoke and hint, separate from the privacy card (D-07)
    expect(card).toHaveTextContent(strings.ai.settings.consentNone);
    expect(card).toHaveTextContent(strings.ai.settings.badgeExternalZdr);
    expect(card).toHaveTextContent(strings.ai.settings.hint);
    expect(privacy).not.toHaveTextContent(strings.ai.settings.hint);
    expect(
      within(privacy as HTMLElement).queryByRole('button', { name: strings.ai.settings.revoke }),
    ).toBeNull();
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

  it('Quem processa seus dados opens the transparency drawer (C12): aria-expanded / aria-controls follow it, Fechar and Escape close it, focus returns', async () => {
    const user = userEvent.setup();
    renderPage();
    const row = await screen.findByRole('button', { name: strings.privacy.openTransparency });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    const id = row.getAttribute('aria-controls') as string;
    expect(id).toBeTruthy();
    expect(document.getElementById(id)).toBeNull();
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    const dialog = await screen.findByRole('dialog', { name: strings.privacy.openTransparency });
    expect(document.getElementById(id)).toContainElement(dialog);
    expect(dialog).toHaveTextContent(strings.privacy.processors.storage);
    expect(dialog).toHaveTextContent(strings.privacy.processors.ai);
    await user.click(within(dialog).getByRole('button', { name: strings.notes.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(row);
    await user.click(row);
    await screen.findByRole('dialog', { name: strings.privacy.openTransparency });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row).toHaveAttribute('aria-expanded', 'false');
    // the IA card stays a separate card right below, with its own consent action (D-07)
    const ia = screen
      .getByRole('heading', { level: 3, name: strings.ai.settings.title })
      .closest('section');
    expect(
      within(ia as HTMLElement).getByRole('button', { name: strings.ai.settings.authorize }),
    ).toBeInTheDocument();
    expect(within(ia as HTMLElement).queryByText(strings.privacy.processors.storage)).toBeNull();
  });

  it('Apagar todos os meus dados opens the erase dialog (C13) with the summary counts; after APAGAR the page erases, clears the device and navigates', async () => {
    const user = userEvent.setup();
    const assign = mockLocation();
    renderPage();
    const open = await screen.findByRole('button', { name: strings.privacy.eraseOpen });
    await user.click(open);
    const dialog = await screen.findByRole('alertdialog', {
      name: strings.privacy.eraseDialogTitle,
    });
    expect(dialog).toHaveTextContent(
      interpolate(strings.privacy.eraseCounts, { notes: 3, audio: 0, links: 1 }),
    );
    expect(dialog).toHaveTextContent('Agora: 3 notas, 0 áudios, 1 links ativos.');
    expect(
      within(dialog).getByRole('button', { name: strings.privacy.eraseConfirm }),
    ).toBeDisabled();
    // the door is inside the privacy card, above the IA card
    expect(dialog.closest('.priv-card')).not.toBeNull();
    await user.click(within(dialog).getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // the door is back (a fresh element) and holds the focus the dialog returned
    const doorAgain = screen.getByRole('button', { name: strings.privacy.eraseOpen });
    expect(document.activeElement).toBe(doorAgain);
    await user.click(doorAgain);
    await screen.findByRole('alertdialog', { name: strings.privacy.eraseDialogTitle });
    await user.type(screen.getByLabelText(strings.privacy.eraseFieldLabel), 'apagar');
    expect(screen.getByRole('button', { name: strings.privacy.eraseConfirm })).toBeDisabled();
    await user.clear(screen.getByLabelText(strings.privacy.eraseFieldLabel));
    await user.type(screen.getByLabelText(strings.privacy.eraseFieldLabel), 'APAGAR');
    await user.click(screen.getByRole('button', { name: strings.privacy.eraseConfirm }));
    await waitFor(() => expect(privacyApi.eraseAll).toHaveBeenCalledWith('APAGAR'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
    expect(clearLocalData).toHaveBeenCalledTimes(1);
  });
});
