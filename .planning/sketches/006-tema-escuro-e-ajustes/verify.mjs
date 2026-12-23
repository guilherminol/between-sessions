// Sketch 006 verification harness: screenshots, axe color-contrast and 28 interaction checks on index.html.
// Usage (from the repo root, after `npm ci` in frontend/): node .planning/sketches/006-tema-escuro-e-ajustes/verify.mjs
// Screenshots go to $SKETCH006_OUT (default /tmp/opencode/sketch006). Exit code 1 on any failure.
import { chromium } from '../../../frontend/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';

const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok, extra }); };
const url = new URL('./index.html', import.meta.url).href;
const axeSource = readFileSync(new URL('../../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.env.SKETCH006_OUT || '/tmp/opencode/sketch006';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForSelector('.phone');
{ const first = page.locator('.phone').first(); const v = await first.getAttribute('data-variant'); check('default tab is the winning variant (Cacau) and each phone renders its own theme', (await page.locator('.vtab.active').getAttribute('data-v')) === 'cacau' && (await first.getAttribute('data-theme')) === v); }
// duplicate ids across the whole page (3 phones share templates)
const dupIds = await page.evaluate(() => { const seen = new Map(); document.querySelectorAll('[id]').forEach((el) => seen.set(el.id, (seen.get(el.id) || 0) + 1)); return [...seen].filter(([, n]) => n > 1); });
check('no duplicate ids on the page', dupIds.length === 0, JSON.stringify(dupIds));

const results = [];
async function axeCheck(label) {
  await page.evaluate(axeSource);
  const r = await page.evaluate(async () => {
    const run = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations', 'incomplete'] });
    return { violations: run.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 120), summary: (n.failureSummary || '').replace(/\n/g, ' | ').slice(0, 220) })) })), incomplete: run.incomplete.map((v) => ({ id: v.id, count: v.nodes.length })) };
  });
  results.push({ label, ...r });
}

const variants = ['cafe', 'casca', 'cacau', 'light'];
const screens = ['settings', 'inbox', 'voice'];
for (const v of variants) {
  await page.click(`.vtab[data-v="${v}"]`);
  for (const s of screens) {
    await page.click(`.segpage button[data-screen="${s}"]`);
    await page.waitForTimeout(350);
    const phones = await page.locator('.phone').count();
    await page.locator('#stage').screenshot({ path: `${out}/${v}-${s}.png` });
    await axeCheck(`${v} / ${s} (${phones} phones)`);
  }
}
// recording state in the voice screen (all three dark variants)
for (const v of variants.slice(0, 3)) {
  await page.click(`.vtab[data-v="${v}"]`);
  await page.click('.segpage button[data-screen="voice"]');
  await page.click('.phone-cap .mini-seg button[data-state="rec"]');
  await page.waitForTimeout(400);
  await page.locator('.phone').first().screenshot({ path: `${out}/${v}-voice-rec.png` });
  await axeCheck(`${v} / voice-rec`);
}

