import {
  at,
  escapeRegExp,
  expect,
  loggedInPage,
  MICROPHONE_CONTEXT,
  seedNotes,
  test,
} from './fixtures';

/** Phase 3, Pós-Sessão (Sketch 004 A): 3 skippable steps, live triage, dictation, mood, commitments. */

test.use(MICROPHONE_CONTEXT);

const NOTES = [
  'Ansiedade antes da reunião de terça\nAcordei com o peito apertado antecipando a fala do relatório.',
  'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
  'Perfeccionismo no projeto da firma\nRefiz o slide quatro vezes. Ninguém percebeu a diferença.',
];

test('closing a session in three steps: triage, dictation + mood, a commitment; pending items roll and the timeline keeps the session editable', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  const seeded = await seedNotes(
    page.request,
    NOTES.map((body) => ({ body })),
  );
  await page.goto('/sessions');
  await page.getByRole('button', { name: 'Fechar sessão' }).click();
  const flow = page.getByRole('dialog', { name: /Sessão #1 · registro/ });

  // Step 1: three undecided items; the counter is live
  await expect(flow.getByText('3 sem decidir (rolam sozinhos)')).toBeVisible();
  await flow
    .getByRole('radiogroup', { name: `Destino de: ${at(seeded, 0).title}` })
    .getByRole('radio', { name: /Citado/ })
    .click();
  await expect(flow.getByText('1 citado · 2 sem decidir (rolam sozinhos)')).toBeVisible();
  await flow
    .getByRole('radiogroup', { name: `Destino de: ${at(seeded, 1).title}` })
    .getByRole('radio', { name: /Não rolar/ })
    .click();
  await flow.getByRole('button', { name: 'Continuar' }).click();

  // Step 2: what resonated, dictated through the Phase 2 recorder on the fake microphone
  await flow.getByRole('button', { name: 'Ditar por voz' }).click();
  await page
    .getByRole('dialog', { name: 'Gravando áudio' })
    .getByRole('button', { name: 'Concluir e transcrever' })
    .click();
  const resonated = flow.getByRole('textbox', { name: 'O que ficou ressoando' });
  await expect(resonated).toHaveValue(/Percebi que penso tanto antes de agir/, { timeout: 15_000 });
  await flow.getByRole('radio', { name: 'Mais leve' }).click();
  await flow.getByRole('button', { name: 'Continuar' }).click();

  // Step 3: one commitment for the week
  await flow.getByRole('textbox', { name: 'Novo combinado' }).fill('Caminhar 3 vezes na semana');
  await flow.getByRole('button', { name: 'Adicionar' }).click();
  await expect(
    flow.getByRole('button', { name: 'Remover Caminhar 3 vezes na semana' }),
  ).toBeVisible(); // step 3 lists the commitments; the checkboxes appear on the agenda
  await flow.getByRole('button', { name: 'Salvar e fechar a sessão' }).click();
  await expect(flow).toBeHidden();

  // The agenda moved on: session #2, the undecided item rolled, the commitment on top
  await expect(page.getByRole('heading', { name: 'Sessão #2' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Caminhar 3 vezes na semana' })).toBeVisible();
  const rolled = page
    .getByRole('button', { name: new RegExp(escapeRegExp(at(seeded, 2).title)) })
    .first();
  await expect(rolled).toBeVisible();
  await expect(rolled.getByText('Rolou da #1')).toBeVisible();
  await expect(
    page.getByRole('button', { name: new RegExp(escapeRegExp(at(seeded, 0).title)) }),
  ).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Caminhar 3 vezes na semana' }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Caminhar 3 vezes na semana' })).toBeChecked();

  // The timeline shows the session card with the triage summary and stays editable
  await page.getByRole('radio', { name: 'Linha do tempo' }).click();
  const card = page.getByRole('article', { name: 'Sessão #1' });
  await expect(card).toBeVisible();
  await expect(card.getByText('1 citado · 1 rola · 1 não rolar')).toBeVisible();
  await expect(card.getByText(/Percebi que penso tanto antes de agir/)).toBeVisible();
  await card.getByRole('button', { name: 'Editar', exact: true }).click();
  await card
    .getByRole('textbox', { name: 'O que ficou ressoando' })
    .fill('Texto editado depois da sessão.');
  await card.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(card.getByText('Texto editado depois da sessão.')).toBeVisible();
  await page.reload();
  await page.getByRole('radio', { name: 'Linha do tempo' }).click();
  await expect(
    page.getByRole('article', { name: 'Sessão #1' }).getByText('Texto editado depois da sessão.'),
  ).toBeVisible();
  await page.context().close();
});

test('every step can be skipped and Pular on the last step finishes the session', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await seedNotes(page.request, [{ body: at(NOTES, 0) }]);
  await page.goto('/sessions');
  await page.getByRole('button', { name: 'Fechar sessão' }).click();
  const flow = page.getByRole('dialog', { name: /Sessão #1 · registro/ });
  await flow.getByRole('button', { name: 'Pular' }).click();
  await expect(flow.getByRole('textbox', { name: 'O que ficou ressoando' })).toBeVisible();
  await flow.getByRole('button', { name: 'Pular' }).click();
  await expect(flow.getByRole('textbox', { name: 'Novo combinado' })).toBeVisible();
  await flow.getByRole('button', { name: 'Pular' }).click();
  await expect(flow).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Sessão #2' })).toBeVisible();
  const list = (await (await page.request.get('/api/notes')).json()) as Array<{ status: string }>;
  expect(list.map((n) => n.status)).toEqual(['rola']); // the pending item rolled by itself
  await page.context().close();
});
