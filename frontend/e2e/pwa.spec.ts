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
  await page.context().close();
});
