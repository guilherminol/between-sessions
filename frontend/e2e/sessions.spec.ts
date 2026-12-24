import {
  at,
  closeSheet,
  escapeRegExp,
  expect,
  loggedInPage,
  openNote,
  seedNotes,
  test,
} from './fixtures';

/**
 * Phase 3, Sessões tab (Sketch 007): the agenda with its items, the editable next date, and the
 * timeline with search and the tag filter — against the real backend (FTS5 through /api/notes).
 */

const NOTES = [
  {
    body: 'Cena de série disparou busca por certeza\nPercebi que penso tanto antes de agir.',
    tags: ['Ansiedade', 'Trabalho'],
  },
  {
    body: 'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
    tags: ['Culpa'],
  },
  {
    body: 'Sono ruim depois de ver notícias\nTrês noites seguidas dormi mal depois do jornal da noite.',
    tags: ['Sono'],
  },
];

test('the agenda lists every note as Para levar, opens the note sheet from an item and keeps the edited next date', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collect(page);
  const seeded = await seedNotes(page.request, NOTES);
  await page.goto('/sessions');
  await expect(page.getByRole('heading', { name: 'Sessão #1' })).toBeVisible();
  await expect(page.getByText('Para levar · 3')).toBeVisible();
  for (const note of seeded) {
    const item = page.getByRole('button', { name: new RegExp(escapeRegExp(note.title)) }).first();
    await expect(item).toBeVisible();
    await expect(item).not.toHaveAttribute('aria-label'); // the card content is its name
  }

  await openNote(page, at(seeded, 0).title);
  await expect(page.getByRole('dialog', { name: 'Nota' })).toContainText(at(seeded, 0).title);
  await closeSheet(page);
  await expect(
    page.getByRole('button', { name: new RegExp(escapeRegExp(at(seeded, 0).title)) }).first(),
  ).toBeFocused();

  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  const date = page.getByLabel('Data da próxima consulta');
  await date.fill('2027-01-14');
  await page.getByRole('button', { name: 'Salvar data' }).click();
  await expect(page.getByText(/14 de janeiro/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/14 de janeiro/)).toBeVisible();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('the Linha do tempo searches the notes (FTS5, diacritic-insensitive) and filters by tag', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  await seedNotes(page.request, NOTES);
  await page.goto('/sessions');
  await page.getByRole('radio', { name: 'Linha do tempo' }).click();
  const view = page.getByRole('region', { name: 'Linha do tempo' });
  await expect(view.getByRole('heading', { name: /Desde a última sessão/ })).toBeVisible();
  await expect(
    view.getByRole('button', { name: 'Culpa no domingo por tirar tempo próprio' }),
  ).toBeVisible();

  const search = view.getByRole('searchbox', { name: 'Buscar nas notas' });
  await search.fill('certeza');
  await expect(
    view.getByRole('button', { name: 'Cena de série disparou busca por certeza' }),
  ).toBeVisible();
  await expect(
    view.getByRole('button', { name: 'Culpa no domingo por tirar tempo próprio' }),
  ).toHaveCount(0);
  await search.fill('CERTEZA'); // diacritics and case do not matter
  await expect(
    view.getByRole('button', { name: 'Cena de série disparou busca por certeza' }),
  ).toBeVisible();
  await search.fill('');

  await view.getByRole('button', { name: 'Sono', exact: true }).click();
  await expect(
    view.getByRole('button', { name: 'Sono ruim depois de ver notícias' }),
  ).toBeVisible();
  await expect(
    view.getByRole('button', { name: 'Culpa no domingo por tirar tempo próprio' }),
  ).toHaveCount(0);
  await view.getByRole('button', { name: 'Limpar' }).click();
  await expect(
    view.getByRole('button', { name: 'Culpa no domingo por tirar tempo próprio' }),
  ).toBeVisible();
  await page.context().close();
});

function collect(page: import('@playwright/test').Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
      errors.push(`console: ${msg.text()}`);
    }
  });
  return errors;
}
