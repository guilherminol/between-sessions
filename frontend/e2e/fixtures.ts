import {
  expect,
  test as base,
  type APIRequestContext,
  type Browser,
  type Page,
} from '@playwright/test';

import { E2E_SETUP_SECRET, OWNER_PASSWORD, baseURL, resetLocalStack } from './local-stack';

export { expect, OWNER_PASSWORD, E2E_SETUP_SECRET, baseURL };

export const OWNER_PASSWORD_TYPED = OWNER_PASSWORD;

/**
 * Virtual platform authenticator (Chromium DevTools Protocol). Parameter names
 * confirmed against the WebAuthn domain of the protocol: the command is
 * `WebAuthn.addVirtualAuthenticator` with `{ options }` (CTAP2, internal transport,
 * resident key, user verification, automatic presence).
 */
export async function cdpAuthenticator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** Fresh stack: no owner, no notes (recreates the data directory). */
export async function resetStack(): Promise<void> {
  await resetLocalStack();
}

/** Creates the owner through the setup endpoint when the stack has none. */
export async function ensureOwner(request: APIRequestContext): Promise<void> {
  const status = await request.get(`${baseURL}/api/auth/status`);
  const body = (await status.json()) as { setup_required: boolean };
  if (body.setup_required) {
    const res = await request.post(`${baseURL}/api/auth/setup`, {
      data: { setup_secret: E2E_SETUP_SECRET, password: OWNER_PASSWORD },
    });
    expect(res.status()).toBe(201);
  }
}

/** A fresh stack and a page on a fresh context that is already logged in (session via the API). */
export async function loggedInPage(
  browser: Browser,
  options?: { authenticator?: boolean },
): Promise<Page> {
  await resetLocalStack();
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await ensureOwner(context.request);
  const res = await context.request.post(`${baseURL}/api/auth/login`, {
    data: { password: OWNER_PASSWORD },
  });
  expect(res.status()).toBe(200);
  if (options?.authenticator) await cdpAuthenticator(page);
  return page;
}

/** Shared fixtures: a phone-sized page on the stack under test. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await use(page);
  },
});
