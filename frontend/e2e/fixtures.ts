import {
  expect,
  test as base,
  type APIRequestContext,
  type Browser,
  type Page,
} from '@playwright/test';
import { fileURLToPath } from 'node:url';

import { E2E_SETUP_SECRET, OWNER_PASSWORD, baseURL, resetLocalStack } from './local-stack';

export { expect, OWNER_PASSWORD, E2E_SETUP_SECRET, baseURL };

export const OWNER_PASSWORD_TYPED = OWNER_PASSWORD;

/**
 * Virtual platform authenticator (Chromium DevTools Protocol). Parameter names
 * confirmed against the WebAuthn domain of the protocol: the command is
 * `WebAuthn.addVirtualAuthenticator` with `{ options }` (CTAP2, internal transport,
 * resident key, user verification, automatic presence).
 */
export async function cdpAuthenticator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** Fresh stack: no owner, no notes (recreates the data directory). */
export async function resetStack(): Promise<void> {
  await resetLocalStack();
}

/** Creates the owner through the setup endpoint when the stack has none. */
export async function ensureOwner(request: APIRequestContext): Promise<void> {
  const status = await request.get(`${baseURL}/api/auth/status`);
  const body = (await status.json()) as { setup_required: boolean };
  if (body.setup_required) {
    const res = await request.post(`${baseURL}/api/auth/setup`, {
      data: { setup_secret: E2E_SETUP_SECRET, password: OWNER_PASSWORD },
    });
    expect(res.status()).toBe(201);
  }
}

/** A fresh stack and a page on a fresh context that is already logged in (session via the API). */
export async function loggedInPage(
  browser: Browser,
  options?: { authenticator?: boolean; microphone?: boolean },
): Promise<Page> {
  await resetLocalStack();
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    ...(options?.microphone ? { permissions: ['microphone' as const] } : {}),
  });
  const page = await context.newPage();
  await ensureOwner(context.request);
  const res = await context.request.post(`${baseURL}/api/auth/login`, {
    data: { password: OWNER_PASSWORD },
  });
  expect(res.status()).toBe(200);
  if (options?.authenticator) await cdpAuthenticator(page);
  return page;
}

/** Shared fixtures: a phone-sized page on the stack under test. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await use(page);
  },
});

// --- Phase 2: fake microphone and device stores (plan 02-05) ------------------------------

/** Chromium's fake capture device: a real WAV file behind a granted microphone permission. */
export const FAKE_MIC_ARGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-audio-capture=${fileURLToPath(new URL('./fixtures/pt-br-tone.wav', import.meta.url))}`,
];

type MicContext = {
  permissions: string[];
  launchOptions: { args: string[] };
};

/** Options for a file that may record: the flags must be on the browser launch (test.use). */
export const MICROPHONE_CONTEXT: MicContext = {
  permissions: ['microphone'],
  launchOptions: { args: FAKE_MIC_ARGS },
};

/** Counts of the device-local recording stores (what the phone keeps after the flow). */
export async function indexeddbCounts(page: Page): Promise<{ recordings: number; chunks: number }> {
  return page.evaluate(
    () =>
      new Promise<{ recordings: number; chunks: number }>((resolve, reject) => {
        const req = indexedDB.open('between-sessions');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['recordings', 'chunks'], 'readonly');
          const a = tx.objectStore('recordings').count();
          const b = tx.objectStore('chunks').count();
          tx.oncomplete = () => {
            db.close();
            resolve({ recordings: a.result, chunks: b.result });
          };
        };
      }),
  );
}

/** Console errors, uncaught exceptions and CSP refusals (Chromium logs them as console errors). */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    // Chromium logs non-2xx responses as console errors ("Failed to load resource"); those are
    // the API answers the specs provoke on purpose (401, 429), not page or CSP errors.
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
      errors.push(`console: ${msg.text()}`);
    }
  });
  return errors;
}

/** Falar nota → one persisted chunk → Concluir e transcrever (the review sheet opens). */
export async function recordAndFinish(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Falar nota' }).click();
  await page.getByRole('dialog').waitFor();
  await expect(page.getByText(/Salvo no celular · [1-9]\d* partes?/)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Concluir e transcrever' }).click();
}

// --- Phase 3 (plan 03-05): the sessions panel --------------------------------------------

export interface SeededNote {
  body: string;
  tags?: string[];
  occurredAt?: string;
}

/** Text notes straight through the API (the first line becomes the title). */
export async function seedNotes(
  request: import('@playwright/test').APIRequestContext,
  notes: SeededNote[],
): Promise<Array<{ id: number; title: string }>> {
  const created: Array<{ id: number; title: string }> = [];
  for (const [index, note] of notes.entries()) {
    const res = await request.post('/api/notes', {
      data: {
        body: note.body,
        client_id: `70000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
        occurred_at: note.occurredAt ?? `2026-12-2${index}T10:0${index}:00-03:00`,
        tags: note.tags ?? [],
      },
    });
    expect(res.status(), `seed note ${index}`).toBe(201);
    const json = (await res.json()) as { id: number; title: string };
    created.push(json);
  }
  return created;
}

