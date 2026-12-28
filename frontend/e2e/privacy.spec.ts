import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { APIRequestContext, Page } from '@playwright/test';

import {
  at,
  collectPageErrors,
  expect,
  expectDownload,
  indexeddbCounts,
  loggedInPage,
  noViolations,
  openShareLink,
  publicContext,
  seedKeptAudio,
  seedNotes,
  test,
} from './fixtures';
import { audioDir } from './local-stack';

/**
 * Phase 5, Ajustes › Privacidade e dados (Sketch 009 C11–C13, plans 05-03, 05-05, 05-07): the
 * active links with the confirmed revoke that the public page honours, the two downloads with the
 * server's dated filename (a JSON that parses and carries the originals but no secret, a readable
 * Markdown), the audio notice only when an audio is kept, the transparency drawer of the three
 * real processors, and Apagar tudo behind the typed word — the inbox empties, the device stores
 * and the encrypted audio go, while the login and the passkey survive (D-05…D-07, SHR-04, PRV-01,
 * PRV-02, PRV-04).
 */

const NOTES = [
  {
    body: 'Ansiedade antes da reunião de terça\nAcordei com o peito apertado antecipando a fala do relatório.',
    tags: ['Ansiedade'],
  },
  {
    body: 'Culpa no domingo por tirar tempo próprio\nPassei a semana na rotina e no domingo bateu culpa.',
    voice: true,
  },
];
/** The typed note's first version, kept by the server through PATCH with `preserve_original`. */
const FIRST_BODY = at(NOTES, 0).body;
const EDITED_BODY =
  'Ansiedade antes da reunião de terça\nAcordei com o peito apertado, editado antes da exportação.';
/** The fake STT provider's canned transcript (backend/app/stt/fake_provider.py). */
const RAW_TRANSCRIPT =
  '  Percebi que penso tanto   antes de agir\n\n\nque travo sempre que não tenho garantia.  ';
const ERASE_FIELD = 'Digite APAGAR para confirmar';

/** Encrypted audio files on the stack's audio dir (absent until the first kept audio). */
function binFiles(): string[] {
  return existsSync(audioDir) ? readdirSync(audioDir).filter((f) => f.endsWith('.bin')) : [];
}

/** Two notes (one typed, one voice with its raw transcript) and the typed one's kept original. */
async function seedForPrivacy(
  request: APIRequestContext,
): Promise<Array<{ id: number; title: string }>> {
  const seeded = await seedNotes(request, NOTES);
  const edited = await request.patch(`/api/notes/${at(seeded, 0).id}`, {
    data: { body: EDITED_BODY, preserve_original: true },
  });
  expect(edited.status()).toBe(200);
  expect((await edited.json()).original_body).toBe(FIRST_BODY);
  return seeded;
}

/** Ajustes with the Privacidade e dados card loaded (the summary and the links answered). */
async function openPrivacyCard(page: Page): Promise<import('@playwright/test').Locator> {
  await page.goto('/settings');
  const card = page.locator('.priv-card');
  await card.waitFor();
  await expect(card.getByRole('heading', { level: 3, name: 'Privacidade e dados' })).toBeVisible();
  await expect(card.getByRole('region', { name: 'Links compartilhados ativos' })).toBeVisible();
  return card;
}

/** Every device-local store of the app (draft, outbox, recordings, chunks). */
function localStoreCounts(page: Page): Promise<Record<string, number>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const req = indexedDB.open('between-sessions');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const names = [...db.objectStoreNames];
          const tx = db.transaction(names, 'readonly');
          const counts: Record<string, number> = {};
          const requests = names.map((name) => {
            const r = tx.objectStore(name).count();
            r.onsuccess = () => {
              counts[name] = r.result;
            };
            return r;
          });
          tx.oncomplete = () => {
            db.close();
            resolve(counts);
          };
          void requests;
        };
      }),
  );
}

