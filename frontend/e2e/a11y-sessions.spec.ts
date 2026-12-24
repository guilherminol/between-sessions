import AxeBuilder from '@axe-core/playwright';

import {
  at,
  collectPageErrors,
  escapeRegExp,
  expect,
  loggedInPage,
  seedNotes,
  test,
} from './fixtures';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const NOTES = [
  'Cena de série disparou busca por certeza\nPercebi que penso tanto antes de agir que travo.',
  'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
];

async function noViolations(page: import('@playwright/test').Page, label: string): Promise<void> {
  // Let the in-flight requests settle (tags, agenda) so axe reads the resting state, never a spinner.
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    results.violations,
    `${label}: ${JSON.stringify(
      results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(' ')) })),
    )}`,
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label}: horizontal scroll`).toBeLessThanOrEqual(0);
}

/** The owner's 44 × 44 rule for the flow's navigation (axe's WCAG 2.1 tags do not size targets). */
async function tapTargetsOfAtLeast44(
  page: import('@playwright/test').Page,
  label: string,
  selectors: string[],
): Promise<void> {
  const sizes = await page.evaluate((list: string[]) => {
    return list.flatMap((selector) =>
      Array.from(document.querySelectorAll(selector)).map((el) => {
        const rect = el.getBoundingClientRect();
        return { selector, width: rect.width, height: rect.height };
      }),
    );
  }, selectors);
  expect(sizes.length, `${label}: every control exists`).toBeGreaterThanOrEqual(selectors.length);
  for (const size of sizes) {
    expect(size.height, `${label}: ${size.selector} 44 px tall`).toBeGreaterThanOrEqual(44);
    expect(size.width, `${label}: ${size.selector} 44 px wide`).toBeGreaterThanOrEqual(44);
  }
}

const FLOW_NAV = ['.ps__back', '.ps__close', '.stepper__step'];

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Phase 3 surfaces (${colorScheme}): agenda, timeline, note sheet with both drawers and post-session flow have no accessibility violations`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await seedNotes(
      page.request,
      NOTES.map((body) => ({ body })),
    );
    await page.emulateMedia({ colorScheme });
    await page.goto('/sessions');
    await page.getByRole('heading', { name: 'Sessão #1' }).waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);
    await noViolations(page, `agenda (${colorScheme})`);

    const item = page
      .getByRole('button', { name: new RegExp(escapeRegExp(at(NOTES, 0).split('\n')[0] ?? '')) })
      .first();
    await item.click();
    const sheet = page.getByRole('dialog', { name: 'Nota' });
    await sheet.waitFor();
    await noViolations(page, `note sheet (${colorScheme})`);
    await sheet.getByRole('button', { name: 'Texto bruto' }).click();
    await page.getByRole('dialog', { name: 'Transcrição bruta' }).waitFor();
    await noViolations(page, `raw drawer (${colorScheme})`);
    await page
      .getByRole('dialog', { name: 'Transcrição bruta' })
      .getByRole('button', { name: 'Fechar' })
      .click();
    await sheet.getByRole('button', { name: 'Conectar', exact: true }).click();
    await page.getByRole('dialog', { name: 'Conectar com outra nota' }).waitFor();
    await noViolations(page, `connect drawer (${colorScheme})`);
    await page
      .getByRole('dialog', { name: 'Conectar com outra nota' })
      .getByRole('button', { name: 'Fechar' })
      .click();
    await sheet.getByRole('button', { name: 'Editar', exact: true }).click();
    await noViolations(page, `note sheet editing (${colorScheme})`);
    await sheet.getByRole('button', { name: /Voltar/ }).click();

    await page.getByRole('radio', { name: 'Linha do tempo' }).click();
    await page.getByRole('searchbox', { name: 'Buscar nas notas' }).waitFor();
    await noViolations(page, `timeline (${colorScheme})`);
    await page.getByRole('radio', { name: 'Pauta' }).click();

    await page.getByRole('button', { name: 'Fechar sessão' }).click();
    const flow = page.getByRole('dialog', { name: /Sessão #1 · registro/ });
    await flow.waitFor();
    await noViolations(page, `post-session step 1 (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `post-session step 1 (${colorScheme})`, FLOW_NAV);
    await flow.getByRole('button', { name: 'Pular' }).click();
    await noViolations(page, `post-session step 2 (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `post-session step 2 (${colorScheme})`, FLOW_NAV);
    await flow.getByRole('button', { name: 'Pular' }).click();
    await noViolations(page, `post-session step 3 (${colorScheme})`);
    // Back one step, a jump through the stepper, then Fechar: the same bar on every step
    await flow.getByRole('button', { name: 'Voltar' }).click();
    await expect(flow.getByText('Passo 2 de 3')).toBeVisible();
    await noViolations(page, `post-session step 2 via ‹ Voltar (${colorScheme})`);
    await flow.getByRole('button', { name: '1 Pauta' }).click();
    await expect(flow.getByText('Passo 1 de 3')).toBeVisible();
    await noViolations(page, `post-session step 1 via the stepper (${colorScheme})`);
    await flow.getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(flow).toBeHidden();

    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Buscar nas notas' }).waitFor();
    await noViolations(page, `Caderno with the filter bar (${colorScheme})`);
    expect(errors).toEqual([]);
    await page.context().close();
  });
}
