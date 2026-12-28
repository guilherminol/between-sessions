import type { APIRequestContext, Locator, Page } from '@playwright/test';

import {
  aiCalls,
  at,
  collectPageErrors,
  escapeRegExp,
  expect,
  expireShare,
  loggedInPage,
  openShareLink,
  publicContext,
  seedNoteWithCrisis,
  seedNotes,
  shareCount,
  test,
} from './fixtures';

/**
 * Phase 5, selective sharing (Sketch 009, plans 05-01…05-08): the whole flow on the local stack
 * with `LLM_PROVIDER=fake` — the entry on the Pauta, step 1 (the agenda on top with nothing
 * checked, the Caderno search finding a note outside the agenda, the optional commitments), step 2
 * (the preview is the selected notes, anonymous by default, the optional alias, `✦ Sintetizar
 * abertura` behind the consent door with the CVV block on a crisis note), the three modes,
 * `✓ Link copiado!`, the separated revoke — and the public therapist page opened in a fresh
 * context without cookies: the gate shows no note, `Abrir resumo` reveals the document once, and
 * an expired, consumed or revoked link says so without a note (D-01…D-04, SHR-01…04, ACC-02).
 */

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
    tags: ['Sono'],
  },
];
/** The second line of each seeded note: a body sentence is never a title, so it proves the text. */
const BODY_LINES = [
  'Acordei com o peito apertado antecipando a fala do relatório.',
  'Passei a semana na rotina e no domingo bateu culpa.',
  'Três noites seguidas dormi mal depois do jornal da noite.',
];
const COMMITMENTS = [
  'Caminhar três vezes por semana',
  'Dormir antes de meia-noite',
  'Escrever no diário à noite',
];
const CRISIS_TITLE = 'Um apoio agora';

interface Seeded {
  /** The two notes on the agenda of session #2. */
  agenda: Array<{ id: number; title: string }>;
  /** Triaged `citado` in session #1: in the Caderno, not on the agenda. */
  offAgenda: { id: number; title: string };
}

/**
 * Three notes, then session #1 closed with three commitments and the third note triaged `citado`:
 * the agenda of session #2 holds the first two notes and the commitments of session #1; the third
 * note stays in the Caderno only, so the share search is the one way to reach it.
 */
async function seedForShare(request: APIRequestContext): Promise<Seeded> {
  const seeded = await seedNotes(request, NOTES);
  const res = await request.post('/api/appointments', {
    data: {
      held_on: '2026-12-24T18:30:00-03:00',
      triage: [{ note_id: at(seeded, 2).id, status: 'citado' }],
      commitments: COMMITMENTS,
    },
  });
  expect(res.status(), 'close session #1').toBe(201);
  return { agenda: seeded.slice(0, 2), offAgenda: at(seeded, 2) };
}

/** Consent given / revoked straight through the API (the gate itself has the Phase 4 specs). */
async function consentThroughApi(request: APIRequestContext): Promise<void> {
  expect((await request.post('/api/ai/consent')).status()).toBe(204);
}
async function revokeConsentThroughApi(request: APIRequestContext): Promise<void> {
  expect((await request.delete('/api/ai/consent')).status()).toBe(204);
}

/** `Compartilhar seleção` on the Pauta the page already shows → step 1 of the sheet. */
async function openSheetFromPauta(page: Page): Promise<Locator> {
  await page.getByRole('heading', { name: 'Sessão #2' }).waitFor();
  await page.getByRole('button', { name: 'Compartilhar seleção' }).click();
  const sheet = page.getByRole('dialog', { name: 'Compartilhar com o terapeuta' });
  await sheet.waitFor();
  return sheet;
}

/** Sessões › Pauta → `Compartilhar seleção` → step 1 of the sheet. */
async function openSheet(page: Page): Promise<Locator> {
  await page.goto('/sessions');
  return openSheetFromPauta(page);
}

