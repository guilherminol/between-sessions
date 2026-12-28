import {
  at,
  collectPageErrors,
  expect,
  expireShare,
  insideViewportWidth,
  loggedInPage,
  noViolations,
  openShareLink,
  publicContext,
  seedNotes,
  tapTargetsOfAtLeast44,
  test,
} from './fixtures';
import { baseURL } from './local-stack';

/**
 * Phase 5 a11y (plan 05-08, D-10): axe (WCAG 2.0/2.1 A+AA) in **Claro and Cacau** on every Phase 5
 * surface and state at **360 px** — the Pauta with the entry, step 1 with the search and the
 * commitments checked, step 2 with and without a link, the revoke confirm, the `Só texto` status,
 * Ajustes › Privacidade e dados with the card, the transparency drawer and the erase dialog — 0
 * violations, every control a 44 × 44 target, nothing sideways. The public therapist page is
 * checked as a standalone document in both `colorScheme` emulations (it follows the system).
 */

const WIDTH = 360;
const HEIGHT = 780;

const NOTES = [
  {
    body: 'Ansiedade antes da reunião de terça\nAcordei com o peito apertado antecipando a fala do relatório.',
    tags: ['Ansiedade', 'Trabalho'],
  },
  {
    body: 'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
    tags: ['Culpa'],
  },
  {
    body: 'Sono ruim depois de ver notícias\nTrês noites seguidas dormi mal depois do jornal da noite.',
  },
];
const COMMITMENTS = ['Caminhar três vezes por semana', 'Dormir antes de meia-noite'];

