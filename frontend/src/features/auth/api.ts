import { api } from '@/lib/api';

export interface AuthStatus {
  setup_required: boolean;
  has_password: boolean;
  has_passkey: boolean;
  authenticated: boolean;
}

/** Skeleton: the auth status endpoint arrives with plan 01-02. */
export async function getStatus(): Promise<AuthStatus | null> {
  try {
    return await api.get<AuthStatus>('/api/auth/status');
  } catch {
    return null;
  }
}
