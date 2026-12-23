import { expect, loggedInPage, OWNER_PASSWORD, test } from './fixtures';

test('tracer: type a note, save it, reload and find the dated card', async ({ browser }) => {
  const page = await loggedInPage(browser);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre Sessões' })).toBeVisible();

  const body = 'Culpa no domingo por tirar tempo próprio';
  await page.getByRole('textbox', { name: 'Texto da nota' }).fill(body);
  const save = page.getByRole('button', { name: 'Salvar nota' });
  await expect(save).toBeEnabled();
  await save.click();

  await expect(page.getByRole('heading', { name: body })).toBeVisible();
  await expect(page.getByText('Para levar').first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: body })).toBeVisible();
  await expect(page.getByText('Hoje').first()).toBeVisible();
  expect(OWNER_PASSWORD.length).toBeGreaterThan(10);
});
