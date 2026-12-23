import { expect, loggedInPage, test } from './fixtures';
import { goOffline, goOnline, waitForSynced } from './offline';

const note = (label: string) => `${label} ${Date.now()}`;

test('online capture: type, save, dated card with Para levar, persists after reload', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  await page.goto('/');
  const body = note('Nota online');
  await page.getByRole('textbox', { name: 'Texto da nota' }).fill(body);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByRole('heading', { name: body })).toBeVisible();
  await expect(page.locator('.ed-note').first()).toContainText('Hoje');
  await expect(page.locator('.ed-note').first().getByText('Para levar')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: body })).toBeVisible();
  const list = await page.request.get('/api/notes');
  expect((await list.json()).some((n: { body: string }) => n.body === body)).toBe(true);
  await page.context().close();
});

test('offline capture: the card appears at once with "no celular", survives a reload served by the service worker, syncs alone when online', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the service worker control the page (navigation fallback offline)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  const first = note('Nota offline um');
  const second = note('Nota offline dois');
  await goOffline(page.context(), page);

  await page.getByRole('textbox', { name: 'Texto da nota' }).fill(first);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByRole('heading', { name: first })).toBeVisible();
  await expect(page.locator('.ed-note', { hasText: first }).getByText('no celular')).toBeVisible();

  await page.getByRole('textbox', { name: 'Texto da nota' }).fill(second);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByRole('heading', { name: second })).toBeVisible();
  await expect(page.locator('.tag-sync')).toHaveCount(2);
  await expect(page.getByRole('alert')).toContainText('Sem conexão');

  // Hard reload while offline: the SPA shell comes from the service worker, the cards from IndexedDB
  await page.reload();
  await expect(page.getByRole('heading', { name: second })).toBeVisible();
  await expect(page.getByRole('heading', { name: first })).toBeVisible();
  await expect(page.locator('.tag-sync')).toHaveCount(2);

  // Back online: the outbox flushes in FIFO order, chips disappear, client dates kept
  await goOnline(page.context(), page);
  await waitForSynced(page);
  await expect(page.getByRole('heading', { name: first })).toBeVisible();
  await expect(page.getByRole('heading', { name: second })).toBeVisible();
  const list = (await (await page.request.get('/api/notes')).json()) as {
    body: string;
    occurred_at: string;
    client_id: string;
  }[];
  const synced = list.filter((n) => n.body === first || n.body === second);
  expect(synced).toHaveLength(2);
  expect(synced.map((n) => n.body)).toEqual([second, first]); // newest client date first
  for (const n of synced) expect(n.client_id).toMatch(/^[0-9a-f-]{36}$/);
  await page.context().close();
});
