import AxeBuilder from '@axe-core/playwright';

import { expect, OWNER_PASSWORD, resetStack, test } from './fixtures';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test('login screen (setup state) has no accessibility violations', async ({ page }) => {
  await resetStack();
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Criar meu acesso' })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations).toEqual([]);
});

test('login screen (password state, with error) has no accessibility violations', async ({
  page,
}) => {
  await page.request.post('/api/auth/setup', {
    data: { setup_secret: 'e2e-setup-secret', password: OWNER_PASSWORD },
  });
  await page.context().clearCookies(); // setup left an authenticated session in this context
  await page.goto('/login');
  await page.getByLabel('Senha de acesso').fill('senha errada suficiente');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Senha incorreta.');
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations).toEqual([]);
});
