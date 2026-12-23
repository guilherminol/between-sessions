import { expect, cdpAuthenticator, OWNER_PASSWORD, resetStack, test } from './fixtures';

test.describe.configure({ mode: 'serial' });

test('access end to end: setup, password login, passkey with the virtual authenticator, logout, guard', async ({
  page,
}) => {
  await resetStack();

  // (1) fresh stack: setup is required and writes are refused
  const status = await page.request.get('/api/auth/status');
  expect((await status.json()).setup_required).toBe(true);
  expect(
    (
      await page.request.post('/api/notes', {
        data: {
          body: 'x',
          client_id: '11111111-1111-4111-8111-111111111111',
          occurred_at: '2026-12-23T12:00:00Z',
        },
      })
    ).status(),
  ).toBe(401);

  // (2) a wrong setup secret is refused
  const wrong = await page.request.post('/api/auth/setup', {
    data: { setup_secret: 'not-the-secret', password: OWNER_PASSWORD },
  });
  expect(wrong.status()).toBe(403);

  // (3) the owner creates access in the browser and skips the passkey
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Criar meu acesso' })).toBeVisible();
  await page.getByLabel('Código de configuração').fill('e2e-setup-secret');
  await page.getByLabel('Escolha uma senha de acesso').fill(OWNER_PASSWORD);
  await page.getByLabel('Confirmar senha').fill(OWNER_PASSWORD);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Cadastrar uma passkey' })).toBeVisible();
  await page.getByRole('button', { name: 'Agora não' }).click();
  await expect(page.getByRole('heading', { name: 'Entre Sessões' })).toBeVisible();

  // (4) no passkey yet: Ajustes › Sair leads to a login screen without the passkey button;
  //     a wrong password shows the calm alert, the right one lands on the Inbox
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entre Sessões' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar com passkey' })).toHaveCount(0);
  await page.getByLabel('Senha de acesso').fill('senha errada suficiente');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Senha incorreta.');
  await page.getByLabel('Senha de acesso').fill(OWNER_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto da nota' })).toBeVisible();

  // (5) Ajustes: register a passkey with the virtual authenticator
  await cdpAuthenticator(page);
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByText('Nenhuma passkey cadastrada')).toBeVisible();
  await page.getByRole('button', { name: 'Cadastrar passkey' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem').first()).toContainText('Passkey 1');
  await expect(page.getByText('Nenhuma passkey cadastrada')).toHaveCount(0);

  // (6) log out from Ajustes: the login screen now offers the passkey, which logs in by itself
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Entrar com passkey' })).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com passkey' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto da nota' })).toBeVisible();

  // (7) a stranger (fresh context, no cookie) is redirected and refused by the API
  const stranger = await page.context().browser()!.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto('/');
  await strangerPage.waitForURL(/\/login$/);
  expect((await strangerPage.request.get('/api/notes')).status()).toBe(401);
  await stranger.close();

  // (8) the bootstrap is closed once the owner exists
  const again = await page.request.post('/api/auth/setup', {
    data: { setup_secret: 'e2e-setup-secret', password: OWNER_PASSWORD },
  });
  expect(again.status()).toBe(409);

  // The cookie is HttpOnly: no script on the page can read it
  const readable = await page.evaluate(() => document.cookie.includes('session='));
  expect(readable).toBe(false);
});

test('five wrong passwords in a minute hit the calm rate limit', async ({ page }) => {
  await resetStack();
  await page.request.post('/api/auth/setup', {
    data: { setup_secret: 'e2e-setup-secret', password: OWNER_PASSWORD },
  });
  await page.context().clearCookies(); // setup left an authenticated session in this context
  await page.goto('/login');
  const statuses: number[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/auth/login')) statuses.push(r.status());
  });
  for (let i = 0; i < 6; i += 1) {
    await page.getByLabel('Senha de acesso').fill('senha errada suficiente');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
  }
  expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
  expect(statuses[5]).toBe(429);
  await expect(page.getByRole('alert')).toContainText('Muitas tentativas');
});
