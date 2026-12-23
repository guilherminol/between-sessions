import { test as base } from '@playwright/test';

/** Shared fixtures for all specs: a mobile-sized page on the stack under test. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await use(page);
  },
});

export { expect } from '@playwright/test';
