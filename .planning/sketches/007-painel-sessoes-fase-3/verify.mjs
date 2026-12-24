// Sketch 007 verification harness: screenshots, axe (WCAG AA) in both themes and interaction checks.
// Usage (repo root, after `npm ci` in frontend/): node .planning/sketches/007-painel-sessoes-fase-3/verify.mjs
// Screenshots go to $SKETCH007_OUT (default /tmp/opencode/sketch007). Exit code 1 on any failure.
import { chromium } from '../../../frontend/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok, extra }); };
// Served over HTTP like the live preview (file:// makes the linked theme stylesheet cross-origin for axe).
const sketchesDir = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const port = 8767;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', sketchesDir], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const url = `http://127.0.0.1:${port}/007-painel-sessoes-fase-3/index.html`;
const axeSource = readFileSync(new URL('../../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.env.SKETCH007_OUT || '/tmp/opencode/sketch007';
mkdirSync(out, { recursive: true });

// Tokens must be literal copies of the theme files (the app's tokens.css rule).
{
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const block = (sel) => html.slice(html.indexOf(sel)).match(/\{[^}]*\}/)[0];
  const tokens = (text) => Object.fromEntries([...text.matchAll(/(--color-[\w-]+):\s*(#[0-9A-Fa-f]{6}|transparent)/g)].map((m) => [m[1], m[2].toUpperCase()]));
  const light = tokens(block("[data-theme='light']"));
  const dark = tokens(block("[data-theme='dark']"));
  const lightFile = tokens(readFileSync(new URL('../themes/default.css', import.meta.url), 'utf8'));
  const darkFile = tokens(readFileSync(new URL('../themes/dark-cacau.css', import.meta.url), 'utf8'));
  const drift = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]);
  check('light tokens match themes/default.css', drift(light, lightFile).length === 0, drift(light, lightFile).join(','));
  check('dark tokens match themes/dark-cacau.css', drift(dark, darkFile).length === 0, drift(dark, darkFile).join(','));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForSelector('.phone');
{
  const dup = await page.evaluate(() => { const seen = new Map(); document.querySelectorAll('[id]').forEach((el) => seen.set(el.id, (seen.get(el.id) || 0) + 1)); return [...seen].filter(([, n]) => n > 1); });
  check('no duplicate ids on the page', dup.length === 0, JSON.stringify(dup));
}

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
async function axe(label) {
  await page.evaluate(axeSource);
  const r = await page.evaluate(async (t) => { const run = await window.axe.run(document, { runOnly: { type: 'tag', values: t }, resultTypes: ['violations'] }); return run.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(' ')) })); }, tags);
  check(`axe ${label}: 0 violations`, r.length === 0, JSON.stringify(r).slice(0, 300));
}
for (const theme of ['light', 'dark']) {
  await page.click(`.theme-switch button[data-theme-value="${theme}"]`);
  for (const surface of ['pauta', 'tempo', 'folha', 'pos']) {
    await page.click(`.tabs button[data-surface="${surface}"]`);
    await page.waitForTimeout(250);
    check(`${theme}/${surface}: phone renders with the theme`, (await page.locator('.phone').first().getAttribute('data-theme')) === theme);
    await page.locator('.phone').first().screenshot({ path: `${out}/${theme}-${surface}.png` });
    await axe(`${theme}/${surface}`);
    if (surface === 'folha') { // drawer states too
      await page.locator('.ns__bar button[data-drawer="connect"]').click();
      await page.waitForTimeout(200);
      await page.locator('.phone').first().screenshot({ path: `${out}/${theme}-folha-connect.png` });
      await axe(`${theme}/folha + Conectar drawer`);
      await page.locator('.vs-head [data-act="close-drawer"]').click();
    }
  }
  await page.click('.tabs button[data-surface="all"]');
  await page.waitForTimeout(250);
  check(`${theme}/all: four phones side by side`, (await page.locator('.phone').count()) === 4);
  await page.locator('#stage').screenshot({ path: `${out}/${theme}-all.png` });
  await axe(`${theme}/all four surfaces`);
}