/** Step 1 with two notes chosen — one from the agenda, the off-agenda one through the search. */
async function selectTwoNotes(page: Page, seeded: Seeded, withCommitments = false): Promise<void> {
  const sheet = page.getByRole('dialog', { name: 'Compartilhar com o terapeuta' });
  const agenda = sheet.getByRole('region', { name: 'Pauta atual' });
  await agenda
    .getByRole('checkbox', { name: new RegExp(escapeRegExp(at(seeded.agenda, 0).title)) })
    .check();
  await sheet.getByRole('searchbox', { name: 'Buscar no caderno' }).fill('notícias');
  const others = sheet.getByRole('region', { name: 'Outras notas do caderno' });
  await others
    .getByRole('checkbox', { name: new RegExp(escapeRegExp(seeded.offAgenda.title)) })
    .check();
  if (withCommitments) {
    await sheet
      .getByRole('region', { name: 'Combinados' })
      .getByRole('checkbox', { name: 'Incluir os combinados da última sessão (3)' })
      .check();
  }
}

/** `Ver prévia` → step 2, once the document arrived. */
async function toPreview(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Ver prévia' }).click();
  const sheet = page.getByRole('dialog', { name: 'Prévia e link' });
  await expect(sheet.getByRole('article', { name: 'Prévia do resumo' })).toBeVisible();
  return sheet;
}

/** The url of the link box (the only place the token ever appears). */
async function linkUrl(page: Page): Promise<string> {
  const url = await page.locator('.linkbox__url').textContent();
  expect(url).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);
  return url ?? '';
}

/** `GET /s/…` through a cookie-less request: the headers and the raw HTML of the page. */
async function publicGet(page: Page, url: string) {
  const res = await page.request.get(url);
  expect(res.status()).toBe(200);
  const headers = res.headers();
  expect(headers['cache-control']).toBe('no-store');
  expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  expect(headers['set-cookie']).toBeUndefined();
  expect(headers['content-type']).toContain('text/html');
  return { html: await res.text() };
}

/** The five public pages (05-UI-SPEC.md C10): one `h1`, one sentence, and never a note. */
const PUBLIC_STATES = {
  gate: { heading: 'Resumo para a sessão' },
  open: { heading: 'Resumo para a sessão' },
  consumed: {
    heading: 'Este resumo já foi aberto',
    sentence:
      'Este link era de leitura única e já foi usado. Peça à pessoa um novo link, se precisar.',
  },
  expired: {
    heading: 'Este link expirou',
    sentence: 'O resumo não está mais disponível. Peça à pessoa um novo link, se precisar.',
  },
  revoked: {
    heading: 'Este link foi revogado',
    sentence: 'Quem criou o resumo cancelou o link. Fale com a pessoa, se precisar.',
  },
  invalid: {
    heading: 'Link inválido',
    sentence: 'Este link não corresponde a nenhum resumo.',
  },
} as const;

/**
 * The public page in one state: its one `h1`, its one sentence, no app shell — and, except on
 * the open page, no note text at all; only the gate offers `Abrir resumo` (D-04, ACC-02).
 */
async function expectPublicState(page: Page, state: keyof typeof PUBLIC_STATES): Promise<void> {
  const copy = PUBLIC_STATES[state];
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.heading);
  if ('sentence' in copy) await expect(page.getByText(copy.sentence)).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('#root')).toHaveCount(0); // never the app shell
  if (state === 'gate') {
    await expect(page.getByRole('button', { name: 'Abrir resumo' })).toBeVisible();
  } else {
    await expect(page.getByRole('button', { name: 'Abrir resumo' })).toHaveCount(0);
  }
  if (state !== 'open') {
    for (const text of BODY_LINES) await expect(page.getByText(text)).toHaveCount(0);
  }
}

