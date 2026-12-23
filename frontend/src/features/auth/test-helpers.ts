import { vi } from 'vitest';

import { ApiError } from '@/lib/api';

import * as authApi from './api';

export const STATUS_NO_USER = {
  setup_required: true,
  has_password: false,
  has_passkey: false,
  authenticated: false,
};

export const STATUS_LOGIN = {
  setup_required: false,
  has_password: true,
  has_passkey: false,
  authenticated: false,
};

export const STATUS_LOGIN_PASSKEY = { ...STATUS_LOGIN, has_passkey: true };

export const STATUS_AUTHENTICATED = { ...STATUS_LOGIN, authenticated: true };

type AuthFns =
  Parameters<typeof authApi.getStatus> extends never
    ? never
    : {
        getStatus: () => Promise<unknown>;
        login: () => Promise<unknown>;
        setup: () => Promise<unknown>;
        logout: () => Promise<unknown>;
        changePassword: () => Promise<unknown>;
        listCredentials: () => Promise<unknown>;
        removeCredential: () => Promise<unknown>;
        registerOptions: () => Promise<unknown>;
        registerVerify: () => Promise<unknown>;
        authenticateOptions: () => Promise<unknown>;
        authenticateVerify: () => Promise<unknown>;
      };

export function mockAuth(overrides: { [K in keyof AuthFns]?: () => Promise<unknown> } = {}) {
  vi.spyOn(authApi, 'getStatus').mockResolvedValue(STATUS_LOGIN);
  vi.spyOn(authApi, 'login').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'setup').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'logout').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'changePassword').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'listCredentials').mockResolvedValue([]);
  vi.spyOn(authApi, 'removeCredential').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'registerOptions').mockResolvedValue({});
  vi.spyOn(authApi, 'registerVerify').mockResolvedValue(undefined);
  vi.spyOn(authApi, 'authenticateOptions').mockResolvedValue({});
  vi.spyOn(authApi, 'authenticateVerify').mockResolvedValue(undefined);
  for (const key of Object.keys(overrides) as (keyof AuthFns)[]) {
    const impl = overrides[key];
    if (impl) {
      (
        authApi[key] as unknown as { mockImplementation: (f: () => Promise<unknown>) => void }
      ).mockImplementation(impl);
    }
  }
}

export function rejectWith(status: number): () => Promise<never> {
  return () => Promise.reject(new ApiError(status, status === 0 ? 'network error' : 'err'));
}