// Interactions (light theme, one surface at a time)
await page.click('.tabs button[data-surface="pauta"]');
const phone = page.locator('.phone').first();
check('Pauta: Sessão #7 header and next date', (await phone.locator('.agenda-head__num').textContent()) === 'Sessão #7' && /7 de janeiro/.test(await phone.locator('.agenda-head__date').textContent()));
await phone.locator('[data-act="edit-date"]').first().click();
await phone.locator('#next-date').fill('2027-01-14');
await phone.locator('[data-act="save-date"]').click();
check('Pauta: next date is editable', /14 de janeiro/.test(await phone.locator('.agenda-head__date').textContent()));
const before = await phone.locator('.check-item[data-done="true"]').count();
await phone.locator('.check-item input:not(:checked)').first().click();
check('Pauta: commitments checkbox toggles', (await phone.locator('.check-item[data-done="true"]').count()) === before + 1);
await phone.locator('.seg button[data-view="tempo"]').click();
check('Pauta: segmented switch shows the Linha do tempo', (await phone.locator('.search input').count()) === 1);
await phone.locator('.seg button[data-view="pauta"]').click();
await phone.locator('.agenda-item').first().click();
check('Pauta: tapping an item opens the Folha da Nota', (await page.locator('.phone[data-surface="folha"]').count()) === 1 && (await page.locator('.ns__title').first().textContent()).includes('Cena de série'));

await page.click('.tabs button[data-surface="folha"]');
const sheet = page.locator('.phone').first();
await sheet.locator('.pill[data-act="status-menu"]').click();
check('Folha: status menu lists the four states', (await sheet.locator('.menu button').count()) === 4);
await sheet.locator('.menu button[data-status="rola"]').click();
check('Folha: status pill updates to Rola', (await sheet.locator('.pill[data-act="status-menu"]').textContent()).includes('Rola'));
await sheet.locator('.vs-chips .chip[data-tag="Culpa"]').click();
check('Folha: one-tap tag chip toggles on with ✓ styling', (await sheet.locator('.vs-chips .chip[data-tag="Culpa"]').getAttribute('aria-pressed')) === 'true');
await sheet.locator('.player__btn').click();
check('Folha: audio player starts (simulated)', (await sheet.locator('.player__btn').getAttribute('aria-label')) === 'Pausar áudio');
await sheet.locator('[data-act="confirm-audio"]').click();
check('Folha: Apagar só o áudio asks for confirmation', (await sheet.locator('[role="alertdialog"]').count()) === 1);
await sheet.locator('[data-act="erase-audio"]').click();
check('Folha: audio gone, text intact', (await sheet.locator('.player').count()) === 0 && (await sheet.locator('.ns__text').textContent()).includes('Percebi'));
check('Folha: bidirectional connection listed with Desvincular', (await sheet.locator('.conn__item').count()) === 1);
await sheet.locator('[data-act="unlink"]').click();
check('Folha: unlink in one tap', (await sheet.locator('.conn__item').count()) === 0);
await sheet.locator('.ns__bar button[data-drawer="raw"]').click();
check('Folha: Texto bruto drawer shows the verbatim transcript', /tava vendo uma série/.test(await sheet.locator('.vs-raw').textContent()));
await sheet.locator('.vs-head [data-act="close-drawer"]').click();
await sheet.locator('.ns__bar button[data-drawer="connect"]').click();
const cands = await sheet.locator('.cand__item').count();
check('Folha: + Conectar lists local candidates', cands >= 2, String(cands));
await sheet.locator('.cand__search input, [data-act="conn-search"]').fill('duvidar');
check('Folha: drawer search narrows candidates by FTS5-like match', (await sheet.locator('.cand__item').count()) === 1);
await sheet.locator('.cand__item [data-act="link"]').click();
check('Folha: Conectar links in one tap', (await sheet.locator('.conn__item').count()) === 1);
await sheet.locator('.ns__title').click();
await page.keyboard.type(' (editado)');
check('Folha: title is editable in place', (await sheet.locator('.ns__title').textContent()).includes('(editado)'));
check('Folha: ✦ Pergunta IA is disabled with em breve', await sheet.locator('.ns__bar button:disabled').first().evaluate((b) => b.textContent.includes('Pergunta IA') && b.textContent.includes('em breve')));
await sheet.locator('[data-act="confirm-delete"]').click();
check('Folha: Excluir nota asks for confirmation', /Excluir esta nota/.test(await sheet.locator('[role="alertdialog"]').textContent()));
await sheet.locator('[data-act="cancel-delete"]').click();
check('Folha: cancel keeps the note', (await sheet.locator('[role="alertdialog"]').count()) === 0);

