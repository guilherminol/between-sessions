import { expect, loggedInPage, test } from './fixtures';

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
  expect(html).toContain('theme-color" content="#8E5238"');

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
  await page.context().close();
});
