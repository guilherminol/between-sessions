import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';

import { getStatus } from './api';

export interface RequireAuthProps {
  children?: ReactNode;
}

/**
 * Skeleton guard (plan 01-01): passes through until the auth status endpoint
 * exists (plan 01-02 replaces this with the real session + 401 redirect).
 */
export function RequireAuth({ children }: RequireAuthProps) {
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    void getStatus().then((status) => {
      setAllowed(status === null || status.authenticated);
    });
  }, []);

  if (allowed === false) {
    window.location.assign('/login');
    return null;
  }
  if (allowed === null) return null;
  return children ?? <Outlet />;
}
