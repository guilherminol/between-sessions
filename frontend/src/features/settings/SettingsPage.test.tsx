import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as api from '@/features/auth/api';
import { mockAuth } from '@/features/auth/test-helpers';
import { strings } from '@/i18n';
import { formatDayMonth } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { mockSystemAppearance, resetAppearance } from '@/test/appearance';

import { SettingsPage } from './SettingsPage';

vi.mock('@/features/inbox/idb', () => ({ clearLocalData: vi.fn(async () => undefined) }));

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
  });

  it('shows the title, the lede and the cards in order: Acesso, Aparência, Privacidade', async () => {
    renderPage();
    expect(
      screen.getByRole('heading', { level: 2, name: strings.settings.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.settings.lede)).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual([
      strings.auth.panel.title,
      strings.settings.appearance.title,
      strings.settings.privacyTitle,
    ]);
    expect(
      screen.getByRole('radiogroup', { name: strings.settings.appearance.label }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.settings.privacyNote)).toBeInTheDocument();
    await screen.findByText(strings.auth.panel.emptyPasskeysTitle);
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
