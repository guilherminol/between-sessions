import AxeBuilder from '@axe-core/playwright';

import { collectPageErrors, expect, loggedInPage, MICROPHONE_CONTEXT, test } from './fixtures';

test.use(MICROPHONE_CONTEXT);

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function noViolations(page: import('@playwright/test').Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    results.violations,
    `${label}: ${JSON.stringify(results.violations.map((v) => v.id))}`,
  ).toEqual([]);
}

/** Logged-in page already answering the system preference with the matching theme. */
async function themedPage(
  browser: import('@playwright/test').Browser,
  colorScheme: 'light' | 'dark',
): Promise<{ page: import('@playwright/test').Page; errors: string[] }> {
  const page = await loggedInPage(browser, { microphone: true });
  const errors = collectPageErrors(page);
  await page.emulateMedia({ colorScheme });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);
  return { page, errors };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the recording sheet (${colorScheme}) has no accessibility violations and a clean console`, async ({
    browser,
  }) => {
    const { page, errors } = await themedPage(browser, colorScheme);
    await page.getByRole('button', { name: 'Falar nota' }).click();
    await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('timer')).toHaveAttribute('aria-live', 'off');
    await noViolations(page, `recording (${colorScheme})`);
    // 1 part reads in the singular (owner-approved copy fix)
    await expect(page.getByText('Salvo no celular · 1 parte')).toBeVisible();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await page
      .getByRole('group', { name: 'Descartar' })
      .getByRole('button', { name: 'Descartar' })
      .click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`the review sheet (${colorScheme}) has no violations with 10 tags at 320 px, no horizontal scroll and a clean console`, async ({
    browser,
  }) => {
    const { page, errors } = await themedPage(browser, colorScheme);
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
    await dialog.getByRole('button', { name: 'Ver texto bruto' }).click();
    for (const name of [
      'Ansiedade',
      'Culpa',
      'Tristeza',
      'Raiva',
      'Alívio',
      'Gratidão',
      'Cansaço',
      'Esperança',
      'Trabalho',
      'Família',
    ]) {
      await dialog.getByRole('button', { name, exact: true }).click();
    }
    await expect(dialog.locator('.vs-chip--on')).toHaveCount(10);
    await page.setViewportSize({ width: 320, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await noViolations(page, `review (${colorScheme})`);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`the recovery banner (${colorScheme}) has no accessibility violations and a clean console`, async ({
    browser,
  }) => {
    const { page, errors } = await themedPage(browser, colorScheme);
    await page.getByRole('button', { name: 'Falar nota' }).click();
    await page.getByRole('dialog').waitFor();
    await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
      timeout: 15_000,
    });
    await page.reload(); // the OS-kill stand-in leaves an interrupted recording
    const banner = page.getByRole('status').filter({ hasText: 'celular' });
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await noViolations(page, `recovery banner (${colorScheme})`);
    expect(errors).toEqual([]);
    await page.context().close();
  });
}