await page.click('.tabs button[data-surface="tempo"]');
const tl = page.locator('.phone').first();
await tl.locator('.search input').fill('sono');
check('Linha do tempo: search filters notes', (await tl.locator('.agenda-item, .ed-note').count()) === 1);
await tl.locator('.search input').fill('');
await tl.locator('.chips .chip[data-tag="Trabalho"]').first().click();
check('Linha do tempo: tag chip filters (Trabalho: notes 1, 3 and the one that rolled)', (await tl.locator('.agenda-item').count()) === 3);
await tl.locator('.chips .chip[data-tag="Trabalho"]').first().click();
check('Linha do tempo: session cards show triage summary', /3 citado/.test(await tl.locator('.tl-card').first().textContent()));
await tl.locator('[data-act="edit-session"][data-num="6"]').click();
await tl.locator('textarea[data-act="save-resonated"]').fill('Texto editado depois.');
await tl.locator('[data-act="edit-session"][data-num="6"]').click();
check('Linha do tempo: "O que ficou" editable after closing the session', /Texto editado depois/.test(await tl.locator('.tl-card').first().textContent()));

await page.click('.tabs button[data-surface="pos"]');
const ps = page.locator('.phone').first();
check('Pós-Sessão: live counter starts undecided', /sem decidir/.test(await ps.locator('.ps__count').textContent()));
await ps.locator('.ps__item').nth(0).locator('.triage button[data-state-value="citado"]').click();
await ps.locator('.ps__item').nth(1).locator('.triage button[data-state-value="rola"]').click();
await ps.locator('.ps__item').nth(2).locator('.triage button[data-state-value="nao_rolar"]').click();
check('Pós-Sessão: counter updates live', /1 citado\(s\) · 1 rola\(m\) · 1 não rolar · 1 sem decidir/.test(await ps.locator('.ps__count').textContent()));
await ps.locator('[data-act="next"]').click();
await ps.locator('textarea[data-act="resonated"]').fill('Fiquei mais leve depois de falar da culpa.');
await ps.locator('.chips .chip[data-mood="Mais leve"]').click();
check('Pós-Sessão: mood pill single-selects', (await ps.locator('.chips .chip--on').count()) === 1);
await ps.locator('[data-act="dictate"]').click();
check('Pós-Sessão: dictation shows the recording state', (await ps.locator('.dictating').count()) === 1);
await page.waitForTimeout(2100);
check('Pós-Sessão: dictated text lands in the textarea', /mais leve/.test(await ps.locator('textarea[data-act="resonated"]').inputValue()));
await ps.locator('[data-act="next"]').click();
await ps.locator('.add-row input').fill('Levar a lista de gatilhos');
await ps.locator('[data-act="add-commit"]').click();
check('Pós-Sessão: commitments list accepts items', (await ps.locator('.check-item').count()) === 1);
await ps.locator('[data-act="finish"]').click();
await page.click('.tabs button[data-surface="pauta"]');
check('after saving: agenda shows Sessão #8 with the commitments on top', (await page.locator('.agenda-head__num').textContent()) === 'Sessão #8' && /Levar a lista/.test(await page.locator('.check-card').textContent()));
await page.click('.tabs button[data-surface="tempo"]');
check('after saving: the new session card leads the timeline', /Sessão #7/.test(await page.locator('.tl-card').first().textContent()));
await page.click('.tabs button[data-surface="pos"]');
check('Pular on the last step also finishes the flow', (await page.locator('[data-act="finish"]').count()) === 1);

await browser.close();
server.kill();
const failed = checks.filter((c) => !c.ok);
process.stdout.write(`\nCHECKS: ${checks.length - failed.length}/${checks.length} ok\n`);
for (const c of failed) process.stdout.write(`  ✗ ${c.name}${c.extra ? '  [' + c.extra + ']' : ''}\n`);
process.stdout.write(`PAGE ERRORS: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}\n`);
process.exitCode = failed.length || errors.length ? 1 : 0;
