import { api, ApiError } from '@/lib/api';
import { z } from 'zod';

export const authStatusSchema = z.object({
  setup_required: z.boolean(),
  has_password: z.boolean(),
  has_passkey: z.boolean(),
  authenticated: z.boolean(),
});

export type AuthStatus = z.infer<typeof authStatusSchema>;

const credentialSchema = z.object({
  id: z.number(),
  name: z.string(),
  created_at: z.string(),
});

export type Credential = z.infer<typeof credentialSchema>;

const okSchema = z.object({ ok: z.literal(true) });

export async function getStatus(): Promise<AuthStatus> {
  return authStatusSchema.parse(await api.get<unknown>('/api/auth/status'));
}

export async function setup(setupSecret: string, password: string): Promise<void> {
  okSchema.parse(
    await api.post<unknown>('/api/auth/setup', { setup_secret: setupSecret, password }),
  );
}

export async function login(password: string): Promise<void> {
  okSchema.parse(await api.post<unknown>('/api/auth/login', { password }));
}

export async function logout(all: boolean): Promise<void> {
  okSchema.parse(await api.post<unknown>('/api/auth/logout', { all }));
}

export async function changePassword(current: string, next: string): Promise<void> {
  okSchema.parse(await api.post<unknown>('/api/auth/password', { current, new: next }));
}

export async function listCredentials(): Promise<Credential[]> {
  return z.array(credentialSchema).parse(await api.get<unknown>('/api/auth/credentials'));
}

export async function removeCredential(id: number): Promise<void> {
  await api.delete<unknown>(`/api/auth/credentials/${id}`);
}

/** Server options are consumed as-is by @simplewebauthn/browser (and verified by py_webauthn). */
export async function registerOptions(): Promise<unknown> {
  return api.post<unknown>('/api/auth/webauthn/register/options');
}

export async function registerVerify(payload: unknown): Promise<void> {
  okSchema.parse(await api.post<unknown>('/api/auth/webauthn/register/verify', payload));
}

export async function authenticateOptions(): Promise<unknown> {
  return api.post<unknown>('/api/auth/webauthn/authenticate/options');
}

export async function authenticateVerify(payload: unknown): Promise<void> {
  okSchema.parse(await api.post<unknown>('/api/auth/webauthn/authenticate/verify', payload));
}

/** Maps a failed auth call to a stable error kind the screens translate through i18n. */
export function authErrorKind(
  err: unknown,
): 'wrongPassword' | 'tooManyAttempts' | 'network' | 'generic' {
  if (err instanceof ApiError) {
    if (err.status === 0) return 'network';
    if (err.status === 401) return 'wrongPassword';
    if (err.status === 429) return 'tooManyAttempts';
  }
  return 'generic';
}
