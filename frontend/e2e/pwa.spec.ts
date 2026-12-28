import { at, expect, loggedInPage, seedNotes, test } from './fixtures';

test('installable PWA: manifest, icons, iOS meta tags, service worker controlling the page, no /api caching', async ({
  browser,
  request,
}) => {
  // Manifest and icons are plain HTTP checks (no page needed)
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  const json = (await manifest.json()) as {
    name: string;
    short_name: string;
    display: string;
    lang: string;
    start_url: string;
    theme_color: string;
    background_color: string;
    icons: { src: string; sizes: string }[];
  };
  expect(json.name).toBe('Entre Sessões');
  expect(json.short_name).toBe('Entre Sessões');
  expect(json.display).toBe('standalone');
  expect(json.lang).toBe('pt-BR');
  expect(json.start_url).toBe('/');
  expect(json.theme_color).toBe('#8E5238');
  expect(json.background_color).toBe('#F7F4EE');
  expect(json.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
  for (const icon of json.icons) {
    expect((await request.get(`/${icon.src}`)).status(), icon.src).toBe(200);
  }
  const index = await request.get('/');
  const html = await index.text();
  expect(html).toContain('lang="pt-BR"');
  expect(html).toContain('apple-mobile-web-app-capable');
  expect(html).toContain('rel="apple-touch-icon"');
  // Appearance (Sketch 006): one theme-color per system appearance, color-scheme declared, and
  // the pre-paint theme resolver as an external classic script (CSP is script-src 'self').
  const flat = html.replace(/\s+/g, ' '); // the head is pretty-printed: compare attribute runs
  expect(flat).toContain('name="color-scheme" content="light dark"');
  expect(flat).toContain(
    'name="theme-color" content="#F7F4EE" media="(prefers-color-scheme: light)" data-appearance-theme="light"',
  );
  expect(flat).toContain(
    'name="theme-color" content="#231714" media="(prefers-color-scheme: dark)" data-appearance-theme="dark"',
  );
  expect(flat).toMatch(/<script src="\/theme-init\.js"><\/script>/);
  expect(flat).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>\s*\S/); // no inline script body
  const init = await request.get('/theme-init.js');
  expect(init.status()).toBe(200);
  expect(init.headers()['content-type']).toContain('javascript');
  expect(init.headers()['content-security-policy']).toContain("script-src 'self'");

  // Service worker: ready, controls the page after one reload, precache only, /api never cached
  const page = await loggedInPage(browser);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cacheState = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) urls.push(new URL(req.url).pathname);
    }
    return { names, urls };
  });
  expect(cacheState.names.length).toBeGreaterThan(0);
  for (const name of cacheState.names) expect(name).toMatch(/^workbox-precache-v2-/);
  expect(cacheState.urls.filter((u) => u.startsWith('/api/'))).toEqual([]);

  // API responses come from the network, never from the service worker
  const health = page.waitForResponse((r) => r.url().includes('/api/health'));
  await page.evaluate(() => fetch('/api/health'));
  expect((await health).fromServiceWorker()).toBe(false);
  const apiDenied = page.waitForResponse((r) => r.url().includes('/api/notes'));
  await page.evaluate(() => fetch('/api/notes'));
  expect((await apiDenied).fromServiceWorker()).toBe(false);

  // Phase 5 (plan 05-03 Task 3, denylist `/^\/s\//`; plan 05-04, `/s/` out of the SPA): in the
  // owner's own browser — worker controlling the page — a share link is the public gate page the
  // server answers, never the navigateFallback app shell; an unknown link is the invalid page.
  const seeded = await seedNotes(page.request, [
    { body: 'Cena de série disparou busca por certeza' },
  ]);
  const created = (await (
    await page.request.post('/api/shares', {
      data: { note_ids: [at(seeded, 0).id], include_commitments: false, mode: 'hours24' },
    })
  ).json()) as { id: number; url: string };
  const navigation = page.waitForResponse((r) => r.url() === created.url);
  await page.goto(created.url);
  const gate = await navigation;
  expect(gate.fromServiceWorker()).toBe(false);
  expect(gate.headers()['content-type']).toContain('text/html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resumo para a sessão');
  await expect(page.getByRole('button', { name: 'Abrir resumo' })).toBeVisible();
  await expect(page.locator('#root')).toHaveCount(0); // the app shell's root element is absent
  expect(page.url()).toBe(created.url); // no redirect into the app
  const invalid = await page.request.get('/s/not-a-token');
  expect(invalid.status()).toBe(404);
  expect(await invalid.text()).toContain('Link inválido');
  await page.goto('/s/not-a-token');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Link inválido');
  await expect(page.locator('#root')).toHaveCount(0);
  await page.context().close();
});
