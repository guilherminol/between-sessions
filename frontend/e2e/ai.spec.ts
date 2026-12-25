import {
  aiCalls,
  at,
  collectPageErrors,
  escapeRegExp,
  expect,
  loggedInPage,
  openNote,
  openQuestionsDrawer,
  seedNoteWithCrisis,
  seedNotes,
  test,
} from './fixtures';

/**
 * Phase 4, contained AI (Sketch 008): on the local stack with `LLM_PROVIDER=fake` every AI tap
 * answers from the canned fake provider and the crisis lexicon still runs on the input — so the
 * consent flow, the organize preview, the tag and connection suggestions, the hybrid radar, the
 * Pergunta IA drawer, the CVV block, the Pauta by theme and the Ajustes transparency with the
 * revocation are proven end to end, and `GET /api/ai/status` → `calls` proves "no AI without a tap".
 */

const CONSENT_TITLE = 'Antes de usar a IA';
const CRISIS_TITLE = 'Um apoio agora';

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

/** Consent given straight through the API (the gate itself has its own test). */
async function consentThroughApi(page: import('@playwright/test').Page): Promise<void> {
  const res = await page.request.post('/api/ai/consent');
  expect(res.status()).toBe(204);
}

async function openSheet(page: import('@playwright/test').Page, title: string) {
  await page.goto('/');
  await openNote(page, title);
  return page.getByRole('dialog', { name: 'Nota' });
}