/** A 360 px page in one theme, on a stack whose agenda has two notes and two commitments. */
async function page360(browser: import('@playwright/test').Browser, colorScheme: 'light' | 'dark') {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  const res = await page.request.post('/api/appointments', {
    data: {
      held_on: '2026-12-24T18:30:00-03:00',
      triage: [{ note_id: at(seeded, 2).id, status: 'citado' }],
      commitments: COMMITMENTS,
    },
  });
  expect(res.status()).toBe(201);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await page.emulateMedia({ colorScheme });
  return { page, errors, seeded };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`(${colorScheme}) the Pauta entry, step 1 and step 2 are axe clean at 360 px with 44 px targets inside the viewport`, async ({
    browser,
  }) => {
    const { page, errors } = await page360(browser, colorScheme);
    await page.goto('/sessions');
    await page.getByRole('heading', { name: 'Sessão #2' }).waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

    // C1 · the entry on the Pauta
    await noViolations(page, `pauta with the entry (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `pauta entry (${colorScheme})`, ['.share-entry .btn']);
    await insideViewportWidth(page, `pauta entry (${colorScheme})`, [
      '.share-entry',
      '.share-entry .btn',
    ]);

    // C2–C3 · step 1 with the search answered and the commitments checked
    await page.getByRole('button', { name: 'Compartilhar seleção' }).click();
    const sheet = page.getByRole('dialog', { name: 'Compartilhar com o terapeuta' });
    await sheet.waitFor();
    await sheet
      .getByRole('region', { name: 'Pauta atual' })
      .getByRole('checkbox', { name: /Ansiedade antes da reunião de terça/ })
      .check();
    await sheet.getByRole('searchbox', { name: 'Buscar no caderno' }).fill('notícias');
    await sheet
      .getByRole('region', { name: 'Outras notas do caderno' })
      .getByRole('checkbox', { name: /Sono ruim depois de ver notícias/ })
      .check();
    await sheet
      .getByRole('region', { name: 'Combinados' })
      .getByRole('checkbox', { name: 'Incluir os combinados da última sessão (2)' })
      .check();
    await expect(sheet.locator('.sh__commit-list li')).toHaveCount(2);
    await noViolations(page, `step 1 with the search and the commitments (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `step 1 controls (${colorScheme})`, [
      '.sh__row', // every selection label (the agenda rows, the hit, the commitments row)
      '.sh__search',
      '.sh__foot-btn', // Ver prévia
      '.ns__back',
    ]);
    await insideViewportWidth(page, `step 1 inside 360 px (${colorScheme})`, [
      '.sh__stepper',
      '.sh__row',
      '.sh__search',
      '.sh__commit-list',
      '.sh__foot',
      '.sh__foot-btn',
    ]);

    // C4–C6 · step 2 without a link
    await page.getByRole('button', { name: 'Ver prévia' }).click();
    const preview = page.getByRole('dialog', { name: 'Prévia e link' });
    await expect(preview.getByRole('article', { name: 'Prévia do resumo' })).toBeVisible();
    await noViolations(page, `step 2 without a link (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `step 2 controls (${colorScheme})`, [
      '.sh__mode', // the three modes of the radiogroup
      '.doc__intro-input', // the opening note
      '.sh__opening .btn', // ✦ Sintetizar abertura
      '.sh__field input', // the alias
      '.sh__cta .btn--primary', // Criar link temporário
      '.ns__text-btn', // Editar seleção
      '.ns__back',
    ]);
    await insideViewportWidth(page, `step 2 inside 360 px (${colorScheme})`, [
      '.doc',
      '.sh__mode-seg',
      '.sh__modes',
      '.sh__field input',
      '.sh__cta',
    ]);

    // C7–C8 · with a link: the copy button, the revoke apart, its confirm
    await preview.getByRole('button', { name: 'Criar link temporário' }).click();
    await preview.getByRole('region', { name: 'Link temporário' }).waitFor();
    await noViolations(page, `step 2 with a link (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `link box and revoke (${colorScheme})`, [
      '.linkbox__copy', // Copiar
      '.ns__text-btn--danger', // Revogar link
    ]);
    await insideViewportWidth(page, `link box inside 360 px (${colorScheme})`, [
      '.linkbox',
      '.linkbox__row',
      '.linkbox__url',
      '.sh__revoke-row',
    ]);
    await preview.getByRole('button', { name: 'Revogar link' }).click();
    const confirm = preview.getByRole('alertdialog', { name: 'Revogar este link?' });
    await confirm.waitFor();
    await noViolations(page, `revoke confirm (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `revoke confirm actions (${colorScheme})`, [
      '.ns-confirm__row button',
    ]);
    await confirm.getByRole('button', { name: 'Cancelar' }).click();

    // C9 · the `Só texto` status
    await preview.getByRole('radio', { name: 'Só texto' }).click();
    await preview.getByRole('button', { name: 'Copiar texto do resumo' }).click();
    await expect(preview.getByRole('status')).toHaveText(
      '✓ Texto copiado! Nenhum link foi criado no servidor.',
    );
    await noViolations(page, `Só texto status (${colorScheme})`);
    await insideViewportWidth(page, `Só texto inside 360 px (${colorScheme})`, ['.sh__cta']);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) Ajustes › Privacidade e dados, the transparency drawer and the erase dialog are axe clean at 360 px with 44 px targets`, async ({
    browser,
  }) => {
    const { page, errors, seeded } = await page360(browser, colorScheme);
    const created = await page.request.post('/api/shares', {
      data: { note_ids: [at(seeded, 0).id], include_commitments: false, mode: 'hours24' },
    });
    expect(created.status()).toBe(201);
    await page.goto('/settings');
    const card = page.locator('.priv-card');
    await card.waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

    // C11 · the card with one link, the two exports, the row button and the erase door
    await expect(card.locator('.priv__link')).toHaveCount(1);
    await noViolations(page, `Ajustes with the card (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `card controls (${colorScheme})`, [
      '.priv__actions .btn', // Exportar JSON · Exportar Markdown
      '.priv__link-row', // Quem processa seus dados ›
      '.priv__danger', // Revogar (each link) · Apagar todos os meus dados
    ]);
    await insideViewportWidth(page, `card inside 360 px (${colorScheme})`, [
      '.priv-card',
      '.priv__link',
    ]);

    // The revoke confirm of the link row
    await card.getByRole('button', { name: 'Revogar', exact: true }).click();
    await card.getByRole('alertdialog', { name: 'Revogar este link?' }).waitFor();
    await noViolations(page, `link revoke confirm (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `link revoke confirm actions (${colorScheme})`, [
      '.ai-card__confirm-row button',
    ]);
    await card
      .getByRole('alertdialog', { name: 'Revogar este link?' })
      .getByRole('button', { name: 'Cancelar' })
      .click();

    // C12 · the transparency drawer
    const row = card.getByRole('button', { name: 'Quem processa seus dados' });
    await row.click();
    const drawer = page.getByRole('dialog', { name: 'Quem processa seus dados' });
    await drawer.waitFor();
    await expect(drawer.locator('.proc__item')).toHaveCount(3);
    await noViolations(page, `transparency drawer (${colorScheme})`);
    // On the fake stack both providers are local: no terms link is rendered (unit-tested in 05-07)
    await expect(drawer.locator('.proc__link')).toHaveCount(0);
    await tapTargetsOfAtLeast44(page, `transparency drawer (${colorScheme})`, [
      '.proc-drawer .vs-text-btn',
    ]);
    await insideViewportWidth(page, `transparency drawer inside 360 px (${colorScheme})`, [
      '.proc-drawer',
      '.proc__item',
    ]);
    await drawer.getByRole('button', { name: 'Fechar' }).click();

    // C13 · the erase dialog with its input and its two actions
    await card.getByRole('button', { name: 'Apagar todos os meus dados' }).click();
    const dialog = card.getByRole('alertdialog', { name: 'Apagar todos os meus dados?' });
    await dialog.waitFor();
    await noViolations(page, `erase dialog (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `erase dialog controls (${colorScheme})`, [
      '.confirm--erase .ai-card__confirm-row button', // Cancelar · Apagar tudo
      '.priv__erase-input',
    ]);
    await insideViewportWidth(page, `erase dialog inside 360 px (${colorScheme})`, [
      '.confirm--erase',
    ]);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) the public page as a standalone document: gate, open and expired pages are axe clean, the button is 44 px, nothing sideways, both token sets apply`, async ({
    browser,
  }) => {
    const { page: owner, errors, seeded } = await page360(browser, colorScheme);
    const created = (await (
      await owner.request.post('/api/shares', {
        data: {
          note_ids: [at(seeded, 0).id, at(seeded, 2).id],
          include_commitments: true,
          mode: 'single_use',
        },
      })
    ).json()) as { id: number; url: string };
    const context = await publicContext(browser);
    const publicPage = await context.newPage();
    await publicPage.setViewportSize({ width: WIDTH, height: HEIGHT });
    await publicPage.emulateMedia({ colorScheme });
    const background = colorScheme === 'dark' ? 'rgb(35, 23, 20)' : 'rgb(247, 244, 238)';
    const foreground = colorScheme === 'dark' ? 'rgb(227, 167, 91)' : 'rgb(142, 82, 56)';

    /** The document's own checks: one h1, no app chrome, the 44 px rule, no horizontal scroll. */
    const expectStandalone = async (label: string, hasButton: boolean) => {
      await publicPage.waitForLoadState('load');
      await expect(publicPage.locator('h1')).toHaveCount(1);
      await expect(publicPage.locator('#root')).toHaveCount(0); // no app chrome
      await expect(publicPage.locator('main')).toHaveCount(1);
      await noViolations(publicPage, `${label} (${colorScheme})`);
      await expect
        .poll(() => publicPage.evaluate(() => getComputedStyle(document.body).backgroundColor))
        .toBe(background); // the token set of the emulated scheme applies
      if (hasButton) {
        await tapTargetsOfAtLeast44(publicPage, `${label} (${colorScheme})`, [
          'button[type="submit"]',
        ]);
        await expect
          .poll(() =>
            publicPage.evaluate(
              () => getComputedStyle(document.querySelector('.pub button')!).backgroundColor,
            ),
          )
          .toBe(foreground);
      }
      const overflow = await publicPage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${label}: horizontal scroll at 360 px`).toBeLessThanOrEqual(0);
    };

    // The gate (GET): a real form with one 44 px button
    await openShareLink(publicPage, created.url);
    await expect(publicPage.getByRole('button', { name: 'Abrir resumo' })).toBeVisible();
    await expectStandalone('public gate', true);
    await expect(publicPage.locator('script')).toHaveCount(0);

    // The open page (the answer of POST /open, obtained through the API the Origin middleware
    // accepts from a request context; the browser's own form POST is the 05-04 defect of share.spec (h))
    const post = await context.request.post(`${created.url}/open`, {
      headers: { Origin: baseURL },
    });
    expect(post.status()).toBe(200);
    await publicPage.setContent(await post.text());
    await expect(publicPage.getByText('Combinados da semana')).toBeVisible();
    await expectStandalone('public open page', false);

    // The consumed page (the single use is spent)
    await openShareLink(publicPage, created.url);
    await expect(publicPage.getByRole('heading', { level: 1 })).toHaveText(
      'Este resumo já foi aberto',
    );
    await expectStandalone('public consumed page', false);

    // The expired page (time travel in the stack DB)
    const expiring = (await (
      await owner.request.post('/api/shares', {
        data: { note_ids: [at(seeded, 0).id], include_commitments: false, mode: 'hours24' },
      })
    ).json()) as { id: number; url: string };
    expireShare(expiring.id);
    await openShareLink(publicPage, expiring.url);
    await expect(publicPage.getByRole('heading', { level: 1 })).toHaveText('Este link expirou');
    await expectStandalone('public expired page', false);

    expect(errors).toEqual([]);
    await context.close();
    await owner.context().close();
  });
}