/** Opens the note sheet from any card whose title is visible (agenda item or Caderno card). */
export async function openNote(page: Page, title: string): Promise<void> {
  // A Caderno card is named after its title; an agenda item is named after its whole card.
  await page
    .getByRole('button', { name: new RegExp(escapeRegExp(title)) })
    .first()
    .click();
  await page.getByRole('dialog', { name: 'Nota' }).waitFor();
}

/** `‹ Voltar` on the note sheet. */
export async function closeSheet(page: Page): Promise<void> {
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('button', { name: /Voltar/ })
    .click();
  await expect(page.getByRole('dialog', { name: 'Nota' })).toBeHidden();
}

/** RegExp-escapes a title so it can be matched inside an accessible name. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The seeded note at `index`, or a thrown error (keeps the specs free of `possibly undefined`). */
export function at<T>(list: ReadonlyArray<T>, index: number): T {
  const value = list[index];
  if (value === undefined) throw new Error(`missing seeded note ${index}`);
  return value;
}

// --- Phase 4 (plan 04-05): contained AI -------------------------------------------------------

/** The fake provider's call counter (development only), read through `GET /api/ai/status`. */
export async function aiCalls(page: Page): Promise<number> {
  const res = await page.request.get('/api/ai/status');
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { calls?: number; consent: { given: boolean } };
  expect(typeof body.calls).toBe('number'); // the local stack runs LLM_PROVIDER=fake
  return body.calls ?? -1;
}

/** A text note carrying the crisis phrase of the backend lexicon: every AI tap answers the CVV block. */
export async function seedNoteWithCrisis(
  request: import('@playwright/test').APIRequestContext,
  index = 90,
): Promise<{ id: number; title: string }> {
  const res = await request.post('/api/notes', {
    data: {
      body: 'Estou pensando em me matar\nNão aguento mais essa semana.',
      client_id: `70000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      occurred_at: '2026-12-19T10:00:00-03:00',
    },
  });
  expect(res.status(), 'seed crisis note').toBe(201);
  return (await res.json()) as { id: number; title: string };
}

/** Opens the ✦ Pergunta IA drawer from the sheet's bottom bar and returns it. */
export async function openQuestionsDrawer(page: Page): Promise<import('@playwright/test').Locator> {
  await page
    .getByRole('dialog', { name: 'Nota' })
    .getByRole('toolbar')
    .getByRole('button', { name: 'Pergunta IA' })
    .click();
  const drawer = page.getByRole('dialog', { name: 'Pergunta IA' });
  await drawer.waitFor();
  return drawer;
}

/** axe (WCAG 2.0/2.1 A+AA): no violations and no horizontal scroll, once the requests settle. */
export async function noViolations(page: Page, label: string): Promise<void> {
  const AxeBuilder = (await import('@axe-core/playwright')).default;
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    results.violations,
    `${label}: ${JSON.stringify(
      results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(' ')) })),
    )}`,
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label}: horizontal scroll`).toBeLessThanOrEqual(0);
}

/** The owner's 44 × 44 rule (axe's WCAG 2.1 tags do not size targets): every control of the
 *  selectors exists and is at least 44 px wide and tall. */
export async function tapTargetsOfAtLeast44(
  page: Page,
  label: string,
  selectors: string[],
): Promise<void> {
  const sizes = await page.evaluate((list: string[]) => {
    return list.flatMap((selector) =>
      Array.from(document.querySelectorAll(selector)).map((el) => {
        const rect = el.getBoundingClientRect();
        return { selector, width: rect.width, height: rect.height };
      }),
    );
  }, selectors);
  expect(sizes.length, `${label}: every control exists`).toBeGreaterThanOrEqual(selectors.length);
  for (const size of sizes) {
    expect(size.height, `${label}: ${size.selector} 44 px tall`).toBeGreaterThanOrEqual(44);
    expect(size.width, `${label}: ${size.selector} 44 px wide`).toBeGreaterThanOrEqual(44);
  }
}

/** Every element matching the selectors lies inside the viewport width (nothing sideways). */
export async function insideViewportWidth(
  page: Page,
  label: string,
  selectors: string[],
): Promise<void> {
  const outside = await page.evaluate((list) => {
    const width = window.innerWidth;
    return list.flatMap((selector) =>
      Array.from(document.querySelectorAll(selector))
        .map((el) => ({ selector, ...el.getBoundingClientRect().toJSON() }))
        .filter((r) => r.right > width + 0.5 || r.left < -0.5)
        .map((r) => `${selector} [${r.left.toFixed(0)}..${r.right.toFixed(0)}]`),
    );
  }, selectors);
  expect(outside, label).toEqual([]);
}
