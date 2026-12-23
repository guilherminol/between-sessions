import { expect, loggedInPage, MICROPHONE_CONTEXT, test, indexeddbCounts } from './fixtures';
import { goOffline, goOnline, waitForSynced } from './offline';

test.use(MICROPHONE_CONTEXT);
test.describe.configure({ mode: 'serial' });

/** Starts a recording, waits for one persisted chunk, then reloads: the OS-kill stand-in. */
async function interruptByReload(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Falar nota' }).click();
  await page.getByRole('dialog').waitFor();
  await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
    timeout: 15_000,
  });
  await page.reload();
}

test('an interrupted recording comes back in the banner; offline recovery keeps it; online it is reviewed and saved', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await interruptByReload(page);
  const banner = page.getByRole('status').filter({ hasText: 'celular' });
  await expect(banner).toBeVisible({ timeout: 15_000 });
  await expect(banner).toContainText('gravados em');
  expect((await indexeddbCounts(page)).chunks).toBeGreaterThan(0);

  // Offline: the recovery cannot upload; the copy says so and the recording stays.
  await goOffline(page.context(), page);
  await banner.getByRole('button', { name: 'Recuperar e transcrever' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText(
    'Sem conexão. A gravação continua segura no celular.',
    {
      timeout: 15_000,
    },
  );
  expect((await indexeddbCounts(page)).recordings).toBe(1);

  // Back online: the retry joins the queue, the review opens, the note saves with its tag.
  await goOnline(page.context(), page);
  await dialog.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
    timeout: 15_000,
  });
  await dialog.getByRole('button', { name: 'Ansiedade', exact: true }).click(); // capitalized
  await dialog.getByRole('button', { name: 'Salvar na pauta' }).click();
  await expect(dialog).toBeHidden();
  const card = page
    .locator('.ed-note', { hasText: 'Percebi que penso tanto antes de agir' })
    .first();
  await expect(card).toBeVisible();
  await expect(card.locator('.tag-voice')).toHaveText('voz');
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 });
  const list = await page.request.get('/api/notes');
  const saved = (await list.json()).find((n: { source: string }) => n.source === 'voice');
  expect(saved.tags.map((t: { name: string }) => t.name)).toEqual(['Ansiedade']);
  expect(saved.raw_transcript).toContain('Percebi que penso tanto');
  await page.context().close();
});

test('an interrupted recording can be discarded from the banner with a confirmation', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await interruptByReload(page);
  const banner = page.getByRole('status').filter({ hasText: 'celular' });
  await expect(banner).toBeVisible({ timeout: 15_000 });
  await banner.getByRole('button', { name: 'Descartar' }).click();
  await expect(
    banner.getByText('Descartar esta gravação? O áudio salvo no celular será apagado.'),
  ).toBeVisible();
  await banner.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(banner).toBeHidden();
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 });
  await page.context().close();
});

test('a reviewed voice note saved offline appears as a local card with its tag and syncs when online', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Falar nota' }).click();
  await page.getByRole('dialog').waitFor();
  await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Concluir e transcrever' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
    timeout: 15_000,
  });
  await dialog.getByRole('button', { name: 'Trabalho', exact: true }).click();

  await goOffline(page.context(), page);
  await dialog.getByRole('button', { name: 'Salvar na pauta' }).click();
  await expect(dialog).toBeHidden();
  const card = page
    .locator('.ed-note', { hasText: 'Percebi que penso tanto antes de agir' })
    .first();
  await expect(card).toBeVisible();
  await expect(card.getByText('no celular')).toBeVisible();
  await expect(card.locator('.ed-tags .tag-warm')).toHaveText(['Trabalho']);
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 }); // no kept audio: chunks go at once

  await goOnline(page.context(), page);
  await waitForSynced(page);
  await expect(card.getByText('Para levar')).toBeVisible();
  const list = await page.request.get('/api/notes');
  const saved = (await list.json()).find((n: { source: string }) => n.source === 'voice');
  expect(saved.tags.map((t: { name: string }) => t.name)).toEqual(['Trabalho']);
  expect(saved.raw_transcript).toContain('Percebi que penso tanto');
  await page.context().close();
});