// Interactions
await page.click('.vtab[data-v="cafe"]');
await page.click('.segpage button[data-screen="settings"]');
const phone = page.locator('.phone').first();
check('dark phone declares color-scheme: dark', (await phone.evaluate((el) => getComputedStyle(el).colorScheme)) === 'dark');
await phone.locator('[data-act="appearance"][data-value="light"]').click();
check('Aparência Claro switches that phone to light', (await phone.getAttribute('data-theme')) === 'light' && (await phone.evaluate((el) => getComputedStyle(el).colorScheme)) === 'light');
check('hint explains fixed light', (await phone.locator('[data-hint]').textContent()).includes('sempre'));
await phone.locator('[data-act="appearance"][data-value="dark"]').click();
check('Aparência Escuro restores variant', (await phone.getAttribute('data-theme')) === 'cafe');
await page.emulateMedia({ colorScheme: 'dark' });
await phone.locator('[data-act="appearance"][data-value="auto"]').click();
check('Automático follows OS (dark) → dark', (await phone.getAttribute('data-theme')) === 'cafe' && (await phone.locator('[data-hint]').textContent()).includes('escuro'));
await page.emulateMedia({ colorScheme: 'light' });
await page.waitForTimeout(150);
check('Automático follows OS change (light) → light', (await phone.getAttribute('data-theme')) === 'light');
await page.emulateMedia({ colorScheme: 'dark' });
const before = await phone.locator('.panel__row').count();
await phone.locator('[data-act="add-passkey"]').click();
check('Cadastrar passkey adds a row', (await phone.locator('.panel__row').count()) === before + 1);
await phone.locator('[data-act="remove-passkey"]').first().click();
check('Remover passkey removes a row', (await phone.locator('.panel__row').count()) === before);
await phone.locator('[data-act="toggle-password"]').click();
check('Alterar senha opens the form', (await phone.locator('.panel__input').count()) === 3);
await phone.locator('form[data-act="save-password"] button[type="submit"]').click();
check('Salvar nova senha shows notice', (await phone.locator('.panel__notice').textContent()).includes('Senha alterada'));

// Spacing proposal: measure gaps in calm vs tight (light reference tab)
await page.click('.vtab[data-v="light"]');
await page.click('.segpage button[data-screen="settings"]');
const gaps = await page.evaluate(() => {
  const measure = (phoneEl) => {
    const title = phoneEl.querySelector('.settings__title').getBoundingClientRect();
    const first = phoneEl.querySelector('.panel').getBoundingClientRect();
    const second = phoneEl.querySelector('.panel:nth-of-type(2), .sess-header').getBoundingClientRect();
    const panelBottom = phoneEl.querySelector('.panel').getBoundingClientRect();
    const block = phoneEl.querySelector('.panel__block').getBoundingClientRect();
    const heading = phoneEl.querySelector('.panel__heading').getBoundingClientRect();
    const cs = getComputedStyle(phoneEl.querySelector('.panel'));
    return { titleToCard: Math.round(first.top - title.bottom), cardToCard: Math.round(second.top - panelBottom.bottom), headingToBlock: Math.round(block.top - heading.bottom), panelPadding: cs.paddingTop, titleSize: getComputedStyle(phoneEl.querySelector('.settings__title')).fontSize };
  };
  return [measure(document.querySelectorAll('.phone')[0]), measure(document.querySelectorAll('.phone')[1])];
});
check('espaçamento: hoje apertada → proposta com respiro', gaps[0].titleToCard < gaps[1].titleToCard && gaps[0].cardToCard < gaps[1].cardToCard && gaps[0].headingToBlock < gaps[1].headingToBlock, JSON.stringify({ hoje: gaps[0], proposta: gaps[1] }));

