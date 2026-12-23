// Generates the PWA icons from a serif "ES" monogram on warm paper with a Castanho accent.
// Uses the Playwright Chromium already installed for e2e (no network access needed):
//   node scripts/make-icons.mjs
// The PNGs are committed; run this only to regenerate them.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

const html = (size, maskable) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${size}px; height: ${size}px; background: #F7F4EE; }
  #icon { position: relative; width: ${size}px; height: ${size}px; background: #F7F4EE;
          display: flex; align-items: center; justify-content: center;
          font-family: Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, "Liberation Serif", "DejaVu Serif", serif;
          color: #26221E; font-weight: 600; }
  #es { font-size: ${Math.round(size * (maskable ? 0.38 : 0.46))}px; line-height: 1; letter-spacing: -0.04em; }
  #dot { position: absolute; width: ${Math.round(size * 0.11)}px; height: ${Math.round(size * 0.11)}px;
         border-radius: 50%; background: #8E5238; left: ${Math.round(size * (maskable ? 0.62 : 0.66))}px;
         top: ${Math.round(size * (maskable ? 0.27 : 0.24))}px; }
  #rule { position: absolute; width: ${Math.round(size * 0.34)}px; height: ${Math.round(size * 0.035)}px;
          background: #8E5238; border-radius: 999px; left: ${Math.round(size * 0.33)}px;
          top: ${Math.round(size * (maskable ? 0.66 : 0.68))}px; }
  ${maskable ? '' : 'body { border-radius: 22%; overflow: hidden; }'}
</style></head>
<body><div id="icon"><span id="es">ES</span><span id="dot"></span><span id="rule"></span></div></body></html>`;

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

const browser = await chromium.launch();
try {
  for (const t of targets) {
    const page = await browser.newPage({
      viewport: { width: t.size, height: t.size },
      deviceScaleFactor: 1,
    });
    await page.setContent(html(t.size, t.maskable));
    await page.locator('#icon').screenshot({ path: `${publicDir}/${t.file}` });
    await page.close();
    console.log(`wrote ${t.file}`);
  }
} finally {
  await browser.close();
}
