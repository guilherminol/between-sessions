import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UNAUTHORIZED_EVENT } from '@/lib/api';

import * as api from './api';
import { RequireAuth } from './RequireAuth';
import { STATUS_AUTHENTICATED, STATUS_LOGIN, mockAuth } from './test-helpers';

function renderGuard(status: typeof STATUS_LOGIN) {
  mockAuth({ getStatus: async () => status });
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/" element={<div>protegido</div>} />
        </Route>
        <Route path="/login" element={<div>login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequireAuth', () => {
  beforeEach(() => mockAuth());

  it('renders children when the status says authenticated', async () => {
    renderGuard(STATUS_AUTHENTICATED);
    expect(await screen.findByText('protegido')).toBeInTheDocument();
  });

  it('redirects to /login when no session exists', async () => {
    renderGuard(STATUS_LOGIN);
    expect(await screen.findByText('login')).toBeInTheDocument();
    expect(screen.queryByText('protegido')).toBeNull();
  });

  it('redirects on the auth:unauthorized window event', async () => {
    renderGuard(STATUS_AUTHENTICATED);
    expect(await screen.findByText('protegido')).toBeInTheDocument();
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    expect(await screen.findByText('login')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('protegido')).toBeNull());
  });

  it('renders children optimistically when the status request fails (offline)', async () => {
    vi.mocked(api.getStatus).mockRejectedValue(new Error('network error'));
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/" element={<div>protegido</div>} />
          </Route>
          <Route path="/login" element={<div>login</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('protegido')).toBeInTheDocument();
    expect(screen.queryByText('login')).toBeNull();
  });
});
