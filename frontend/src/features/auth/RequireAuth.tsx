import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';

import { UNAUTHORIZED_EVENT } from '@/lib/api';

import { getStatus } from './api';

export interface RequireAuthProps {
  children?: ReactNode;
}

/**
 * Route guard (UX only — the API refuses without a session): waits for the auth
 * status, renders children when authenticated, redirects to /login when the status
 * says there is no session and on every `auth:unauthorized` (401) event. When the
 * status cannot be fetched (offline), the shell renders optimistically: only the
 * device-local outbox is shown and every API call keeps failing closed.
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    getStatus()
      .then((status) => {
        if (!active) return;
        if (status.authenticated) setAllowed(true);
        else navigate('/login', { replace: true });
      })
      .catch(() => {
        if (active) setAllowed(true); // offline: show the shell; the API still gates every read
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    const onUnauthorized = () => {
      setAllowed(null);
      navigate('/login', { replace: true });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [navigate]);

  if (!allowed) return null;
  return children ?? <Outlet />;
}
