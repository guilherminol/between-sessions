import {
  collectPageErrors,
  expect,
  insideViewportWidth,
  loggedInPage,
  noViolations,
  openNote,
  seedNoteWithCrisis,
  seedNotes,
  tapTargetsOfAtLeast44,
  test,
} from './fixtures';

/**
 * Phase 4 a11y (plan 04-05): axe (WCAG 2.0/2.1 A+AA) in **Claro and Cacau** on every AI surface —
 * the consent gate, the Ajustes › IA card (given, confirm, revoked), the note sheet with the
 * organize preview, the tag suggestions, the radar (local + synthesized), the connect drawer with
 * suggestions, the questions drawer (empty, questions, crisis) and the Pauta grouped by theme —
 * 0 violations, no horizontal scroll, a clean console, and the owner's 44 × 44 rule on every ✦
 * button, ghost chip and consent action. Phase 4 polish: ✦ Reescrever, the four-button bar and
 * the Texto original drawer are checked at **360 px** as well.
 */

for (const colorScheme of ['light', 'dark'] as const) {
  test(`(${colorScheme}) consent gate, Ajustes › IA and the revoke confirm are axe clean with 44 px actions`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await seedNotes(page.request, [{ body: 'Cena de série disparou busca por certeza' }]);
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page
      .getByRole('button', { name: /Cena de série disparou busca por certeza/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Nota' });
    await sheet.waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

    // The gate, open on the first ✦ tap (no consent yet)
    await sheet.getByRole('button', { name: '✦ Organizar texto' }).click();
    const gate = page.getByRole('alertdialog', { name: 'Antes de usar a IA' });
    await gate.waitFor();
    await noViolations(page, `consent gate (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `consent gate (${colorScheme})`, ['.ai-consent__row button']);
    await gate.getByRole('button', { name: 'Agora não' }).click();
    await noViolations(page, `sheet with consent declined (${colorScheme})`);

    // Ajustes › IA: declined → authorize → given → revoke confirm → revoked
    await page.goto('/settings');
    await page.getByRole('heading', { level: 3, name: 'Inteligência artificial' }).waitFor();
    await noViolations(page, `Ajustes › IA, not authorized (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `Ajustes › IA (${colorScheme})`, [
      '.ai-card .panel__actions > *',
    ]);
    await page.getByRole('button', { name: 'Autorizar a IA' }).click();
    await page.getByRole('alertdialog', { name: 'Antes de usar a IA' }).waitFor();
    await page.getByRole('button', { name: 'Entendi e autorizo' }).click();
    await expect(page.getByText(/Autorizado em /)).toBeVisible();
    await noViolations(page, `Ajustes › IA, authorized (${colorScheme})`);
    await page.getByRole('button', { name: 'Revogar consentimento' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Revogar o uso de IA?' });
    await confirm.waitFor();
    await noViolations(page, `revoke confirm (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `revoke confirm (${colorScheme})`, [
      '.ai-card__confirm-row button',
    ]);
    await confirm.getByRole('button', { name: 'Revogar', exact: true }).click();
    await expect(page.getByText(/Revogado em /)).toBeVisible();
    await noViolations(page, `Ajustes › IA, revoked (${colorScheme})`);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) the note sheet with the preview, the tag suggestions and the synthesized radar is axe clean`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await seedNotes(page.request, [
      {
        body: 'Cena de série disparou busca por certeza\nPercebi que penso tanto antes de agir.',
        tags: ['Ansiedade', 'Trabalho'],
      },
      {
        body: 'Ansiedade antes da reunião de terça\nAcordei com o peito apertado.',
        tags: ['Ansiedade', 'Trabalho'],
      },
      { body: 'Culpa no domingo por tirar tempo próprio', tags: ['Culpa'] },
    ]);
    expect((await page.request.post('/api/ai/consent')).status()).toBe(204);
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page
      .getByRole('button', { name: /Cena de série disparou busca por certeza/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Nota' });
    await sheet.waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

    // The radar's local lines (free) and the ✦ row at rest
    await expect(sheet.getByRole('list', { name: 'Recorrências locais' })).toContainText(
      'Ansiedade · 2 notas',
    );
    await noViolations(page, `sheet with the local radar (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `sheet ✦ row and radar (${colorScheme})`, [
      '.ai-actions__btn',
      '.radar__btn',
      '.radar__link',
    ]);

    // The organize preview
    await sheet.getByRole('button', { name: '✦ Organizar texto' }).click();
    await expect(page.getByRole('region', { name: 'Texto organizado' })).toBeVisible();
    await noViolations(page, `organize preview (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `organize preview (${colorScheme})`, [
      '.ai-card__foot button',
    ]);
    await page
      .getByRole('region', { name: 'Texto organizado' })
      .getByRole('button', { name: 'Descartar' })
      .click();
    // The radar synthesized (this note shares Ansiedade/Trabalho with another one)
    await sheet.getByRole('button', { name: '✦ Sintetizar padrão' }).click();
    await expect(sheet.locator('.radar__synth')).toBeVisible();
    await noViolations(page, `radar synthesized (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `radar synthesized (${colorScheme})`, ['.radar__link']);
    await sheet.getByRole('button', { name: /Voltar/ }).click();
    await expect(sheet).toBeHidden();

    // The tag suggestions (the note already carries Ansiedade/Trabalho: the fake offers both →
    // the "already on the note" hint; on the Culpa note they are ghost chips)
    await openNote(page, 'Culpa no domingo por tirar tempo próprio');
    const sheet2 = page.getByRole('dialog', { name: 'Nota' });
    await sheet2.getByRole('button', { name: '✦ Sugerir tags' }).click();
    await expect(sheet2.getByRole('button', { name: 'Adicionar tag Trabalho' })).toBeVisible();
    await noViolations(page, `tag suggestions (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `tag suggestions (${colorScheme})`, [
      '.vs-chip--ghost',
      '.ai-sug__dismiss',
    ]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) the connect drawer with AI suggestions and the questions drawer (empty, questions, crisis) are axe clean`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await seedNotes(page.request, [
      { body: 'Cena de série disparou busca por certeza', tags: ['Ansiedade'] },
      { body: 'Ansiedade antes da reunião de terça', tags: ['Ansiedade'] },
      { body: 'Sono ruim depois de ver notícias', tags: ['Sono'] },
    ]);
    await seedNoteWithCrisis(page.request);
    expect((await page.request.post('/api/ai/consent')).status()).toBe(204);
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page
      .getByRole('button', { name: /Cena de série disparou busca por certeza/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Nota' });
    await sheet.waitFor();

    // Connect drawer: empty, then with the AI suggestions
    await sheet.getByRole('button', { name: 'Conectar', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'Conectar com outra nota' });
    await drawer.waitFor();
    await noViolations(page, `connect drawer (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `connect drawer (${colorScheme})`, ['.sug__btn']);
    await drawer.getByRole('button', { name: '✦ Sugerir conexões' }).click();
    await expect(drawer.getByRole('list', { name: 'Sugestões da IA' })).toBeVisible();
    await noViolations(page, `connect drawer with AI suggestions (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `connect drawer suggestions (${colorScheme})`, [
      '.sug__action',
    ]);
    await drawer.getByRole('button', { name: 'Fechar' }).click();

    // Questions drawer: empty → questions
    await sheet.getByRole('toolbar').getByRole('button', { name: 'Pergunta IA' }).click();
    const questions = page.getByRole('dialog', { name: 'Pergunta IA' });
    await questions.waitFor();
    await noViolations(page, `questions drawer, empty (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `questions drawer (${colorScheme})`, ['.q__btn']);
    await questions.getByRole('button', { name: '✦ Gerar perguntas' }).click();
    await expect(questions.getByRole('list', { name: 'Perguntas reflexivas' })).toBeVisible();
    await noViolations(page, `questions drawer, questions (${colorScheme})`);
    await questions.getByRole('button', { name: 'Fechar' }).click();

    // Questions drawer on the crisis note: the CVV block replaces everything
    await sheet.getByRole('button', { name: /Voltar/ }).click();
    await page
      .getByRole('button', { name: /Estou pensando em me matar/ })
      .first()
      .click();
    await page
      .getByRole('dialog', { name: 'Nota' })
      .getByRole('toolbar')
      .getByRole('button', { name: 'Pergunta IA' })
      .click();
    const crisisDrawer = page.getByRole('dialog', { name: 'Pergunta IA' });
    await crisisDrawer.getByRole('button', { name: '✦ Gerar perguntas' }).click();
    const block = page.getByRole('region', { name: 'Um apoio agora' });
    await expect(block).toBeVisible();
    await noViolations(page, `questions drawer, crisis (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `crisis block link (${colorScheme})`, ['.ai-crisis__body a']);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) ✦ Reescrever, the four-button bar and the Texto original drawer are axe clean at 360 px`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await seedNotes(page.request, [
      { body: 'tipo fiquei travada na reuniao, a cabeca em branco', tags: ['Ansiedade'] },
    ]);
    expect((await page.request.post('/api/ai/consent')).status()).toBe(204);
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page
      .getByRole('button', { name: /tipo fiquei travada na reuniao/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog', { name: 'Nota' });
    await sheet.waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

    // The ✦ row with three buttons at 360 px: it wraps, nothing runs past the viewport
    await expect(sheet.locator('.ai-actions__btn')).toHaveCount(3);
    await noViolations(page, `sheet ✦ row at 360 px (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `sheet ✦ row at 360 px (${colorScheme})`, [
      '.ai-actions__btn',
    ]);
    await insideViewportWidth(page, `sheet ✦ row at 360 px (${colorScheme})`, ['.ai-actions__btn']);

    // The rewrite preview and its two actions
    await sheet.getByRole('button', { name: '✦ Reescrever' }).click();
    const preview = page.getByRole('region', { name: 'Texto reescrito' });
    await expect(preview).toBeVisible();
    await noViolations(page, `rewrite preview at 360 px (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `rewrite preview (${colorScheme})`, [
      '.ai-card__foot button',
    ]);
    await insideViewportWidth(page, `rewrite preview at 360 px (${colorScheme})`, ['.ai-card']);
    await preview.getByRole('button', { name: 'Aceitar' }).click();
    await expect(preview).toBeHidden();

    // The bar now has four buttons, each a 44 px target inside 360 px
    const bar = sheet.getByRole('toolbar');
    await expect(bar.getByRole('button')).toHaveCount(4);
    await noViolations(page, `sheet with the four-button bar (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `four-button bar (${colorScheme})`, ['.ns__bar-btn']);
    await insideViewportWidth(page, `four-button bar (${colorScheme})`, ['.ns__bar-btn']);

    // The Texto original drawer
    await bar.getByRole('button', { name: 'Texto original' }).click();
    const drawer = page.getByRole('dialog', { name: 'Texto original' });
    await drawer.waitFor();
    await noViolations(page, `Texto original drawer (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `Texto original drawer (${colorScheme})`, [
      '.ns__original-btn',
    ]);
    await insideViewportWidth(page, `Texto original drawer (${colorScheme})`, [
      '.ns-drawer--original',
    ]);
    expect(errors).toEqual([]);
    await page.context().close();
  });

  test(`(${colorScheme}) the Pauta grouped by theme is axe clean with 44 px items`, async ({
    browser,
  }) => {
    const page = await loggedInPage(browser);
    const errors = collectPageErrors(page);
    await seedNotes(page.request, [
      { body: 'Cena de série disparou busca por certeza', tags: ['Ansiedade', 'Trabalho'] },
      { body: 'Ansiedade antes da reunião de terça', tags: ['Ansiedade'] },
      { body: 'Culpa no domingo por tirar tempo próprio', tags: ['Culpa'] },
    ]);
    expect((await page.request.post('/api/ai/consent')).status()).toBe(204);
    await page.emulateMedia({ colorScheme });
    await page.goto('/sessions');
    await page.getByRole('heading', { name: 'Sessão #1' }).waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);
    await noViolations(page, `pauta with the ✦ group button (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `pauta group button (${colorScheme})`, [
      '.agenda-themes__btn',
      '.view-seg__option',
    ]);
    await page.getByRole('button', { name: '✦ Agrupar por tema' }).click();
    await expect(page.locator('.theme-group')).toHaveCount(2);
    await noViolations(page, `pauta grouped by theme (${colorScheme})`);
    await tapTargetsOfAtLeast44(page, `pauta grouped by theme (${colorScheme})`, [
      '.theme-group button',
    ]);
    expect(errors).toEqual([]);
    await page.context().close();
  });
}
