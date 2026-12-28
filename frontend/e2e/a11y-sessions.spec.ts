import {
  at,
  collectPageErrors,
  escapeRegExp,
  expect,
  insideViewportWidth,
  loggedInPage,
  MICROPHONE_CONTEXT,
  noViolations,
  seedNotes,
  tapTargetsOfAtLeast44,
  test,
} from './fixtures';

// The fake microphone flags must be on the browser launch (top level); permission is granted per
// test by `loggedInPage(browser, { microphone: true })`, so the other tests never see a microphone.
test.use(MICROPHONE_CONTEXT);

const NOTES = [
  'Cena de série disparou busca por certeza\nPercebi que penso tanto antes de agir que travo.',
  'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
];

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

    // Phase 5 (C1): the Pauta renders Compartilhar seleção — a ≥ 44 px target inside the 360 px
    // viewport (D-10), then back to the 390 px of this spec's other surfaces
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByRole('button', { name: 'Compartilhar seleção' })).toBeVisible();
    await tapTargetsOfAtLeast44(page, `pauta share entry at 360 px (${colorScheme})`, [
      '.share-entry .btn',
    ]);
    await insideViewportWidth(page, `pauta share entry at 360 px (${colorScheme})`, [
      '.share-entry',
      '.share-entry .btn',
    ]);
    await noViolations(page, `agenda with the share entry at 360 px (${colorScheme})`);
    await page.setViewportSize({ width: 390, height: 844 });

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

/** The editorial audio player (owner, after the Phase 3 real-phone check) on the note sheet. */
test.describe('kept audio player', () => {
  const PLAYER_CONTROLS = ['.player__toggle', '.player__seek', '.player__speed'];

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`(${colorScheme}) axe clean while paused and playing; every control is 44 px tall`, async ({
      browser,
    }) => {
      const page = await loggedInPage(browser, { microphone: true });
      const errors = collectPageErrors(page);
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await page.getByRole('button', { name: 'Falar nota' }).click();
      await page.getByRole('dialog').waitFor();
      await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole('button', { name: 'Concluir e transcrever' }).click();
      const review = page.getByRole('dialog');
      await expect(review.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
        timeout: 15_000,
      });
      await review.getByRole('switch', { name: 'Guardar áudio' }).click();
      await review.getByRole('button', { name: 'Salvar na pauta' }).click();
      await expect(review).toBeHidden();
      await expect
        .poll(async () => (await (await page.request.get('/api/notes')).json())[0].has_audio)
        .toBe(true);
      await expect(page.locator('html')).toHaveAttribute('data-appearance', colorScheme);

      // The Caderno card opens the sheet with the player at rest (Ouvir áudio, 0:00)
      await page
        .getByRole('button', { name: /Percebi que penso tanto antes de agir/ })
        .first()
        .click();
      const sheet = page.getByRole('dialog', { name: 'Nota' });
      const play = sheet.getByRole('button', { name: 'Ouvir áudio' });
      await expect(play).toBeVisible();
      await expect(sheet.locator('.player__total')).toHaveText(/^\d:\d\d$/, { timeout: 10_000 });
      await page.waitForLoadState('networkidle');
      await noViolations(page, `kept audio player, paused (${colorScheme})`);
      await tapTargetsOfAtLeast44(page, `kept audio player (${colorScheme})`, PLAYER_CONTROLS);

      // Playing: the glyph and the label change, the clock moves, the fill grows
      await play.click();
      await expect(sheet.getByRole('button', { name: 'Pausar áudio' })).toBeVisible();
      await sheet.getByRole('button', { name: /^Velocidade / }).click(); // 1,25× while at it
      await noViolations(page, `kept audio player, playing (${colorScheme})`);
      await sheet.getByRole('button', { name: 'Pausar áudio' }).click();
      await expect(play).toBeVisible();
      expect(errors).toEqual([]);
      await page.context().close();
    });
  }
});
