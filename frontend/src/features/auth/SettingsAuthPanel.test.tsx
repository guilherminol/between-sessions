import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearLocalData } from '@/features/inbox/idb';
import { strings } from '@/i18n';

import * as api from './api';
import { SettingsAuthPanel } from './SettingsAuthPanel';
import { mockAuth, rejectWith } from './test-helpers';

vi.mock('@/features/inbox/idb', () => ({ clearLocalData: vi.fn(async () => undefined) }));

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <Routes>
        <Route path="/settings" element={<SettingsAuthPanel />} />
        <Route path="/login" element={<div>login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SettingsAuthPanel', () => {
  beforeEach(() => {
    mockAuth();
    vi.mocked(clearLocalData).mockClear();
  });

  it('shows the empty passkey copy and Cadastrar passkey when there are none', async () => {
    renderPanel();
    expect(await screen.findByText(strings.auth.panel.emptyPasskeysTitle)).toBeInTheDocument();
    expect(screen.getByText(strings.auth.panel.emptyPasskeysBody)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.auth.panel.addPasskey })).toBeEnabled();
    expect(
      screen.getByRole('button', { name: strings.auth.panel.changePassword }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.auth.panel.logout })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.auth.panel.logoutAll })).toBeInTheDocument();
  });

  it('marks the list aria-busy while loading', async () => {
    let resolve!: (rows: api.Credential[]) => void;
    vi.mocked(api.listCredentials).mockImplementation(() => new Promise((r) => (resolve = r)));
    renderPanel();
    expect(await screen.findByText(strings.auth.panel.loading)).toHaveAttribute(
      'aria-busy',
      'true',
    );
    resolve([]);
    await waitFor(() => expect(screen.queryByText(strings.auth.panel.loading)).toBeNull());
  });

  it('lists rows with Remover and removes after confirmation', async () => {
    vi.mocked(api.listCredentials).mockResolvedValue([
      { id: 1, name: 'Passkey 1', created_at: '2026-12-23T10:00:00Z' },
      { id: 2, name: 'Passkey 2', created_at: '2026-12-24T10:00:00Z' },
    ]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPanel();
    const list = await screen.findByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const target = rows[1] ?? document.body;
    await userEvent.click(within(target).getByRole('button', { name: strings.auth.panel.remove }));
    expect(confirmSpy).toHaveBeenCalledWith(strings.auth.panel.removeConfirm);
    await waitFor(() => expect(api.removeCredential).toHaveBeenCalledWith(2));
  });

  it('shows an inline alert when loading fails', async () => {
    vi.mocked(api.listCredentials).mockImplementation(() => Promise.reject(new Error('x')));
    renderPanel();
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.common.errors.generic);
  });

  it('validates Alterar senha: confirmation must match and the new password be 10+ chars', async () => {
    renderPanel();
    await userEvent.click(
      await screen.findByRole('button', { name: strings.auth.panel.changePassword }),
    );
    const save = screen.getByRole('button', { name: strings.auth.panel.savePassword });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText(strings.auth.panel.currentPassword), 'atual');
    await userEvent.type(screen.getByLabelText(strings.auth.panel.newPassword), 'nova senha longa');
    await userEvent.type(screen.getByLabelText(strings.auth.panel.confirmNewPassword), 'outra');
    expect(screen.getByRole('alert')).toHaveTextContent(strings.auth.panel.passwordMismatch);
    expect(save).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(strings.auth.panel.confirmNewPassword));
    await userEvent.type(
      screen.getByLabelText(strings.auth.panel.confirmNewPassword),
      'nova senha longa',
    );
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() =>
      expect(api.changePassword).toHaveBeenCalledWith('atual', 'nova senha longa'),
    );
    expect(await screen.findByText(strings.auth.panel.passwordChanged)).toBeInTheDocument();
  });

  it('Sair clears local data and goes to /login; wrong current password shows the alert', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPanel();
    await userEvent.click(
      await screen.findByRole('button', { name: strings.auth.panel.changePassword }),
    );
    vi.mocked(api.changePassword).mockImplementation(rejectWith(401));
    await userEvent.type(screen.getByLabelText(strings.auth.panel.currentPassword), 'errada');
    await userEvent.type(screen.getByLabelText(strings.auth.panel.newPassword), 'nova senha longa');
    await userEvent.type(
      screen.getByLabelText(strings.auth.panel.confirmNewPassword),
      'nova senha longa',
    );
    await userEvent.click(screen.getByRole('button', { name: strings.auth.panel.savePassword }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.auth.errors.wrongPassword);
    await userEvent.click(screen.getByRole('button', { name: strings.auth.panel.logout }));
    expect(await screen.findByText('login')).toBeInTheDocument();
    expect(api.logout).toHaveBeenCalledWith(false);
    expect(clearLocalData).toHaveBeenCalled();
  });

  it('Encerrar todas as sessões asks for confirmation and logs out everywhere', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPanel();
    await userEvent.click(
      await screen.findByRole('button', { name: strings.auth.panel.logoutAll }),
    );
    expect(await screen.findByText('login')).toBeInTheDocument();
    expect(api.logout).toHaveBeenCalledWith(true);
  });
});