// Voice sheet interactions (cafe)
await page.click('.vtab[data-v="cafe"]');
await page.click('.segpage button[data-screen="voice"]');
await page.locator('.phone-cap .mini-seg button[data-state="review"]').first().click();
const vp = page.locator('.phone').first();
await vp.locator('[data-act="toggle-raw"]').click();
check('Ver texto bruto opens raw block', (await vp.locator('.vs-raw').count()) === 1);
{ const d = await page.evaluate(() => { const seen = new Map(); document.querySelectorAll('[id]').forEach((el) => seen.set(el.id, (seen.get(el.id) || 0) + 1)); return [...seen].filter(([, n]) => n > 1); }); check('no duplicate ids after sheet re-render', d.length === 0, JSON.stringify(d)); }
await vp.locator('.vs-chip[data-tag="culpa"]').click();
check('chip toggles on (✓)', (await vp.locator('.vs-chip[data-tag="culpa"]').getAttribute('aria-pressed')) === 'true');
await vp.locator('.vs-tag-input input').fill('Término da terapia');
await vp.locator('.vs-tag-form button[type="submit"]').click();
check('free tag becomes a chip under Minhas tags', (await vp.locator('.vs-chip[data-tag="término-da-terapia"]').count()) === 1);
await vp.locator('[data-act="toggle-keep"]').click();
check('Guardar áudio switch on', (await vp.locator('.vs-switch').getAttribute('aria-checked')) === 'true' && (await vp.locator('.vs-keep .vs-safe-pill').textContent()).includes('criptografado'));
await vp.locator('[data-act="re-record"]').click();
check('Regravar goes to recording', (await vp.locator('.vs-dot-live').count()) === 1);
const t0 = await vp.locator('.vs-timer').textContent();
await page.waitForTimeout(1200);
const t1 = await vp.locator('.vs-timer').textContent();
check('timer counts', t0 !== t1, `${t0} → ${t1}`);
await vp.locator('[data-act="pause"]').click();
check('Pausar freezes waves', (await vp.locator('.vs-waves--paused').count()) === 1 && (await vp.locator('[data-act="pause"]').textContent()) === 'Retomar');
await vp.locator('[data-act="finish"]').click();
check('Concluir shows Transcrevendo…', (await vp.locator('.vs-heading').textContent()).includes('Transcrevendo'));
await page.waitForTimeout(1300);
check('…then Revisão', (await vp.locator('.vs-heading').textContent()).includes('Prévia'));
const notesBefore = await vp.locator('.ed-note').count();
await vp.locator('[data-act="save-voice"]').click();
await page.waitForTimeout(200);
check('Salvar na pauta closes sheet and adds voice note', (await vp.locator('.vs-root').count()) === 0 && (await vp.locator('.ed-note').count()) === notesBefore + 1);

// Caderno: Falar nota opens the sheet
await page.click('.segpage button[data-screen="inbox"]');
await page.locator('.phone').first().locator('[data-act="voice-open"]').click();
check('Falar nota (Caderno) opens the voice screen in Gravando', (await page.locator('.segpage button.active').getAttribute('data-screen')) === 'voice' && (await page.locator('.phone').first().locator('.vs-dot-live').count()) === 1);
await page.locator('#stage').screenshot({ path: `${out}/cafe-voice-after-falar-nota.png` });

// Annotation + contrast panel
await page.locator('.phone').first().locator('[data-act="discard"]').click();
check('Descartar closes the sheet', (await page.locator('.phone').first().locator('.vs-root').count()) === 0);
await page.click('#tool-cap');
await page.waitForTimeout(100);
await page.click('#tool-ann');
await page.locator('.phone').first().locator('.ed-capture').hover();
await page.waitForTimeout(150);
check('anotações show computed spacing', await page.locator('#ann-tip').isVisible());
await page.click('#tool-ann');
await page.click('#tool-contrast');
check('contrast panel lists pairs with ✓', (await page.locator('#contrast tbody tr').count()) === 19 && (await page.locator('#contrast tbody tr.bad').count()) === 0);
await page.locator('#contrast').screenshot({ path: `${out}/contrast-panel.png` });

await browser.close();
const failed = checks.filter((c) => !c.ok);
process.stdout.write(`\nINTERACTIONS: ${checks.length - failed.length}/${checks.length} ok\n`);
for (const c of checks) process.stdout.write(`${c.ok ? '  ✓' : '  ✗'} ${c.name}${c.extra ? '  [' + c.extra + ']' : ''}\n`);
process.stdout.write(`\nAXE (color-contrast, wcag2aa):\n`);
for (const r of results) {
  process.stdout.write(`  ${r.label}: ${r.violations.length} violation(s), ${r.incomplete.map((i) => i.id + '=' + i.count).join(',') || 'no incomplete'}\n`);
  for (const v of r.violations) for (const n of v.nodes) process.stdout.write(`     - ${n.target}: ${n.summary}\n`);
  for (const i of r.incomplete) if (i.id === 'color-contrast') process.stdout.write(`     (incomplete color-contrast nodes: ${i.count}; usually elements inside clipped scroll areas)\n`);
}
process.stdout.write(`\nPAGE ERRORS: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}\n`);
process.exitCode = failed.length || errors.length || results.some((r) => r.violations.length) ? 1 : 0;
