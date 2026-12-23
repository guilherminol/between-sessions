import { test as base } from '@playwright/test';

import { baseURL, E2E_SETUP_SECRET, OWNER_PASSWORD } from './local-stack';

export { expect } from '@playwright/test';
export { baseURL, OWNER_PASSWORD, E2E_SETUP_SECRET };

/** Shared fixtures for all specs: a phone-sized page on the stack under test. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await use(page);
  },
});