/** Everything is gone except the account: the inbox, the API, the device stores, the audio dir. */
async function expectEverythingErased(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Nada por aqui ainda' })).toBeVisible();
  expect(page.url()).toMatch(/\/$/); // still authenticated: no redirect to /login
  const status = (await (await page.request.get('/api/auth/status')).json()) as {
    authenticated: boolean;
    setup_required: boolean;
    has_passkey: boolean;
  };
  expect(status.authenticated).toBe(true);
  expect(status.setup_required).toBe(false);
  expect(status.has_passkey).toBe(true); // the passkey survived
  expect(await (await page.request.get('/api/notes')).json()).toEqual([]);
  const summary = (await (await page.request.get('/api/data')).json()) as Record<string, number>;
  expect(summary).toEqual({
    notes: 0,
    audio_files: 0,
    tags: 0,
    sessions: 0,
    commitments: 0,
    active_links: 0,
  });
  expect(await (await page.request.get('/api/shares')).json()).toEqual([]);
  const consent = (await (await page.request.get('/api/ai/status')).json()) as {
    consent: { given: boolean; at: string | null };
  };
  expect(consent.consent).toEqual({ given: false, at: null }); // the AI consent went too
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 });
  expect(await localStoreCounts(page)).toMatchObject({ draft: 0, outbox: 0 });
  expect(binFiles()).toEqual([]); // the encrypted audio file is gone
}

test('(a) Ajustes lists the link with 1 leitura · ainda não aberto; Revogar asks first and the row reads Revogado; a fresh public context sees Este link foi revogado', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForPrivacy(page.request);
  const created = (await (
    await page.request.post('/api/shares', {
      data: {
        note_ids: [at(seeded, 0).id],
        include_commitments: false,
        mode: 'single_use',
        label: 'Pauta da semana',
      },
    })
  ).json()) as { id: number; url: string };

  const card = await openPrivacyCard(page);
  const links = card.getByRole('region', { name: 'Links compartilhados ativos' });
  await expect(links.locator('.priv__link')).toHaveCount(1);
  await expect(links.locator('.priv__link-label')).toHaveText('Pauta da semana');
  await expect(links.locator('.priv__link-meta')).toHaveText('1 leitura · ainda não aberto');
  await expect(links).not.toContainText('Nenhum link ativo');

  // The revoke is a quiet danger action apart; its confirm lands on Cancelar
  const revoke = links.getByRole('button', { name: 'Revogar', exact: true });
  await expect(revoke).toHaveClass(/priv__danger/);
  await revoke.click();
  const confirm = links.getByRole('alertdialog', { name: 'Revogar este link?' });
  await confirm.waitFor();
  await expect(confirm.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirm).toBeHidden();
  await expect(links.locator('.priv__link-meta')).toHaveText('1 leitura · ainda não aberto');
  await revoke.click();
  await links
    .getByRole('alertdialog', { name: 'Revogar este link?' })
    .getByRole('button', { name: 'Revogar', exact: true })
    .click();
  await expect(links.locator('.priv__link').getByText('Revogado', { exact: true })).toBeVisible();
  await expect(links.locator('.priv__link-meta')).toHaveText(/^Revogado em .+/);
  await expect(links.getByRole('button', { name: 'Revogar', exact: true })).toHaveCount(0);
  const summary = (await (await page.request.get('/api/data')).json()) as { active_links: number };
  expect(summary.active_links).toBe(0);

  const context = await publicContext(browser);
  const publicPage = await context.newPage();
  await openShareLink(publicPage, created.url);
  await expect(publicPage.getByRole('heading', { level: 1 })).toHaveText('Este link foi revogado');
  await expect(publicPage.getByRole('button', { name: 'Abrir resumo' })).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
  await page.context().close();
});