test('(a) the Pauta shows Compartilhar seleção; the sheet opens as a modal dialog with the two-step stepper and ‹ Voltar returns to the entry', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await seedForShare(page.request);
  expect(await shareCount(page.request)).toBe(0);

  await page.goto('/sessions');
  await page.getByRole('heading', { name: 'Sessão #2' }).waitFor();
  const entry = page.getByRole('button', { name: 'Compartilhar seleção' });
  await expect(entry).toBeVisible();
  await expect(page.getByText('Só o que você escolher, por um link temporário.')).toBeVisible();

  await entry.click();
  const sheet = page.getByRole('dialog', { name: 'Compartilhar com o terapeuta' });
  await sheet.waitFor();
  await expect(sheet).toHaveAttribute('aria-modal', 'true');
  await expect(sheet.getByText('Privado por padrão')).toBeVisible();
  const steps = sheet.getByRole('list', { name: '1 Selecionar · 2 Prévia e link' });
  await expect(steps.getByRole('listitem')).toHaveText(['1 Selecionar', '2 Prévia e link']);
  await expect(steps.getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');
  await expect(
    sheet.getByRole('heading', { level: 2, name: 'Compartilhar com o terapeuta' }),
  ).toBeVisible();

  await sheet.getByRole('button', { name: '‹ Voltar' }).click();
  await expect(sheet).toBeHidden();
  await expect(entry).toBeFocused();
  expect(await shareCount(page.request)).toBe(0); // entering sends nothing
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(b) step 1: nothing is checked and Ver prévia stays disabled; the search finds a note outside the agenda; the commitments block is unchecked and lists 3 when checked', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  const sheet = await openSheet(page);

  // The agenda on top: both notes, nothing checked; the third note is not offered
  const agenda = sheet.getByRole('region', { name: 'Pauta atual' });
  await expect(agenda.getByRole('checkbox')).toHaveCount(2);
  await expect(sheet.getByRole('checkbox')).toHaveCount(3); // two agenda rows + the commitments row
  for (const checkbox of await sheet.getByRole('checkbox').all()) {
    await expect(checkbox).not.toBeChecked();
  }
  await expect(agenda).not.toContainText(seeded.offAgenda.title);
  await expect(sheet.getByRole('status')).toHaveText(
    '0 selecionadas · o restante fica só com você',
  );
  await expect(sheet.getByRole('button', { name: 'Ver prévia' })).toBeDisabled();
  await expect(sheet.getByText(/Nunca entram: texto bruto, texto original, áudios/)).toBeVisible();

  // The commitments block: unchecked, and the three commitments show when checked
  const commitments = sheet.getByRole('region', { name: 'Combinados' });
  const include = commitments.getByRole('checkbox', {
    name: 'Incluir os combinados da última sessão (3)',
  });
  await expect(include).not.toBeChecked();
  await expect(commitments.getByRole('listitem')).toHaveCount(0);
  await include.check();
  await expect(commitments.getByRole('listitem')).toHaveText(COMMITMENTS);
  await expect(sheet.getByRole('status')).toHaveText(
    '0 selecionadas · o restante fica só com você',
  );
  await expect(sheet.getByRole('button', { name: 'Ver prévia' })).toBeDisabled(); // still no note
  await include.uncheck();
  await expect(commitments.getByRole('listitem')).toHaveCount(0);

  // The search reaches the note that is not on the agenda; one note enables the preview
  await sheet.getByRole('searchbox', { name: 'Buscar no caderno' }).fill('notícias');
  const others = sheet.getByRole('region', { name: 'Outras notas do caderno' });
  const hit = others.getByRole('checkbox', {
    name: new RegExp(escapeRegExp(seeded.offAgenda.title)),
  });
  await hit.check();
  await expect(hit).toBeChecked();
  await expect(others).not.toContainText('já na pauta');
  await expect(sheet.getByRole('status')).toHaveText('1 selecionada · o restante fica só com você');
  await expect(sheet.getByRole('button', { name: 'Ver prévia' })).toBeEnabled();
  expect(await shareCount(page.request)).toBe(0); // selecting writes nothing
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(c) step 2: the preview is exactly the two selected notes, De Anônimo, an empty opening note; the alias Gui changes the byline and an empty alias restores Anônimo', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  await openSheet(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);

  const article = sheet.getByRole('article', { name: 'Prévia do resumo' });
  await expect(article.locator('.doc__note-title')).toHaveText([
    at(seeded.agenda, 0).title,
    seeded.offAgenda.title,
  ]);
  await expect(article).not.toContainText(at(seeded.agenda, 1).title);
  await expect(article.locator('.doc__title')).toHaveText('Resumo para a sessão');
  await expect(article.locator('.doc__eyebrow')).toHaveText(/^Resumo pré-sessão · \d+ de \w+\.$/);
  await expect(article.locator('.doc__by')).toHaveText('De Anônimo · 2 notas');
  const intro = sheet.getByRole('textbox', { name: 'Nota de abertura (opcional, editável)' });
  await expect(intro).toHaveValue('');
  // The document copies each note's `body` exactly as it is stored (title line included)
  await expect(article.locator('.doc__body')).toHaveText([at(NOTES, 0).body, at(NOTES, 2).body]);
  await expect(article).not.toContainText('Combinados da semana');
  // Nothing but the selected notes ever enters: no raw text, no audio, no AI question
  expect(await shareCount(page.request)).toBe(0);

  // The optional alias signs the document; empty again, it is anonymous again
  const alias = sheet.getByRole('textbox', { name: 'Apelido ou título (opcional)' });
  await alias.fill('Gui');
  await expect(article.locator('.doc__by')).toHaveText('De Gui · 2 notas');
  await alias.fill('');
  await expect(article.locator('.doc__by')).toHaveText('De Anônimo · 2 notas');
  await expect(sheet.getByText('Fica anônimo se deixar vazio.')).toBeVisible();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(d) ✦ Sintetizar abertura with the consent given: one provider call, two editable lines in the opening note, the note blocks untouched', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  await consentThroughApi(page.request);
  const calls = await aiCalls(page);
  await openSheet(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);
  const article = sheet.getByRole('article', { name: 'Prévia do resumo' });
  const intro = sheet.getByRole('textbox', { name: 'Nota de abertura (opcional, editável)' });
  const bodiesBefore = await article.locator('.doc__body').allTextContents();
  const titlesBefore = await article.locator('.doc__note-title').allTextContents();
  await expect(intro).toHaveValue('');

  await sheet.getByRole('button', { name: '✦ Sintetizar abertura' }).click();
  await expect(intro).not.toHaveValue('');
  const opening = await intro.inputValue();
  expect(opening.split('\n')).toHaveLength(2);
  expect(opening).toMatch(/^Essa semana pensei em .+\.\nQuero levar isso para a sessão\.$/);
  expect(await aiCalls(page)).toBe(calls + 1); // exactly one call
  await expect(article.locator('.doc__body')).toHaveText(bodiesBefore); // the notes stay
  await expect(article.locator('.doc__note-title')).toHaveText(titlesBefore);

  // The lines are a draft: editable, and the document itself never changes
  await intro.fill('Hoje quero falar só do sono.');
  await expect(intro).toHaveValue('Hoje quero falar só do sono.');
  await expect(article.locator('.doc__body')).toHaveText(bodiesBefore);
  expect(await aiCalls(page)).toBe(calls + 1); // editing calls nothing
  const notes = (await (await page.request.get('/api/notes')).json()) as Array<{
    id: number;
    ai_questions: string[] | null;
    body: string;
  }>;
  expect(notes.map((n) => n.ai_questions)).toEqual([null, null, null]); // nothing written
  expect(notes.find((n) => n.id === at(seeded.agenda, 0).id)?.body).toBe(at(NOTES, 0).body);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(e) a consent revoked through the API: once the page session knows it (Ajustes › IA reads the status), the ✦ button is disabled with the Ajustes hint; the deterministic preview keeps working', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  await consentThroughApi(page.request);
  await revokeConsentThroughApi(page.request);
  const calls = await aiCalls(page);

  // The consent store is the Phase 4 one (D-14): a surface reads the status, and the tab bar
  // keeps that knowledge in the page session — no reload (the proof of the Phase 4 spec).
  await page.goto('/settings');
  await expect(page.locator('.ai-card')).toContainText('Ainda não autorizado');
  await expect(page.getByRole('button', { name: 'Autorizar a IA' })).toBeVisible();
  await page.getByRole('link', { name: 'Sessões' }).click();
  await openSheetFromPauta(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);

  const synthesize = sheet.getByRole('button', { name: '✦ Sintetizar abertura' });
  await expect(synthesize).toBeDisabled();
  await expect(sheet.getByRole('alert')).toHaveText(
    'Autorize o uso de IA em Ajustes › IA para usar este recurso.',
  );
  await synthesize.click({ force: true }); // a disabled button does nothing: no gate, no call
  await expect(page.getByRole('alertdialog', { name: 'Antes de usar a IA' })).toHaveCount(0);
  await expect(
    sheet.getByRole('textbox', { name: 'Nota de abertura (opcional, editável)' }),
  ).toHaveValue('');
  // The deterministic share is intact: the preview is there and the link can be created
  await expect(sheet.getByRole('button', { name: 'Criar link temporário' })).toBeEnabled();
  expect(await aiCalls(page)).toBe(calls);
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(f) a crisis note among the selected ones: the ✦ answers the factual CVV block with zero calls, and the deterministic preview still shows the note', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  const crisis = await seedNoteWithCrisis(page.request);
  await consentThroughApi(page.request);
  const calls = await aiCalls(page);
  const sheet = await openSheet(page);
  await sheet
    .getByRole('region', { name: 'Pauta atual' })
    .getByRole('checkbox', { name: new RegExp(escapeRegExp(crisis.title)) })
    .check();
  await sheet
    .getByRole('region', { name: 'Pauta atual' })
    .getByRole('checkbox', { name: new RegExp(escapeRegExp(at(seeded.agenda, 0).title)) })
    .check();
  const preview = await toPreview(page);
  const article = preview.getByRole('article', { name: 'Prévia do resumo' });
  await expect(article.locator('.doc__note-title')).toHaveText([
    crisis.title,
    at(seeded.agenda, 0).title,
  ]); // the user decides what to share (D-02)

  await preview.getByRole('button', { name: '✦ Sintetizar abertura' }).click();
  const block = preview.getByRole('region', { name: CRISIS_TITLE });
  await block.waitFor();
  await expect(block.getByRole('link', { name: 'CVV · ligue 188' })).toHaveAttribute(
    'href',
    'tel:188',
  );
  await expect(block).toContainText('Fale também com seu terapeuta');
  await expect(
    preview.getByRole('textbox', { name: 'Nota de abertura (opcional, editável)' }),
  ).toHaveValue(''); // nothing was written into the opening
  expect(await aiCalls(page)).toBe(calls); // a crisis signal never reaches the provider
  await expect(preview.getByRole('button', { name: 'Criar link temporário' })).toBeEnabled();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(g) 1 leitura → Criar link temporário → the link box with its URL and expiry line → Copiar → ✓ Link copiado! with the URL on the clipboard', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const seeded = await seedForShare(page.request);
  await openSheet(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);

  const modes = sheet.getByRole('radiogroup', { name: 'Validade do link' });
  await expect(modes.getByRole('radio', { name: 'Expira 24h' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await modes.getByRole('radio', { name: '1 leitura' }).click();
  await expect(modes.getByRole('radio', { name: '1 leitura' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(
    sheet.getByText('O link abre uma única vez e para de funcionar depois.'),
  ).toBeVisible();
  await expect(sheet.getByRole('region', { name: 'Link temporário' })).toHaveCount(0);
  expect(await shareCount(page.request)).toBe(0); // choosing a mode creates nothing

  await sheet.getByRole('button', { name: 'Criar link temporário' }).click();
  const box = sheet.getByRole('region', { name: 'Link temporário' });
  await box.waitFor();
  await expect(box.getByText('Link temporário ativo')).toBeVisible();
  await expect(box.getByText('expira após 1 leitura')).toBeVisible();
  await expect(box.getByText('Toque para copiar e colar no WhatsApp')).toBeVisible();
  const url = await linkUrl(page);
  expect(await shareCount(page.request)).toBe(1); // one link on the server
  const rows = (await (await page.request.get('/api/shares')).json()) as Array<{
    mode: string;
    note_count: number;
    url: string | null;
  }>;
  expect(rows[0]?.mode).toBe('single_use');
  expect(rows[0]?.note_count).toBe(2);
  expect(rows[0]?.url).toBeNull(); // the token is never listed again

  await box.getByRole('button', { name: 'Copiar', exact: true }).click();
  await expect(box.getByRole('button', { name: '✓ Copiado' })).toBeVisible();
  await expect(box.getByRole('status')).toHaveText(
    '✓ Link copiado! Cole no WhatsApp ou no e-mail.',
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  // The revoke is apart, on its own row, and the frozen-snapshot hint was said before the create
  await expect(sheet.getByRole('button', { name: 'Revogar link' })).toBeVisible();
  await expect(
    sheet.getByText(
      'Snapshot congelado agora: editar ou apagar uma nota depois não muda este link.',
    ),
  ).toHaveCount(0); // the hint made room for the box
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(h) the public page in a fresh context without cookies: the gate shows no note, Abrir resumo reveals the document once, a second fresh context sees Este resumo já foi aberto', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  await openSheet(page);
  await selectTwoNotes(page, seeded, true); // with the commitments
  const sheet = await toPreview(page);
  await sheet.getByRole('textbox', { name: 'Apelido ou título (opcional)' }).fill('Gui');
  await sheet.getByRole('radio', { name: '1 leitura' }).click();
  await sheet.getByRole('button', { name: 'Criar link temporário' }).click();
  await sheet.getByRole('region', { name: 'Link temporário' }).waitFor();
  const url = await linkUrl(page);

  // A context without cookies: the gate names the document and its author, never a note
  const first = await publicContext(browser);
  expect((await first.cookies()).length).toBe(0);
  const gate = await first.newPage();
  const { html } = await publicGet(gate, url);
  await openShareLink(gate, url);
  await expectPublicState(gate, 'gate');
  await expect(gate.getByText('De Gui')).toBeVisible();
  await expect(gate.getByText(/link de leitura única/)).toBeVisible();
  const open = gate.getByRole('button', { name: 'Abrir resumo' });
  await expect(open).toHaveJSProperty('type', 'submit'); // a real form, no script
  for (const text of [
    ...NOTES.map((n) => n.body.split('\n')[0] ?? ''),
    ...BODY_LINES,
    ...COMMITMENTS,
  ]) {
    await expect(gate.getByText(text)).toHaveCount(0);
    expect(html).not.toContain(text);
  }
  expect(html).not.toContain('<script');
  expect(html).toContain('<meta name="robots" content="noindex, nofollow">');

  // The human click reveals the frozen snapshot and consumes the single use
  const [post] = await Promise.all([
    gate.waitForResponse((r) => r.request().method() === 'POST' && r.url() === `${url}/open`),
    open.click(),
  ]);
  expect(post.status(), `POST /open: ${await post.text()}`).toBe(200);
  await expectPublicState(gate, 'open');
  await expect(gate.getByText('De Gui')).toBeVisible();
  await expect(gate.getByRole('heading', { name: at(seeded.agenda, 0).title })).toBeVisible();
  await expect(gate.getByText(BODY_LINES[0] ?? '')).toBeVisible();
  await expect(gate.getByRole('heading', { name: seeded.offAgenda.title })).toBeVisible();
  await expect(gate.getByText(BODY_LINES[2] ?? '')).toBeVisible();
  await expect(gate.getByText(BODY_LINES[1] ?? '')).toHaveCount(0); // the unselected note
  await expect(gate.getByRole('heading', { name: 'Combinados da semana' })).toBeVisible();
  for (const commitment of COMMITMENTS) await expect(gate.getByText(commitment)).toBeVisible();
  await expect(
    gate.getByText(/Link de leitura única · aberto agora\. Este link não abre de novo\./),
  ).toBeVisible();
  await expect(gate.locator('main')).toHaveCount(1);
  expect((await first.cookies()).length).toBe(0); // no login, no cookie ever

  // A second fresh context: consumed, no content
  const second = await publicContext(browser);
  const again = await second.newPage();
  await openShareLink(again, url);
  await expectPublicState(again, 'consumed');
  // The server's view: the link is used, still listed until revoked
  const rows = (await (await page.request.get('/api/shares')).json()) as Array<{
    used_at: string | null;
    revoked_at: string | null;
  }>;
  expect(rows[0]?.used_at).toBeTruthy();
  expect(rows[0]?.revoked_at).toBeNull();
  expect(errors).toEqual([]);
  await first.close();
  await second.close();
  await page.context().close();
});

test("(h2) the owner's own browser (service worker installed) opening the link sees the public gate, never the app shell", async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const seeded = await seedForShare(page.request);
  const created = (await (
    await page.request.post('/api/shares', {
      data: {
        note_ids: [at(seeded.agenda, 0).id, seeded.offAgenda.id],
        include_commitments: false,
        mode: 'hours24',
      },
    })
  ).json()) as { id: number; url: string };
  expect(created.url).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);

  const response = await page.goto(created.url);
  expect(response?.headers()['content-type']).toContain('text/html');
  await expectPublicState(page, 'gate'); // #root is absent: never the app shell
  await expect(page.getByRole('link', { name: 'Ajustes' })).toHaveCount(0); // and its tab bar
  expect(page.url()).toBe(created.url); // no redirect into the app
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(h3) two fresh contexts open a 1 leitura link: exactly one sees the document, the other Este resumo já foi aberto', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const seeded = await seedForShare(page.request);
  const created = (await (
    await page.request.post('/api/shares', {
      data: {
        note_ids: [at(seeded.agenda, 0).id, seeded.offAgenda.id],
        include_commitments: false,
        mode: 'single_use',
      },
    })
  ).json()) as { id: number; url: string };
  const contexts = [await publicContext(browser), await publicContext(browser)];
  const pages = [await contexts[0]?.newPage(), await contexts[1]?.newPage()];
  for (const publicPage of pages) if (publicPage) await openShareLink(publicPage, created.url);

  await Promise.all(
    pages.map((publicPage) => publicPage?.getByRole('button', { name: 'Abrir resumo' }).click()),
  );
  const opened = await Promise.all(
    pages.map((publicPage) =>
      publicPage ? publicPage.getByText(BODY_LINES[2] ?? '').count() : Promise.resolve(0),
    ),
  );
  const consumed = await Promise.all(
    pages.map((publicPage) =>
      publicPage
        ? publicPage.getByRole('heading', { name: 'Este resumo já foi aberto' }).count()
        : Promise.resolve(0),
    ),
  );
  expect(opened.filter((n) => n > 0)).toHaveLength(1); // exactly one document
  expect(consumed.filter((n) => n > 0)).toHaveLength(1); // and exactly one refusal
  for (const context of contexts) await context?.close();
  await page.context().close();
});

test('(i) an expired link: expireShare in the stack DB → a fresh context sees Este link expirou without a note, and the link stops counting as active', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const seeded = await seedForShare(page.request);
  const created = (await (
    await page.request.post('/api/shares', {
      data: {
        note_ids: [at(seeded.agenda, 0).id, seeded.offAgenda.id],
        include_commitments: false,
        mode: 'hours24',
      },
    })
  ).json()) as { id: number; url: string; expires_at: string };
  const before = (await (await page.request.get('/api/data')).json()) as { active_links: number };
  expect(before.active_links).toBe(1);

  const live = await publicContext(browser);
  const livePage = await live.newPage();
  await openShareLink(livePage, created.url);
  await expect(livePage.getByRole('button', { name: 'Abrir resumo' })).toBeVisible(); // active
  await live.close();

  expireShare(created.id); // time travel: expires_at is now in the past

  const expired = await publicContext(browser);
  const expiredPage = await expired.newPage();
  await openShareLink(expiredPage, created.url);
  await expectPublicState(expiredPage, 'expired');
  const after = (await (await page.request.get('/api/data')).json()) as { active_links: number };
  expect(after.active_links).toBe(0); // expired means invalid at once (D-04)
  await expired.close();
  await page.context().close();
});

test('(j) Revogar link in the sheet asks first; a fresh context then sees Este link foi revogado; /s/not-a-token answers Link inválido', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForShare(page.request);
  await openSheet(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);
  await sheet.getByRole('button', { name: 'Criar link temporário' }).click();
  await sheet.getByRole('region', { name: 'Link temporário' }).waitFor();
  const url = await linkUrl(page);
  const live = await publicContext(browser);
  const livePage = await live.newPage();
  await openShareLink(livePage, url);
  await expect(livePage.getByRole('button', { name: 'Abrir resumo' })).toBeVisible();
  await live.close();

  // The revoke is apart and asks first; Cancelar keeps the link
  await sheet.getByRole('button', { name: 'Revogar link' }).click();
  const confirm = sheet.getByRole('alertdialog', { name: 'Revogar este link?' });
  await confirm.waitFor();
  await expect(confirm.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirm).toBeHidden();
  await expect(sheet.getByRole('region', { name: 'Link temporário' })).toBeVisible();
  expect(await shareCount(page.request)).toBe(1);

  await sheet.getByRole('button', { name: 'Revogar link' }).click();
  await sheet
    .getByRole('alertdialog', { name: 'Revogar este link?' })
    .getByRole('button', { name: 'Revogar link' })
    .click();
  await expect(
    sheet.getByText('Link revogado. Quem tentar abrir verá apenas "Link revogado".'),
  ).toBeVisible();
  await expect(sheet.getByRole('region', { name: 'Link temporário' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Criar novo link' })).toBeFocused();
  const rows = (await (await page.request.get('/api/shares')).json()) as Array<{
    revoked_at: string | null;
  }>;
  expect(rows[0]?.revoked_at).toBeTruthy();
  expect(await shareCount(page.request)).toBe(1); // the row stays listed (7-day prune)

  const revoked = await publicContext(browser);
  const revokedPage = await revoked.newPage();
  await openShareLink(revokedPage, url);
  await expectPublicState(revokedPage, 'revoked');
  // A POST on a revoked link reveals nothing either
  const post = await revoked.request.post(`${url}/open`, {
    headers: { Origin: new URL(url).origin },
  });
  expect(post.status()).toBe(200);
  expect(await post.text()).toContain('Este link foi revogado');
  await revoked.close();

  // An unknown or malformed link is the invalid page, never the app
  const invalid = await publicContext(browser);
  const invalidPage = await invalid.newPage();
  const res = await invalidPage.goto(`${new URL(url).origin}/s/not-a-token`);
  expect(res?.status()).toBe(404);
  await expectPublicState(invalidPage, 'invalid');
  await invalid.close();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(k) Só texto → Copiar texto do resumo → ✓ Texto copiado! with the document text on the clipboard; GET /api/shares keeps its length and no provider is called', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const seeded = await seedForShare(page.request);
  await consentThroughApi(page.request);
  const calls = await aiCalls(page);
  const before = await shareCount(page.request);
  await openSheet(page);
  await selectTwoNotes(page, seeded);
  const sheet = await toPreview(page);
  await sheet.getByRole('textbox', { name: 'Apelido ou título (opcional)' }).fill('Gui');
  await sheet
    .getByRole('textbox', { name: 'Nota de abertura (opcional, editável)' })
    .fill('Uma abertura minha.');

  await sheet.getByRole('radio', { name: 'Só texto' }).click();
  await expect(
    sheet.getByText('Copia o texto do resumo. Nenhum link é criado no servidor.'),
  ).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Criar link temporário' })).toHaveCount(0);
  await expect(sheet.getByRole('region', { name: 'Link temporário' })).toHaveCount(0);

  await sheet.getByRole('button', { name: 'Copiar texto do resumo' }).click();
  await expect(sheet.getByRole('status')).toHaveText(
    '✓ Texto copiado! Nenhum link foi criado no servidor.',
  );
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.startsWith('Resumo para a sessão\nDe Gui')).toBe(true);
  expect(text).toContain(at(seeded.agenda, 0).title);
  expect(text).toContain(seeded.offAgenda.title);
  expect(text).toContain('Uma abertura minha.'); // what is on screen is what is copied
  expect(text).not.toContain(at(seeded.agenda, 1).title);
  expect(text).not.toContain('Texto bruto'); // originals never enter (D-01)
  expect(await shareCount(page.request)).toBe(before); // nothing was created on the server
  expect(await aiCalls(page)).toBe(calls); // and no AI ran
  expect(errors).toEqual([]);
  await page.context().close();
});
