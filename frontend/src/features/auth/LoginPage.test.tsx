import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import * as api from './api';
import { LoginPage } from './LoginPage';
import {
  STATUS_LOGIN,
  STATUS_LOGIN_PASSKEY,
  STATUS_NO_USER,
  mockAuth,
  rejectWith,
} from './test-helpers';

function renderLogin(initial = '/login') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>inbox</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    mockAuth();
  });

  it('renders the login form with Entrar disabled until the password is non-empty', async () => {
    renderLogin();
    const submit = await screen.findByRole('button', { name: strings.auth.login.submit });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText(strings.auth.login.passwordLabel), 'senha');
    expect(submit).toBeEnabled();
    expect(screen.queryByRole('button', { name: strings.auth.login.passkey })).toBeNull();
  });

  it('shows Entrando… while in flight and navigates to the inbox on success', async () => {
    let resolve!: () => void;
    vi.mocked(api.login).mockImplementation(() => new Promise<void>((r) => (resolve = r)));
    renderLogin();
    await userEvent.type(await screen.findByLabelText(strings.auth.login.passwordLabel), 'senha');
    await userEvent.click(screen.getByRole('button', { name: strings.auth.login.submit }));
    expect(
      await screen.findByRole('button', { name: strings.auth.login.submitting }),
    ).toBeDisabled();
    resolve();
    expect(await screen.findByText('inbox')).toBeInTheDocument();
  });

  it('shows Senha incorreta. in a role=alert on 401', async () => {
    vi.mocked(api.login).mockImplementation(rejectWith(401));
    renderLogin();
    await userEvent.type(await screen.findByLabelText(strings.auth.login.passwordLabel), 'errada');
    await userEvent.click(screen.getByRole('button', { name: strings.auth.login.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.auth.errors.wrongPassword);
  });

  it('shows the calm rate-limit copy on 429', async () => {
    vi.mocked(api.login).mockImplementation(rejectWith(429));
    renderLogin();
    await userEvent.type(await screen.findByLabelText(strings.auth.login.passwordLabel), 'errada');
    await userEvent.click(screen.getByRole('button', { name: strings.auth.login.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.auth.errors.tooManyAttempts);
  });

  it('offers Entrar com passkey only when a passkey exists', async () => {
    mockAuth({ getStatus: async () => STATUS_LOGIN_PASSKEY });
    renderLogin();
    expect(await screen.findByRole('button', { name: strings.auth.login.passkey })).toBeEnabled();
  });

  it('runs the setup flow: Continuar gated on matching 10+ char passwords, then Agora não', async () => {
    mockAuth({ getStatus: async () => STATUS_NO_USER });
    renderLogin();
    expect(
      await screen.findByRole('heading', { name: strings.auth.setup.heading }),
    ).toBeInTheDocument();
    const cont = screen.getByRole('button', { name: strings.auth.setup.continue });
    expect(cont).toBeDisabled();
    await userEvent.type(screen.getByLabelText(strings.auth.setup.setupSecretLabel), 'codigo');
    await userEvent.type(
      screen.getByLabelText(strings.auth.setup.passwordLabel),
      'uma senha longa',
    );
    await userEvent.type(
      screen.getByLabelText(strings.auth.setup.confirmPasswordLabel),
      'diferente',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(strings.auth.setup.mismatch);
    expect(cont).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(strings.auth.setup.confirmPasswordLabel));
    await userEvent.type(
      screen.getByLabelText(strings.auth.setup.confirmPasswordLabel),
      'uma senha longa',
    );
    expect(cont).toBeEnabled();
    await userEvent.click(cont);
    await waitFor(() => expect(api.setup).toHaveBeenCalledWith('codigo', 'uma senha longa'));
    expect(
      await screen.findByRole('heading', { name: strings.auth.passkeyStep.heading }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: strings.auth.passkeyStep.skip }));
    expect(await screen.findByText('inbox')).toBeInTheDocument();
  });

  it('shows the secret-rejected copy when setup answers 403', async () => {
    mockAuth({ getStatus: async () => STATUS_NO_USER, setup: rejectWith(403) });
    renderLogin();
    await userEvent.type(
      await screen.findByLabelText(strings.auth.setup.setupSecretLabel),
      'errado',
    );
    await userEvent.type(
      screen.getByLabelText(strings.auth.setup.passwordLabel),
      'uma senha longa',
    );
    await userEvent.type(
      screen.getByLabelText(strings.auth.setup.confirmPasswordLabel),
      'uma senha longa',
    );
    await userEvent.click(screen.getByRole('button', { name: strings.auth.setup.continue }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.auth.setup.secretRejected);
  });

  it('redirects to the inbox when already authenticated', async () => {
    mockAuth({ getStatus: async () => ({ ...STATUS_LOGIN, authenticated: true }) });
    renderLogin();
    await waitFor(() => expect(screen.getByText('inbox')).toBeInTheDocument(), { timeout: 4000 });
  });
});