test('(b) Exportar JSON downloads entre-sessoes-YYYY-MM-DD.json: it parses, carries raw_transcript and original_body, and no password hash or WebAuthn data', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await seedForPrivacy(page.request);
  const card = await openPrivacyCard(page);
  const exports = card.getByRole('region', { name: 'Exportar dados' });
  await expect(exports).toContainText('Sem senhas nem chaves.');

  const json = await expectDownload(page, 'entre-sessoes-', () =>
    exports.getByRole('button', { name: 'Exportar JSON' }).click(),
  );
  expect(json.filename).toMatch(/^entre-sessoes-\d{4}-\d{2}-\d{2}\.json$/);
  const doc = JSON.parse(json.text) as {
    app: { name: string };
    notes: Array<{
      body: string;
      raw_transcript: string | null;
      original_body: string | null;
      source: string;
      title: string;
      tags: string[];
    }>;
    tags: unknown[];
    connections: unknown[];
    sessions: unknown[];
    consent: { ai_consent_at: string | null };
    audio_files_excluded: number;
  };
  expect(doc.app.name).toBe('Entre Sessões');
  expect(doc.notes).toHaveLength(2);
  const voice = doc.notes.find((note) => note.source === 'voice');
  expect(voice?.raw_transcript).toBe(RAW_TRANSCRIPT); // the voice note keeps its words
  expect(voice?.original_body).toBeNull();
  const typed = doc.notes.find((note) => note.source === 'text');
  expect(typed?.original_body).toBe(FIRST_BODY); // the typed note keeps its first version
  expect(typed?.body).toBe(EDITED_BODY);
  expect(typed?.raw_transcript).toBeNull();
  expect(doc.audio_files_excluded).toBe(0);
  for (const secret of ['password_hash', 'webauthn', 'credential_id', 'DB_KEY', 'e2e0e2e0']) {
    expect(json.text).not.toContain(secret);
  }
  expect(await exports.getByRole('button', { name: 'Exportar JSON' })).toBeEnabled(); // not stuck busy
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(c) Exportar Markdown downloads entre-sessoes-YYYY-MM-DD.md: readable, one ### per note, Texto bruto for the voice note and Texto original for the typed one', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForPrivacy(page.request);
  const card = await openPrivacyCard(page);
  const exports = card.getByRole('region', { name: 'Exportar dados' });

  const md = await expectDownload(page, 'entre-sessoes-', () =>
    exports.getByRole('button', { name: 'Exportar Markdown' }).click(),
  );
  expect(md.filename).toMatch(/^entre-sessoes-\d{4}-\d{2}-\d{2}\.md$/);
  expect(md.text).toContain('# Entre Sessões — exportação de ');
  expect(md.text).toContain('## Notas');
  for (const note of seeded) expect(md.text).toContain(`### ${note.title}`);
  expect(md.text).toContain(FIRST_BODY.split('\n')[1] ?? ''); // the typed note's original…
  expect(md.text).toContain('> **Texto original**');
  // …and the voice note's raw words, each line quoted verbatim (the inner spacing kept)
  expect(md.text).toContain('> **Texto bruto**');
  for (const line of RAW_TRANSCRIPT.split('\n')) {
    if (line.trim()) expect(md.text).toContain(`> ${line.trimEnd()}`);
  }
  expect(md.text).not.toContain('password_hash');
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(d) the audio notice appears only with a kept audio: none without, Você tem 1 áudio guardado with one', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForPrivacy(page.request);
  expect(binFiles()).toEqual([]);
  let card = await openPrivacyCard(page);
  const exports = card.getByRole('region', { name: 'Exportar dados' });
  await expect(exports.locator('.priv__notice')).toHaveCount(0); // no audio, no notice

  const attached = await seedKeptAudio(page.request, at(seeded, 0).id);
  expect(attached).toBe(true);
  await expect.poll(() => binFiles().length).toBe(1);
  const file = readFileSync(join(audioDir, binFiles()[0] ?? ''));
  expect(file.subarray(0, 4).toString('latin1')).not.toBe('RIFF'); // encrypted at rest

  card = await openPrivacyCard(page); // reloaded: the card reads GET /api/data again
  const notice = card.getByRole('region', { name: 'Exportar dados' }).locator('.priv__notice');
  await expect(notice).toHaveText(
    'Você tem 1 áudio guardado. Arquivos de áudio não entram no pacote de texto.',
  );
  // The Markdown names the kept audio as excluded; the bytes never travel
  const md = await expectDownload(page, 'entre-sessoes-', () =>
    card.getByRole('button', { name: 'Exportar Markdown' }).click(),
  );
  expect(md.text).toContain('1 arquivo de áudio guardado não entra nesta exportação de texto.');
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(e) Quem processa seus dados opens the drawer with the three real processors of the instance; Fechar closes it and returns to the row', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  await seedForPrivacy(page.request);
  const card = await openPrivacyCard(page);
  const row = card.getByRole('button', { name: 'Quem processa seus dados' });
  await expect(row).toHaveAttribute('aria-expanded', 'false');

  await row.click();
  const drawer = page.getByRole('dialog', { name: 'Quem processa seus dados' });
  await drawer.waitFor();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const processors = drawer.getByRole('list', { name: 'Transparência' });
  await expect(processors.getByRole('listitem')).toHaveCount(3);
  await expect(processors).toContainText('1. Armazenamento');
  await expect(processors).toContainText('2. Transcrição de voz');
  await expect(processors).toContainText('3. Inteligência artificial');
  await expect(processors).toContainText('SQLCipher');
  await expect(processors).toContainText('Local · nada sai do servidor');
  // On the fake stack both providers run on the server: no external policy to consult, no link
  await expect(processors).toContainText('Teste (fake)');
  await expect(processors).toContainText('fake-pt-BR');
  await expect(processors).toContainText(
    'Nada sai do servidor: não há política externa para consultar.',
  );
  await expect(drawer.locator('a.proc__link')).toHaveCount(0);
  await expect(drawer).toContainText('Os links compartilhados só levam o que você selecionou');
  await expect(drawer.getByRole('button', { name: 'Fechar' })).toBeFocused();

  await drawer.getByRole('button', { name: 'Fechar' }).click();
  await expect(drawer).toBeHidden();
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toBeFocused();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(f) Apagar todos os meus dados: the dialog, apagar keeps Apagar tudo disabled, APAGAR enables it, Cancelar closes; the typed erase empties the inbox, the device stores and the audio dir while the login and the passkey survive', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { authenticator: true });
  const errors = collectPageErrors(page);
  const seeded = await seedForPrivacy(page.request);
  await seedKeptAudio(page.request, at(seeded, 0).id);
  await expect.poll(() => binFiles().length).toBe(1);
  await page.request.post('/api/shares', {
    data: { note_ids: [at(seeded, 0).id], include_commitments: false, mode: 'hours24' },
  });
  expect((await page.request.post('/api/ai/consent')).status()).toBe(204);

  // A passkey on the virtual authenticator (Ajustes › Acesso) and a draft on the device
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Cadastrar passkey' }).click();
  await expect(page.getByRole('listitem').first()).toContainText('Passkey 1');
  await page.goto('/');
  await page
    .getByRole('textbox', { name: 'Texto da nota' })
    .fill('Rascunho que vai embora no apagar tudo.');
  await expect.poll(() => localStoreCounts(page)).toMatchObject({ draft: 1 });

  // The door, the dialog and its exact-word gate
  let card = await openPrivacyCard(page);
  const erase = card.getByRole('region', { name: 'Apagar tudo' });
  const door = erase.getByRole('button', { name: 'Apagar todos os meus dados' });
  await door.click();
  const dialog = erase.getByRole('alertdialog', { name: 'Apagar todos os meus dados?' });
  await dialog.waitFor();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog).toContainText('Fica: seu login e suas passkeys.');
  await expect(dialog).toContainText('Agora: 2 notas, 1 áudios, 1 links ativos.');
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  const confirm = dialog.getByRole('button', { name: 'Apagar tudo', exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox', { name: ERASE_FIELD }).fill('apagar');
  await expect(confirm).toBeDisabled(); // the lowercase word is refused
  await dialog.getByRole('textbox', { name: ERASE_FIELD }).fill('APAGAR');
  await expect(confirm).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  await expect(door).toBeFocused();
  expect((await (await page.request.get('/api/notes')).json()).length).toBe(2); // nothing happened

  // The typed erase: the server first, then the device, then the reload to the empty inbox
  card = await openPrivacyCard(page);
  await card.getByRole('button', { name: 'Apagar todos os meus dados' }).click();
  const dialog2 = card.getByRole('alertdialog', { name: 'Apagar todos os meus dados?' });
  await dialog2.getByRole('textbox', { name: ERASE_FIELD }).fill('APAGAR');
  await dialog2.getByRole('button', { name: 'Apagar tudo', exact: true }).click();
  await page.waitForURL(/\/$/);
  await expectEverythingErased(page);

  // The passkey survived: a new login with the virtual authenticator still succeeds
  await page.getByRole('link', { name: 'Ajustes' }).click();
  page.once('dialog', (accept) => void accept.accept());
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Entrar com passkey' })).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com passkey' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto da nota' })).toBeVisible();
  expect(errors).toEqual([]);
  await page.context().close();
});

test('(g) Ajustes is axe clean after the erase: the card reads its empty states', async ({
  browser,
}) => {
  const page = await loggedInPage(browser);
  const errors = collectPageErrors(page);
  const seeded = await seedForPrivacy(page.request);
  await seedKeptAudio(page.request, at(seeded, 0).id);
  const erased = await page.request.post('/api/data/erase', { data: { confirm: 'APAGAR' } });
  expect(erased.status()).toBe(204);

  await page.goto('/settings');
  const card = page.locator('.priv-card');
  await card.waitFor();
  const links = card.getByRole('region', { name: 'Links compartilhados ativos' });
  await expect(links.getByRole('status')).toHaveText(
    'Nenhum link ativo. Crie um em Sessões › Pauta › Compartilhar seleção.',
  );
  await expect(
    card.getByRole('region', { name: 'Exportar dados' }).locator('.priv__notice'),
  ).toHaveCount(0);
  await noViolations(page, 'Ajustes after the erase');
  expect(errors).toEqual([]);
  await page.context().close();
});
