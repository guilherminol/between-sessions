import { request } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  expect,
  loggedInPage,
  MICROPHONE_CONTEXT,
  test,
  indexeddbCounts,
  recordAndFinish,
} from './fixtures';
import { audioDir } from './local-stack';

// Chromium's fake capture device must be on the browser launch; the spec grants the microphone.
test.use(MICROPHONE_CONTEXT);

const CLEAN_FIRST_LINE = 'Percebi que penso tanto antes de agir';
const RAW =
  '  Percebi que penso tanto   antes de agir\n\n\nque travo sempre que não tenho garantia.  ';

test.describe.configure({ mode: 'serial' });

/** Encrypted audio files on the stack's audio dir (absent until the first kept audio). */
function binFiles(): string[] {
  return existsSync(audioDir) ? readdirSync(audioDir).filter((f) => f.endsWith('.bin')) : [];
}

test('dictation: record with the fake microphone, transcribe on the fake provider, review, tag, save, voz card', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await recordAndFinish(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Transcrevendo…' })).toBeVisible();
  await expect(dialog.getByText('Teste')).toBeVisible(); // provider badge from /api/transcriptions/config

  // Review: editable clean text, the raw transcript verbatim behind the toggle.
  const clean = dialog.getByRole('textbox', { name: 'Nota limpa · editável' });
  await expect(clean).toHaveValue(/Percebi que penso tanto antes de agir/, { timeout: 15_000 });
  const toggle = dialog.locator('button[aria-controls="raw-transcript"]'); // the label flips with the state
  await expect(toggle).toHaveText('Ver texto bruto');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText('Ocultar texto bruto');
  await expect(dialog.locator('#raw-transcript p')).toHaveText(RAW);
  await toggle.click();
  await expect(dialog.locator('#raw-transcript')).toHaveCount(0);

  // Tags: two suggested chips + one free tag.
  await dialog.getByRole('button', { name: 'ansiedade', exact: true }).click();
  await dialog.getByRole('button', { name: 'trabalho', exact: true }).click();
  await dialog.getByPlaceholder('Digitar uma tag…').fill('certeza');
  await dialog.getByRole('button', { name: 'Adicionar' }).click();
  await expect(dialog.getByRole('button', { name: 'Remover certeza' })).toBeVisible();
  await expect(dialog.getByText('Áudio será apagado ao salvar.')).toBeVisible(); // keep-audio defaults to off

  await dialog.getByRole('button', { name: 'Salvar na pauta' }).click();
  await expect(dialog).toBeHidden();
  const card = page.locator('.ed-note', { hasText: CLEAN_FIRST_LINE }).first();
  await expect(card).toBeVisible();
  await expect(card.locator('.tag-voice')).toHaveText('voz');
  await expect(card.locator('.ed-tags .tag-warm')).toHaveText(['ansiedade', 'certeza', 'trabalho']);
  await expect(card.getByText('Para levar')).toBeVisible();

  // The phone keeps nothing after the save, and the server kept no audio.
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 });
  expect(binFiles()).toEqual([]);

  const list = await page.request.get('/api/notes');
  const saved = (await list.json()).find((n: { body: string }) =>
    n.body.includes(CLEAN_FIRST_LINE),
  );
  expect(saved.source).toBe('voice');
  expect(saved.raw_transcript).toBe(RAW);
  expect(saved.tags.map((t: { name: string }) => t.name).sort()).toEqual([
    'ansiedade',
    'certeza',
    'trabalho',
  ]);
  expect(saved.has_audio).toBe(false);

  // Closing the page after the flow must not re-offer anything.
  await page.reload();
  await expect(page.locator('.vs-recovery')).toHaveCount(0);
  await page.context().close();
});

test('keep audio: the recording attaches encrypted to the note and disappears with it', async ({
  browser,
}) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await recordAndFinish(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
    timeout: 15_000,
  });
  const keep = dialog.getByRole('switch', { name: 'Guardar áudio' });
  await expect(keep).toHaveAttribute('aria-checked', 'false');
  await keep.click();
  await expect(keep).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByText('Áudio guardado com a nota, criptografado.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Salvar na pauta' }).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => binFiles().length).toBe(1);
  const list = await page.request.get('/api/notes');
  const newest = (await list.json())[0];
  expect(newest.source).toBe('voice');
  await expect
    .poll(async () => (await (await page.request.get('/api/notes')).json())[0].has_audio)
    .toBe(true);
  const file = readdirSync(audioDir).find((f) => f.endsWith('.bin')) as string;
  const bytes = readFileSync(join(audioDir, file));
  expect(bytes.subarray(0, 4).toString('latin1')).not.toBe('RIFF'); // encrypted at rest
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 }); // chunks gone after the attach

  // Deleting the note removes the encrypted file (cascade, D-02).
  const removed = await page.request.delete(`/api/notes/${newest.id}`);
  expect(removed.status()).toBe(204);
  expect(binFiles()).toEqual([]);
  await page.context().close();
});

test('Regravar discards the first recording and starts a fresh one', async ({ browser }) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  await recordAndFinish(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Nota limpa · editável' })).toBeVisible({
    timeout: 15_000,
  });
  await dialog.getByRole('button', { name: 'Regravar' }).click();
  await expect(
    dialog.getByText('Descartar esta gravação? O áudio salvo no celular será apagado.'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(dialog.getByText('Pode falar, eu organizo depois')).toBeVisible();
  await expect
    .poll(async () => (await indexeddbCounts(page)).recordings, { timeout: 10_000 })
    .toBe(1);
  await page.getByRole('button', { name: 'Descartar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await indexeddbCounts(page)).toEqual({ recordings: 0, chunks: 0 });
  await page.context().close();
});

test('the transcription endpoint refuses strangers and oversized audio', async ({ browser }) => {
  const page = await loggedInPage(browser, { microphone: true });
  await page.goto('/');
  const wav = readFileSync(new URL('./fixtures/pt-br-tone.wav', import.meta.url));
  const anonymous = await request.newContext({
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
  });
  const res = await anonymous.post('/api/transcriptions', {
    multipart: { file: { name: 'a.wav', mimeType: 'audio/wav', buffer: wav } },
  });
  expect(res.status()).toBe(401);
  await anonymous.dispose();
  const big = await page.request.post('/api/transcriptions', {
    multipart: {
      file: { name: 'a.webm', mimeType: 'audio/webm', buffer: Buffer.alloc(21 * 1024 * 1024) },
    },
  });
  expect(big.status()).toBe(413);
  const config = await page.request.get('/api/transcriptions/config');
  expect((await config.json()).provider).toBe('fake');
  await page.context().close();
});
