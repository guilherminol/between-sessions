import {
  at,
  collectPageErrors,
  expect,
  loggedInPage,
  MICROPHONE_CONTEXT,
  openNote,
  seedNotes,
  test,
} from './fixtures';

/** Phase 3, Folha da Nota (Sketch 003 A+C): edit, tags, connections, kept audio, deletion. */

const CLEAN_FIRST_LINE = 'Percebi que penso tanto antes de agir';

const NOTES = [
  {
    body: 'Cena de série disparou busca por certeza\nPercebi que penso tanto antes de agir que travo.',
    tags: ['Ansiedade', 'Trabalho'],
  },
  {
    body: 'Ansiedade antes da reunião de terça\nAcordei com o peito apertado antecipando a fala do relatório.',
    tags: ['Ansiedade', 'Trabalho'],
  },
  {
    body: 'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
    tags: ['Culpa'],
  },
];

test('the sheet edits title and text, tags in one tap, links a suggested note from either sheet and unlinks', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const seeded = await seedNotes(page.request, NOTES);
  await page.goto('/');
  await openNote(page, at(seeded, 0).title);
  const sheet = page.getByRole('dialog', { name: 'Nota' });

  // Edit title and clean text; the raw transcript is not editable (typed note: no raw)
  await sheet.getByRole('button', { name: 'Editar', exact: true }).click();
  await sheet
    .getByRole('textbox', { name: 'Título da nota' })
    .fill('Cena de série e a busca por certeza');
  await sheet
    .getByRole('textbox', { name: 'Texto da nota' })
    .fill('Percebi que penso tanto antes de agir que travo. Editado.');
  await sheet.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(
    sheet.getByRole('heading', { level: 3, name: 'Cena de série e a busca por certeza' }),
  ).toBeVisible();
  await page.reload();
  await openNote(page, 'Cena de série e a busca por certeza');
  await expect(page.getByRole('dialog', { name: 'Nota' }).getByText(/Editado\./)).toBeVisible();

  // One-tap tag: Cansaço joins Ansiedade and Trabalho
  const sheet2 = page.getByRole('dialog', { name: 'Nota' });
  await sheet2.getByRole('button', { name: 'Cansaço', exact: true }).click();
  await expect(sheet2.getByRole('button', { name: 'Remover Cansaço' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const saved = (
    (await (await page.request.get('/api/notes')).json()) as Array<{
      id: number;
      tags: Array<{ name: string }>;
    }>
  ).find((n) => n.id === at(seeded, 0).id);
  expect(saved?.tags.map((t) => t.name).sort()).toEqual(['Ansiedade', 'Cansaço', 'Trabalho']);

  // Status from the menu, then the agenda shows the note under the chosen status
  await sheet2.getByRole('button', { name: /Para levar/ }).click();
  await sheet2.getByRole('menuitemradio', { name: 'Rola', exact: true }).click();
  await expect(sheet2.getByRole('button', { name: /^Rola/ })).toBeVisible();

  // + Conectar: candidates ranked by shared tags, linked in one tap, visible on the other sheet
  await sheet2.getByRole('button', { name: 'Conectar', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Conectar com outra nota' });
  const candidate = drawer.getByRole('listitem').filter({ hasText: at(seeded, 1).title });
  await expect(candidate).toBeVisible();
  await expect(candidate.getByText('2 tags em comum')).toBeVisible();
  await candidate.getByRole('button', { name: 'Conectar', exact: true }).click();
  await expect(drawer.getByRole('listitem').filter({ hasText: at(seeded, 1).title })).toBeVisible(); // now linked
  await drawer.getByRole('button', { name: 'Fechar' }).click();
  await expect(
    sheet2.getByRole('list', { name: 'Conexões' }).getByText(at(seeded, 1).title),
  ).toBeVisible();
  await sheet2.getByRole('button', { name: /Voltar/ }).click();
  await openNote(page, at(seeded, 1).title);
  await expect(
    page.getByRole('dialog', { name: 'Nota' }).getByText('Cena de série e a busca por certeza'),
  ).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: /Desvincular/ })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Nota' }).getByText('Nenhuma conexão ainda'),
  ).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: /Voltar/ })
    .click();
  await openNote(page, 'Cena de série e a busca por certeza');
  await expect(
    page.getByRole('dialog', { name: 'Nota' }).getByText('Nenhuma conexão ainda'),
  ).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: /Voltar/ })
    .click();

  // Search inside the drawer narrows by text (FTS5)
  await openNote(page, at(seeded, 2).title);
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: 'Conectar', exact: true })
    .click();
  await drawer.getByRole('searchbox', { name: 'Buscar nota para conectar' }).fill('certeza');
  // The local ranking keeps tag-neighbours after the text matches: the match comes first, with its excerpt
  await expect(drawer.getByRole('listitem').first()).toContainText(
    'Cena de série e a busca por certeza',
  );
  await expect(drawer.getByRole('listitem').first()).toContainText('trecho parecido');
  expect(errors).toEqual([]);
  await page.context().close();
});

