import {
  expect,
  cdpAuthenticator,
  MICROPHONE_CONTEXT,
  OWNER_PASSWORD,
  resetStack,
  test,
} from './fixtures';
import { goOffline, goOnline, waitForSynced } from './offline';

// Phase 2: the combined flow dictates one note with Chromium's fake microphone (fake provider).
test.use(MICROPHONE_CONTEXT);

const label = (tag: string) => `${tag} ${Date.now()}`;

test('phases 1+2 as a whole: create access → passkey → log in with it → online note → dictated note → two offline notes → sync → reload keeps the session → stranger 401 → no /api in cache', async ({
  page,
}) => {
  await resetStack();

  // Fresh stack: setup is required
  const status = await page.request.get('/api/auth/status');
  expect((await status.json()).setup_required).toBe(true);

  // Create access in the browser
  await page.goto('/login');
  await page.getByLabel('Código de configuração').fill('e2e-setup-secret');
  await page.getByLabel('Escolha uma senha de acesso').fill(OWNER_PASSWORD);
  await page.getByLabel('Confirmar senha').fill(OWNER_PASSWORD);
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Register a passkey with the virtual authenticator
  await cdpAuthenticator(page);
  await page.getByRole('button', { name: 'Cadastrar passkey' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto da nota' })).toBeVisible();
  await expect(page.getByText('Para levar')).toHaveCount(0);

  // Log out, then log in with the passkey alone
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByRole('button', { name: 'Entrar com passkey' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto da nota' })).toBeVisible();

  // One note online
  const online = label('Nota online');
  await page.getByRole('textbox', { name: 'Texto da nota' }).fill(online);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByRole('heading', { name: online })).toBeVisible();
  await expect(page.locator('.ed-note', { hasText: online }).getByText('Para levar')).toBeVisible();

  // One dictated note (Phase 2): record → transcribe on the fake provider → review → tag → save
  await page.getByRole('button', { name: 'Falar nota' }).click();
  await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Concluir e transcrever' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
    timeout: 15_000,
  });
  await sheet.getByRole('button', { name: 'sono', exact: true }).click();
  await sheet.getByRole('button', { name: 'Salvar na pauta' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page
      .locator('.ed-note', { hasText: 'Percebi que penso tanto antes de agir' })
      .first()
      .locator('.tag-voice'),
  ).toHaveText('voz');
  const dictated = (await (await page.request.get('/api/notes')).json()).find(
    (n: { source: string }) => n.source === 'voice',
  );
  expect(dictated.tags.map((t: { name: string }) => t.name)).toEqual(['sono']);
  expect(dictated.raw_transcript).toContain('Percebi que penso tanto');

  // Let the service worker control the page, then go offline and write two notes
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByRole('heading', { name: online })).toBeVisible();

  const first = label('Nota offline um');
  const second = label('Nota offline dois');
  await goOffline(page.context(), page);
  for (const body of [first, second]) {
    await page.getByRole('textbox', { name: 'Texto da nota' }).fill(body);
    await page.getByRole('button', { name: 'Salvar nota' }).click();
    await expect(page.getByRole('heading', { name: body })).toBeVisible();
  }
  await expect(page.locator('.tag-sync')).toHaveCount(2);
  await expect(page.locator('.tag-sync').first()).toHaveText('no celular');

  // Hard reload while offline: the shell comes from the service worker, the queued cards from
  // IndexedDB, and the calm banner shows because the server list cannot be fetched (API responses
  // are never cached — D-08), so the synced note is not visible until the connection returns.
  await page.reload();
  await expect(page.getByRole('heading', { name: second })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Sem conexão');
  await expect(page.locator('.tag-sync')).toHaveCount(2);

  // Back online: both sync, chips disappear, all four notes (typed, dictated, two offline) come from the server
  await goOnline(page.context(), page);
  await waitForSynced(page);
  await expect(page.getByRole('heading', { name: online })).toBeVisible();
  await expect(page.locator('.ed-note')).toHaveCount(4);
  const list = (await (await page.request.get('/api/notes')).json()) as {
    body: string;
    client_id: string;
    occurred_at: string;
  }[];
  const bodies = list.map((n) => n.body);
  expect(bodies).toContain(online);
  expect(bodies).toContain(first);
  expect(bodies).toContain(second);
  expect(list).toHaveLength(4);
  for (const n of list) expect(n.client_id).toMatch(/^[0-9a-f-]{36}$/);
  // Order: the offline notes were written after the online one
  expect(bodies.indexOf(second)).toBeLessThan(bodies.indexOf(online));

  // Reload online: still logged in
  await page.reload();
  await expect(page.getByRole('heading', { name: online })).toBeVisible();
  expect(
    (
      (await (await page.request.get('/api/auth/status')).json()) as {
        authenticated: boolean;
      }
    ).authenticated,
  ).toBe(true);

  // A stranger (fresh context) gets 401 from the API
  const stranger = await page.context().browser()!.newContext();
  const strangerPage = await stranger.newPage();
  expect((await strangerPage.request.get('/api/notes')).status()).toBe(401);
  await stranger.close();

  // Cache Storage holds only the Workbox precache, never /api
  const cacheState = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) urls.push(new URL(req.url).pathname);
    }
    return { names, urls };
  });
  for (const name of cacheState.names) expect(name).toMatch(/^workbox-precache-v2-/);
  expect(cacheState.urls.filter((u) => u.startsWith('/api/'))).toEqual([]);
});