test('(a) the first ✦ tap shows the highlighted consent; Agora não keeps everything off; Ajustes › IA authorizes and unlocks', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  const sheet = await openSheet(page, at(seeded, 0).title);
  expect(await aiCalls(page)).toBe(0);
  await expect(page.getByRole('alertdialog', { name: CONSENT_TITLE })).toHaveCount(0);

  // First AI tap → the gate with the three facts; nothing ran.
  await sheet.getByRole('button', { name: '✦ Organizar texto' }).click();
  const gate = page.getByRole('alertdialog', { name: CONSENT_TITLE });
  await gate.waitFor();
  await expect(gate).toHaveAttribute('aria-modal', 'true');
  await expect(gate).toContainText('O que é enviado.');
  await expect(gate).toContainText('Para quem.');
  await expect(gate).toContainText('Teste (fake)'); // the active provider is named in the facts
  await expect(gate).toContainText('rodando no seu próprio servidor'); // the fake is local
  await expect(gate).toContainText('O que nunca acontece.');
  await expect(gate).toContainText('LGPD, art. 11');
  await expect(gate.getByRole('button', { name: 'Entendi e autorizo' })).toBeFocused();
  expect(await aiCalls(page)).toBe(0);

  // Agora não: no request, every ✦ of the sheet is off with the Ajustes hint, still no call.
  await gate.getByRole('button', { name: 'Agora não' }).click();
  await expect(gate).toBeHidden();
  await expect(sheet.getByRole('button', { name: '✦ Organizar texto' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: '✦ Reescrever' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: '✦ Sugerir tags' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Pergunta IA' })).toBeDisabled();
  await expect(
    sheet.getByText('Autorize o uso de IA em Ajustes › IA para usar este recurso.'),
  ).toBeVisible();
  expect(await aiCalls(page)).toBe(0);
  const status = (await (await page.request.get('/api/ai/status')).json()) as {
    consent: { given: boolean };
  };
  expect(status.consent.given).toBe(false);

  // Ajustes › IA › Autorizar a IA opens the same gate; Entendi e autorizo records it on the server.
  await page.goto('/settings');
  await page.getByRole('heading', { level: 3, name: 'Inteligência artificial' }).waitFor();
  await page.getByRole('button', { name: 'Autorizar a IA' }).click();
  const gate2 = page.getByRole('alertdialog', { name: CONSENT_TITLE });
  await gate2.waitFor();
  await gate2.getByRole('button', { name: 'Entendi e autorizo' }).click();
  await expect(gate2).toBeHidden();
  await expect(page.getByText(/Autorizado em /)).toBeVisible();
  const after = (await (await page.request.get('/api/ai/status')).json()) as {
    consent: { given: boolean };
  };
  expect(after.consent.given).toBe(true);

  // Back on the sheet: the same tap now runs (one call) and shows the preview.
  const sheet2 = await openSheet(page, at(seeded, 0).title);
  await sheet2.getByRole('button', { name: '✦ Organizar texto' }).click();
  await expect(page.getByRole('region', { name: 'Texto organizado' })).toBeVisible();
  expect(await aiCalls(page)).toBe(1);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(b) ✦ Organizar texto: the preview is editable, Aceitar updates only the clean text (reload proves it), Descartar changes nothing', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  const sheet = await openSheet(page, at(seeded, 0).title);

  // Descartar: nothing changes, the notice says so.
  await sheet.getByRole('button', { name: '✦ Organizar texto' }).click();
  const preview = page.getByRole('region', { name: 'Texto organizado' });
  await expect(preview).toBeVisible();
  // A seeded note is typed: Aceitar keeps its first version (Phase 4 polish).
  await expect(preview).toContainText('fica guardado em Texto original.');
  await preview.getByRole('button', { name: 'Descartar' }).click();
  await expect(preview).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Prévia descartada. Nada mudou na nota.');
  let note = (await (await page.request.get(`/api/notes/${at(seeded, 0).id}`)).json()) as {
    body: string;
    original_body: string | null;
  };
  expect(note.body).toBe(NOTES[0]!.body);
  expect(note.original_body).toBeNull(); // Descartar kept nothing

  // Aceitar with an edit: only `body` changes and the server keeps the first version once;
  // the note keeps its title line, reload shows both.
  await sheet.getByRole('button', { name: '✦ Organizar texto' }).click();
  const textbox = preview.getByRole('textbox', { name: 'Texto organizado (prévia editável)' });
  await expect(textbox).toHaveValue(/Percebi que penso tanto antes de agir que travo\./);
  await textbox.fill('Percebi que penso tanto antes de agir que travo. Editado na prévia.');
  await preview.getByRole('button', { name: 'Aceitar' }).click();
  await expect(preview).toBeHidden();
  await expect(page.getByRole('status')).toContainText(
    'Texto atualizado. O texto como era antes fica em Texto original.',
  );
  await expect(sheet.getByText('Editado na prévia.')).toBeVisible();
  await expect(
    sheet.getByRole('toolbar').getByRole('button', { name: 'Texto original' }),
  ).toBeVisible();
  note = (await (await page.request.get(`/api/notes/${at(seeded, 0).id}`)).json()) as {
    body: string;
    original_body: string | null;
  };
  expect(note.body).toBe('Percebi que penso tanto antes de agir que travo. Editado na prévia.');
  expect(note.original_body).toBe(NOTES[0]!.body);
  await page.reload();
  await openNote(page, 'Cena de série disparou busca por certeza');
  await expect(page.getByRole('dialog', { name: 'Nota' })).toContainText('Editado na prévia.');
  await expect(page.getByRole('dialog', { name: 'Nota' })).not.toContainText('Antes de usar a IA');
  expect(errors).toEqual([]);
  await page.context().close();
});

test("(c) ✦ Sugerir tags offers ghost chips; one tap makes the chip the patient's own, capitalized on the server", async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  const sheet = await openSheet(page, at(seeded, 2).title); // the Culpa note: Ansiedade/Trabalho are new
  await sheet.getByRole('button', { name: '✦ Sugerir tags' }).click();
  const chip = sheet.getByRole('button', { name: 'Adicionar tag Trabalho' });
  await expect(chip).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Adicionar tag Ansiedade' })).toBeVisible();
  await chip.click();
  await expect(sheet.getByRole('button', { name: 'Remover Trabalho' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sheet.getByRole('button', { name: 'Adicionar tag Trabalho' })).toHaveCount(0);
  // The remaining suggestion survives the first add and goes the same way.
  await sheet.getByRole('button', { name: 'Adicionar tag Ansiedade' }).click();
  await expect(sheet.getByRole('button', { name: 'Remover Ansiedade' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const note = (await (await page.request.get(`/api/notes/${at(seeded, 2).id}`)).json()) as {
    tags: Array<{ name: string }>;
  };
  expect(note.tags.map((t) => t.name).sort()).toEqual(['Ansiedade', 'Culpa', 'Trabalho']);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(d) ✦ Sugerir conexões in + Conectar lists suggestions with a reason; Conectar links in one tap and both sheets show it', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  const sheet = await openSheet(page, at(seeded, 0).title);
  await sheet.getByRole('button', { name: 'Conectar', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Conectar com outra nota' });
  await drawer.waitFor();
  await expect(drawer.getByRole('list', { name: 'Sugestões da IA' })).toHaveCount(0); // nothing before the tap
  await drawer.getByRole('button', { name: '✦ Sugerir conexões' }).click();
  const list = drawer.getByRole('list', { name: 'Sugestões da IA' });
  await expect(list).toBeVisible();
  const item = list.getByRole('listitem').filter({ hasText: at(seeded, 1).title });
  await expect(item).toBeVisible();
  await expect(item.locator('.sug__reason')).toHaveText(/./); // the short reason, italic
  await item.getByRole('button', { name: 'Conectar', exact: true }).click();
  await expect(drawer.getByRole('list', { name: 'Conexões' })).toContainText(at(seeded, 1).title);
  await expect(list.getByRole('listitem').filter({ hasText: at(seeded, 1).title })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Fechar' }).click();
  await expect(sheet.getByRole('list', { name: 'Conexões' })).toContainText(at(seeded, 1).title);
  await sheet.getByRole('button', { name: /Voltar/ }).click();
  await openNote(page, at(seeded, 1).title);
  await expect(page.getByRole('dialog', { name: 'Nota' })).toContainText(at(seeded, 0).title);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(e) the radar shows the local recurrences on open without a call; ✦ Sintetizar padrão adds the synthesis with the related links', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  const sheet = await openSheet(page, at(seeded, 0).title); // no consent yet: the local part is free
  const radar = sheet.getByRole('region', { name: 'Padrões' });
  await expect(radar).toBeVisible();
  const lines = radar.getByRole('list', { name: 'Recorrências locais' });
  await expect(lines).toContainText('Ansiedade · 2 notas');
  await expect(lines).toContainText('Trabalho · 2 notas');
  await expect(radar.getByRole('button', { name: '✦ Sintetizar padrão' })).toBeEnabled();
  expect(await aiCalls(page)).toBe(0);
  await expect(radar.getByText('Notas relacionadas:')).toHaveCount(0);

  await consentThroughApi(page);
  await radar.getByRole('button', { name: '✦ Sintetizar padrão' }).click();
  await expect(radar.locator('.radar__synth')).toHaveText(
    'Ansiedade e trabalho aparecem juntos nas últimas semanas.',
  );
  await expect(radar.getByText('Notas relacionadas:')).toBeVisible();
  const related = radar
    .getByRole('button', { name: 'Abrir a nota Ansiedade antes da reunião de terça' })
    .first();
  await expect(related).toBeVisible();
  expect(await aiCalls(page)).toBe(1);
  await related.click();
  // The same sheet now shows the other note (its title is the sheet heading)…
  await expect(
    page.getByRole('dialog', { name: 'Nota' }).getByRole('heading', { level: 3 }),
  ).toHaveText(at(seeded, 1).title);
  // …and the synthesis belonged to the previous sheet session only.
  await expect(
    page.getByRole('dialog', { name: 'Nota' }).getByText('Notas relacionadas:'),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(f) ✦ Pergunta IA: generate → saved on the note → reload shows them without a new call → Gerar novas replaces', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  await openSheet(page, at(seeded, 0).title);
  const drawer = await openQuestionsDrawer(page);
  await expect(drawer).toContainText('Uma ou duas perguntas curtas e abertas sobre esta nota');
  await expect(drawer.getByRole('textbox')).toHaveCount(0); // no chat, ever
  expect(await aiCalls(page)).toBe(0);

  await drawer.getByRole('button', { name: '✦ Gerar perguntas' }).click();
  const list = drawer.getByRole('list', { name: 'Perguntas reflexivas' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list).toContainText('O que você percebeu nesse momento?');
  await expect(drawer.getByRole('status')).toContainText('geradas por Teste (fake)');
  expect(await aiCalls(page)).toBe(1);
  const note = (await (await page.request.get(`/api/notes/${at(seeded, 0).id}`)).json()) as {
    ai_questions: string[];
    ai_questions_at: string;
  };
  expect(note.ai_questions).toHaveLength(2);
  expect(note.ai_questions_at).toBeTruthy();

  // Reload: the saved questions are there on open, no new call; Gerar novas replaces them.
  await page.reload();
  await openNote(page, at(seeded, 0).title);
  const drawer2 = await openQuestionsDrawer(page);
  await expect(
    drawer2.getByRole('list', { name: 'Perguntas reflexivas' }).getByRole('listitem'),
  ).toHaveCount(2);
  expect(await aiCalls(page)).toBe(1);
  // The "Salvas em" line is already there from the reloaded note, so the proof of the second
  // call is the server's counter and a newer `ai_questions_at`, then the settled drawer.
  await drawer2.getByRole('button', { name: 'Gerar novas perguntas' }).click();
  await expect.poll(() => aiCalls(page)).toBe(2);
  const again = (await (await page.request.get(`/api/notes/${at(seeded, 0).id}`)).json()) as {
    ai_questions: string[];
    ai_questions_at: string;
  };
  expect(again.ai_questions).toHaveLength(2);
  expect(new Date(again.ai_questions_at).getTime()).toBeGreaterThan(
    new Date(note.ai_questions_at).getTime(),
  );
  await expect(drawer2.getByRole('status')).toContainText('Salvas em ');
  await expect(drawer2.getByRole('button', { name: 'Gerar novas perguntas' })).toBeEnabled();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(g) a crisis note answers every AI tap with the factual CVV block and nothing else', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const crisis = await seedNoteWithCrisis(page.request);
  await consentThroughApi(page);
  await openSheet(page, crisis.title);

  const drawer = await openQuestionsDrawer(page);
  await drawer.getByRole('button', { name: '✦ Gerar perguntas' }).click();
  const block = page.getByRole('region', { name: CRISIS_TITLE });
  await expect(block).toBeVisible();
  await expect(block.getByRole('link', { name: 'CVV · ligue 188' })).toHaveAttribute(
    'href',
    'tel:188',
  );
  await expect(block).toContainText('Fale também com seu terapeuta');
  await expect(drawer.getByRole('list', { name: 'Perguntas reflexivas' })).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: /Gerar/ })).toHaveCount(0);
  expect(await aiCalls(page)).toBe(0); // a crisis signal never reaches the provider
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  const sheet = page.getByRole('dialog', { name: 'Nota' });
  await sheet.getByRole('button', { name: '✦ Sintetizar padrão' }).click();
  await expect(sheet.getByRole('region', { name: CRISIS_TITLE })).toBeVisible();
  await expect(sheet.getByText('Notas relacionadas:')).toHaveCount(0);
  expect(await aiCalls(page)).toBe(0);
  const note = (await (await page.request.get(`/api/notes/${crisis.id}`)).json()) as {
    ai_questions: string[] | null;
  };
  expect(note.ai_questions).toBeNull();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(h) Pauta: ✦ Agrupar por tema groups every item under a theme; Ordem cronológica goes back; no note changes', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  const before = (await (await page.request.get('/api/notes')).json()) as Array<{
    id: number;
    status: string;
    title: string;
  }>;
  await page.goto('/sessions');
  await page.getByRole('heading', { name: 'Sessão #1' }).waitFor();
  await expect(page.getByText('Só visual: nenhuma nota é alterada.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Por tema' })).toBeDisabled();

  await page.getByRole('button', { name: '✦ Agrupar por tema' }).click();
  await expect(page.getByRole('radio', { name: 'Por tema' })).toBeChecked();
  await expect(
    page.getByText('Temas sugeridos pela IA · toque num item para abrir a nota.'),
  ).toBeVisible();
  // The fake provider groups by first tag: Ansiedade (2) and Culpa (1); every item exactly once.
  const groups = page.locator('.theme-group');
  await expect(groups).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Ansiedade' })).toContainText('2 notas');
  await expect(page.getByRole('region', { name: 'Culpa' })).toContainText('1 nota');
  for (const note of seeded) {
    await expect(
      page
        .locator('.theme-group')
        .getByRole('button', { name: new RegExp(escapeRegExp(note.title)) }),
    ).toHaveCount(1);
  }
  await page
    .getByRole('region', { name: 'Culpa' })
    .getByRole('button', { name: new RegExp(escapeRegExp(at(seeded, 2).title)) })
    .click();
  await expect(page.getByRole('dialog', { name: 'Nota' })).toContainText(at(seeded, 2).title);
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: /Voltar/ })
    .click();

  await page.getByRole('radio', { name: 'Ordem cronológica' }).click();
  await expect(page.getByRole('radio', { name: 'Ordem cronológica' })).toBeChecked();
  await expect(page.locator('.theme-group')).toHaveCount(0);
  await expect(page.getByText('Para levar · 3')).toBeVisible();
  await page.getByRole('radio', { name: 'Por tema' }).click(); // back to the groups: no new request
  await expect(page.locator('.theme-group')).toHaveCount(2);
  const after = (await (await page.request.get('/api/notes')).json()) as Array<{
    id: number;
    status: string;
    title: string;
  }>;
  expect(after.map((n) => [n.id, n.status, n.title])).toEqual(
    before.map((n) => [n.id, n.status, n.title]),
  );
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(i) Ajustes › IA names both providers and the consent state; Revogar turns every ✦ off without a reload; Autorizar a IA reopens the gate', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, NOTES);
  await consentThroughApi(page);
  await page.goto('/settings');
  const card = page.locator('.ai-card');
  await card.waitFor();
  await expect(card).toContainText('Inteligência artificial');
  await expect(card).toContainText('Provedor de IA');
  await expect(card).toContainText('Teste (fake)'); // the AI provider is named
  await expect(card).toContainText('Local · nada sai do servidor'); // the fake runs "locally"
  await expect(card).toContainText('Transcrição de voz');
  await expect(card).toContainText('Autorizado em ');
  await card.getByRole('button', { name: 'Revogar consentimento' }).click();
  const confirm = card.getByRole('alertdialog', { name: 'Revogar o uso de IA?' });
  await confirm.waitFor();
  await confirm.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirm).toBeHidden();
  await expect(card).toContainText('Autorizado em ');
  await card.getByRole('button', { name: 'Revogar consentimento' }).click();
  await card
    .getByRole('alertdialog', { name: 'Revogar o uso de IA?' })
    .getByRole('button', { name: 'Revogar', exact: true })
    .click();
  await expect(card).toContainText('Revogado em ');
  const status = (await (await page.request.get('/api/ai/status')).json()) as {
    consent: { given: boolean };
  };
  expect(status.consent.given).toBe(false);

  // Every ✦ is off on the sheet and on the Pauta — through the tab bar, so the page session
  // (the consent store) is the one that just revoked: no reload.
  await page.getByRole('link', { name: 'Caderno' }).click();
  await openNote(page, at(seeded, 0).title);
  const sheet = page.getByRole('dialog', { name: 'Nota' });
  await expect(sheet.getByRole('button', { name: '✦ Organizar texto' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: '✦ Reescrever' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: '✦ Sugerir tags' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Pergunta IA' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: '✦ Sintetizar padrão' })).toBeDisabled();
  await sheet.getByRole('button', { name: /Voltar/ }).click();
  await page.getByRole('link', { name: 'Sessões' }).click();
  await page.getByRole('heading', { name: 'Sessão #1' }).waitFor();
  await expect(page.getByRole('button', { name: '✦ Agrupar por tema' })).toBeDisabled();
  await expect(
    page.getByText('Autorize o uso de IA em Ajustes › IA para usar este recurso.'),
  ).toBeVisible();

  // Autorizar a IA reopens the gate and the consent comes back.
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await card.getByRole('button', { name: 'Autorizar a IA' }).click();
  const gate = page.getByRole('alertdialog', { name: CONSENT_TITLE });
  await gate.waitFor();
  await gate.getByRole('button', { name: 'Entendi e autorizo' }).click();
  await expect(card).toContainText('Autorizado em ');
  expect(await aiCalls(page)).toBe(0); // transparency and revocation never call the provider
  expect(errors).toEqual([]);
  await page.context().close();
});

/** A typed thought that is hard to read; the fake rewrite drops `tipo` and opens with a new line. */
const TYPED_BODY =
  'tipo fiquei travada na reuniao, a cabeca em branco\ne depois fiquei me cobrando o dia todo';
const REWRITTEN =
  'Em outras palavras: fiquei travada na reuniao, a cabeca em branco e depois fiquei me cobrando o dia todo';

test('(j) ✦ Reescrever: the rewritten preview → Aceitar keeps the first version in Texto original → Restaurar original brings it back (reload proves both); a crisis note gets the CVV block with no call', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedNotes(page.request, [{ body: TYPED_BODY, tags: ['Ansiedade'] }]);
  const noteId = at(seeded, 0).id;
  const readNote = async () =>
    (await (await page.request.get(`/api/notes/${noteId}`)).json()) as {
      body: string;
      original_body: string | null;
      raw_transcript: string | null;
    };
  await consentThroughApi(page);
  const sheet = await openSheet(page, at(seeded, 0).title);
  const bar = sheet.getByRole('toolbar');
  await expect(bar.getByRole('button', { name: 'Texto bruto' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Texto original' })).toHaveCount(0); // nothing kept yet

  // Descartar: nothing changes, nothing is kept, one call was made.
  await sheet.getByRole('button', { name: '✦ Reescrever' }).click();
  const preview = page.getByRole('region', { name: 'Texto reescrito' });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('fica guardado em Texto original.');
  const textbox = preview.getByRole('textbox', { name: 'Texto reescrito (prévia editável)' });
  await expect(textbox).toHaveValue(REWRITTEN); // clearly not the input, the same idea
  await expect(preview).toHaveAttribute('aria-label', 'Texto reescrito');
  await preview.getByRole('button', { name: 'Descartar' }).click();
  await expect(preview).toBeHidden();
  let note = await readNote();
  expect(note.body).toBe(TYPED_BODY);
  expect(note.original_body).toBeNull();
  expect(await aiCalls(page)).toBe(1);

  // Aceitar: `body` is the rewrite and the server keeps the first version exactly once.
  await sheet.getByRole('button', { name: '✦ Reescrever' }).click();
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Aceitar' }).click();
  await expect(preview).toBeHidden();
  await expect(page.getByRole('status')).toContainText(
    'Texto atualizado. O texto como era antes fica em Texto original.',
  );
  await expect(sheet.getByText(REWRITTEN)).toBeVisible();
  note = await readNote();
  expect(note.body).toBe(REWRITTEN);
  expect(note.original_body).toBe(TYPED_BODY);
  expect(note.raw_transcript).toBeNull();
  expect(await aiCalls(page)).toBe(2);

  // The bar gained Texto original; the drawer shows the kept text read-only and restores it.
  const opener = bar.getByRole('button', { name: 'Texto original' });
  await opener.click();
  const drawer = page.getByRole('dialog', { name: 'Texto original' });
  await drawer.waitFor();
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await expect(drawer.locator('.vs-raw p')).toHaveText(TYPED_BODY);
  await expect(drawer).toContainText('Texto original · imutável');
  await expect(drawer.getByRole('textbox')).toHaveCount(0); // never edited here
  await drawer.getByRole('button', { name: 'Restaurar original' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Texto original restaurado.');
  await expect(sheet.getByText(TYPED_BODY)).toBeVisible();
  await expect(sheet.getByText(REWRITTEN)).toHaveCount(0);
  note = await readNote();
  expect(note.body).toBe(TYPED_BODY);
  expect(note.original_body).toBe(TYPED_BODY); // the snapshot itself is immutable
  expect(await aiCalls(page)).toBe(2); // a restore is a plain edit, never a call

  // Reload: both persist and the drawer is still there; nothing new was called.
  await page.reload();
  await openNote(page, at(seeded, 0).title);
  const sheet2 = page.getByRole('dialog', { name: 'Nota' });
  await sheet2.getByRole('toolbar').getByRole('button', { name: 'Texto original' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Texto original' }).locator('.vs-raw p'),
  ).toHaveText(TYPED_BODY);
  expect(await aiCalls(page)).toBe(2);

  // A crisis note: ✦ Reescrever answers the factual CVV block and nothing else, no call.
  const crisis = await seedNoteWithCrisis(page.request);
  await page.reload();
  await openNote(page, crisis.title);
  const crisisSheet = page.getByRole('dialog', { name: 'Nota' });
  await crisisSheet.getByRole('button', { name: '✦ Reescrever' }).click();
  const block = crisisSheet.getByRole('region', { name: CRISIS_TITLE });
  await expect(block).toBeVisible();
  await expect(block.getByRole('link', { name: 'CVV · ligue 188' })).toHaveAttribute(
    'href',
    'tel:188',
  );
  await expect(crisisSheet.getByRole('region', { name: 'Texto reescrito' })).toHaveCount(0);
  expect(await aiCalls(page)).toBe(2);
  expect(errors).toEqual([]);
  await page.context().close();
});