test.use(MICROPHONE_CONTEXT);
test('kept audio really loads in the sheet (CSP allows the Blob URL), can be erased alone, and the note can be deleted with confirmation', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  // Console errors (CSP refusals included), uncaught exceptions: the real-phone finding was a
  // `Refused to load media … blob:` console error while the element sat there, broken and silent.
  const errors = collectPageErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Falar nota' }).click();
  const record = page.getByRole('dialog');
  await record.waitFor();
  await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
    timeout: 15_000,
  });
  await record.getByRole('button', { name: 'Concluir e transcrever' }).click();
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

  // The card opens the sheet; the kept audio is there as the editorial player (owner: no native
  // controls, no white bar in Cacau, no download menu). The real <audio> stays headless and
  // really loaded the bytes; the player learns the length of the webm blob (Chrome says Infinity
  // until the end-seek), plays, pauses, seeks and changes speed with no console error.
  await openNote(page, CLEAN_FIRST_LINE);
  const sheet = page.getByRole('dialog', { name: 'Nota' });
  const audio = sheet.locator('audio');
  const play = sheet.getByRole('button', { name: 'Ouvir áudio' });
  const pause = sheet.getByRole('button', { name: 'Pausar áudio' });
  const seek = sheet.getByRole('slider', { name: 'Posição do áudio' });
  const speed = sheet.getByRole('button', { name: /^Velocidade / });
  const currentTime = () => audio.evaluate((el) => (el as HTMLAudioElement).currentTime);
  await expect(audio).toHaveCount(1);
  await expect(audio).not.toHaveAttribute('controls');
  await expect(audio).toHaveAttribute('preload', 'metadata');
  await expect
    .poll(() =>
      audio.evaluate((el) => {
        const media = el as HTMLAudioElement;
        return media.error === null && media.readyState >= 1;
      }),
    )
    .toBe(true);
  await expect(audio).toHaveJSProperty('error', null);
  await expect(play).toBeVisible();
  // The length of a MediaRecorder blob starts as Infinity; the player resolves it by the end-seek
  await expect(sheet.locator('.player__total')).toHaveText(/^\d:\d\d$/, { timeout: 10_000 });
  await expect(seek).toBeEnabled();
  await expect(seek).toHaveAttribute('aria-valuetext', /^0:00 de \d:\d\d$/);
  // Ouvir → Pausar, the clock moves, Pausar → Ouvir
  await play.click();
  await expect(pause).toBeVisible();
  await expect.poll(currentTime, { timeout: 10_000 }).toBeGreaterThan(1.05);
  await expect(sheet.locator('.player__elapsed')).toHaveText(/^0:0[1-9]$/);
  await pause.click();
  await expect(play).toBeVisible();
  expect(await audio.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(true);
  // The slider seeks by keyboard: Home is the start, End the end
  await seek.focus();
  await page.keyboard.press('Home');
  await expect.poll(currentTime).toBeLessThan(0.3);
  await expect(sheet.locator('.player__elapsed')).toHaveText('0:00');
  await page.keyboard.press('End');
  await expect
    .poll(() =>
      audio.evaluate((el) => {
        const media = el as HTMLAudioElement;
        return media.currentTime >= media.duration - 0.3;
      }),
    )
    .toBe(true);
  // Speed cycles 1× → 1,25× → 1,5× → 1× on the element
  await expect(speed).toHaveText('1×');
  await speed.click();
  await expect(speed).toHaveText('1,25×');
  await expect(speed).toHaveAccessibleName('Velocidade 1,25×');
  await expect(audio).toHaveJSProperty('playbackRate', 1.25);
  await speed.click();
  await expect(speed).toHaveText('1,5×');
  await expect(audio).toHaveJSProperty('playbackRate', 1.5);
  await speed.click();
  await expect(speed).toHaveText('1×');
  await expect(audio).toHaveJSProperty('playbackRate', 1);
  expect(errors).toEqual([]); // no CSP refusal, no console error while the player worked
  await sheet.getByRole('button', { name: 'Texto bruto' }).click();
  await expect(page.getByRole('dialog', { name: 'Transcrição bruta' })).toContainText(
    'Percebi que penso tanto   antes de agir',
  );
  await page
    .getByRole('dialog', { name: 'Transcrição bruta' })
    .getByRole('button', { name: 'Fechar' })
    .click();

  // Apagar só o áudio: the player goes, the text stays
  await sheet.getByRole('button', { name: 'Apagar só o áudio' }).click();
  await sheet
    .getByRole('alertdialog', { name: 'Apagar só o áudio' })
    .getByRole('button', { name: 'Apagar só o áudio' })
    .click();
  await expect(sheet.getByRole('button', { name: 'Ouvir áudio' })).toHaveCount(0);
  await expect(sheet.locator('audio')).toHaveCount(0);
  await expect(sheet.getByText(/Percebi que penso tanto antes de agir/).first()).toBeVisible();
  expect((await (await page.request.get('/api/notes')).json())[0].has_audio).toBe(false);

  // Excluir nota with confirmation: the card disappears and the API answers 404
  const id = (await (await page.request.get('/api/notes')).json())[0].id as number;
  await sheet.getByRole('button', { name: 'Excluir nota' }).click();
  await sheet
    .getByRole('alertdialog', { name: 'Excluir nota' })
    .getByRole('button', { name: 'Excluir', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Nota' })).toBeHidden();
  await expect(page.getByRole('button', { name: CLEAN_FIRST_LINE })).toHaveCount(0);
  expect((await page.request.get(`/api/notes/${id}`)).status()).toBe(404);
  expect(errors).toEqual([]);
  await page.context().close();
});
