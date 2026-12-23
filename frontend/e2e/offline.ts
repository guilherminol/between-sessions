import { expect, type BrowserContext, type Page } from '@playwright/test';

/** Cuts the network for the whole context and waits until the page sees it. */
export async function goOffline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(true);
  await page.waitForFunction(() => navigator.onLine === false);
}

/** Restores the network and waits for the page's `online` event. */
export async function goOnline(context: BrowserContext, page: Page): Promise<void> {
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine === true);
}

/** Waits until no card carries a sync chip (everything synced). */
export async function waitForSynced(page: Page): Promise<void> {
  await expect(page.locator('.tag-sync')).toHaveCount(0, { timeout: 15_000 });
}
