// Sketch 008 verification harness: screenshots, axe (WCAG AA) in both themes and interaction checks.
// Usage (repo root, after `npm ci` in frontend/): node .planning/sketches/008-ia-contida-fase-4/verify.mjs
// Screenshots go to $SKETCH008_OUT (default /tmp/opencode/sketch008). Exit code 1 on any failure.
import { chromium } from '../../../frontend/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok, extra }); };
// Served over HTTP like the live preview (file:// makes the linked theme stylesheet cross-origin for axe).
const sketchesDir = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const port = 8768;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', sketchesDir], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const url = `http://127.0.0.1:${port}/008-ia-contida-fase-4/index.html`;
const axeSource = readFileSync(new URL('../../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.env.SKETCH008_OUT || '/tmp/opencode/sketch008';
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
const page = await browser.newPage({ viewport: { width: 2100, height: 1000 } });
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
  check(`axe ${label}: 0 violations`, r.length === 0, JSON.stringify(r).slice(0, 400));
}
const phone = () => page.locator('.phone').first();
// The sketch's tools popup is page chrome (not a phone surface): set its switches through the DOM.
const setTool = (id, on) => page.evaluate(([id, on]) => { const el = document.getElementById(id); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, on]);
const surface = (name) => page.click(`.tabs button[data-surface="${name}"]`);
for (const theme of ['light', 'dark']) {
  await page.click(`.theme-switch button[data-theme-value="${theme}"]`);
  // The consent dialog is captured first; then the surfaces are shown with the AI authorized.
  await surface('consent');
  await page.waitForTimeout(200);
  check(`${theme}/consent: phone renders with the theme`, (await phone().getAttribute('data-theme')) === theme);
  await phone().screenshot({ path: `${out}/${theme}-consent.png` });
  await axe(`${theme}/consent`);
  await phone().locator('[data-act="consent-yes"]').click();
  for (const [name, drawer, view] of [['ajustes', null, null], ['folha', null, null], ['gaveta', 'connect', null], ['gaveta', 'ask', null], ['pauta', null, 'chrono'], ['pauta', null, 'theme']]) {
    await surface(name);
    await page.waitForTimeout(200);
    if (drawer) await page.locator('.figure').first().locator(`.phone-cap button[data-drawer="${drawer}"]`).click();
    if (name === 'gaveta' && drawer === 'ask' && (await phone().locator('[data-act="ask"]').count())) { await phone().locator('[data-act="ask"]').click(); await page.waitForFunction(() => { const b = document.querySelector('.phone [data-act="ask"]'); return b && !b.hasAttribute('aria-busy') && document.querySelector('.phone .q__item'); }, null, { timeout: 4000 }); }
    if (view) { await phone().locator(`.seg button[data-view="${view}"]`).click(); await page.waitForTimeout(250); }
    const label = `${theme}/${name}${drawer ? ' ' + drawer : ''}${view ? ' ' + view : ''}`;
    check(`${label}: phone renders with the theme`, (await phone().getAttribute('data-theme')) === theme);
    await page.waitForTimeout(350); // the bottom sheet slides in over 220 ms: capture the resting state
    await phone().screenshot({ path: `${out}/${theme}-${name}${drawer ? '-' + drawer : ''}${view ? '-' + view : ''}.png` });
    await axe(label);
  }
  await surface('all');
  await page.waitForTimeout(250);
  check(`${theme}/all: five phones side by side`, (await page.locator('.phone').count()) === 5);
  await page.locator('#stage').screenshot({ path: `${out}/${theme}-all.png` });
  await axe(`${theme}/all five surfaces`);
}

// Interactions (light theme, one surface at a time): start from a fresh, unauthorized state
await page.click('.theme-switch button[data-theme-value="light"]');
await page.evaluate(() => { Object.assign(state, { consent: false, consentAt: null, revokedAt: null, localProvider: false, crisis: false, organize: 'idle', tagSuggest: false, radarSynth: false, connSuggest: false, questions: null, busy: null, view: 'chrono', drawer: 'connect', openId: 1 }); state.notes[0].text = 'então tava vendo uma série ontem né e a personagem igual decidiu uma coisa rapidinho sem garantir tudo e eu fiquei pensando poxa eu nunca consigo agir assim porque eu preciso ter certeza absoluta de tudo antes e isso me trava demais… vale lembrar na sessão'; state.notes[0].conns = [4]; state.notes[0].tags = ['Ansiedade', 'Trabalho']; });
await surface('consent');
let p = phone();
const dialog = p.locator('[role="alertdialog"]');
check('Consent: highlighted alertdialog "Antes de usar a IA" with the three facts', (await dialog.count()) === 1 && (await dialog.locator('.consent__title').textContent()) === 'Antes de usar a IA' && /O que é enviado/.test(await dialog.textContent()) && /Para quem/.test(await dialog.textContent()) && /O que nunca acontece/.test(await dialog.textContent()));
check('Consent: names the provider and the ZDR badge, cites LGPD art. 11', /Groq API/.test(await dialog.textContent()) && /sem retenção/.test(await dialog.textContent()) && /LGPD, art\. 11/.test(await dialog.textContent()));
check('Consent: primary "Entendi e autorizo" and quiet "Agora não"', (await dialog.locator('.btn--primary').textContent()).trim() === 'Entendi e autorizo' && (await dialog.locator('.btn--secondary').textContent()).trim() === 'Agora não');
check('Consent: the sheet behind shows the ✦ buttons disabled and Pergunta IA disabled', (await p.locator('.ns__bar button[data-drawer="ask"]').isDisabled()) && (await p.locator('[data-act="organize"]').isDisabled()));
await dialog.locator('[data-act="consent-no"]').click();
check('"Agora não" closes the dialog and nothing is enabled', (await p.locator('[role="alertdialog"]').count()) === 0 && (await p.locator('.ns__bar button[data-drawer="ask"]').isDisabled()));
await surface('consent');
await p.locator('[data-act="consent-yes"]').click();
check('"Entendi e autorizo" lands on the folha with the ✦ buttons enabled and Pergunta IA enabled', (await p.locator('[data-act="organize"]').isEnabled()) && (await p.locator('[data-act="tags"]').isEnabled()) && (await p.locator('.ns__bar button[data-drawer="ask"]').isEnabled()));
check('Consent recorded: the toast says so', /Consentimento registrado/.test(await page.locator('#toast').textContent()));

await surface('ajustes');
p = phone();
const card = p.locator('.card').first();
check('Ajustes › IA: provider row with the external/ZDR badge and the consent row', /Groq API/.test(await card.textContent()) && /API externa · sem retenção \(ZDR\)/.test(await card.textContent()) && /Autorizado em 24 de dez\./.test(await card.textContent()));
check('Ajustes › IA: transcription row shown too (PRV-04)', /Transcrição de voz/.test(await card.textContent()) && /sem retenção/.test(await card.textContent()));
await card.locator('[data-act="revoke"]').click();
check('Ajustes › IA: Revogar asks first (alertdialog)', (await card.locator('[role="alertdialog"]').count()) === 1 && /Revogar o uso de IA\?/.test(await card.locator('[role="alertdialog"]').textContent()));
await card.locator('[data-act="revoke-confirm"]').click();
check('Ajustes › IA: revoked state and the way back ("Autorizar a IA")', /Revogado em 24 de dez\./.test(await card.textContent()) && (await card.locator('[data-act="consent-yes"]').textContent()).trim() === 'Autorizar a IA');
await card.locator('[data-act="consent-yes"]').click();
check('Ajustes › IA: authorizing again restores the consent row', /Autorizado em 24 de dez\./.test(await card.textContent()));
await setTool('tool-local', true);
check('Ajustes › IA: a local provider reads "Ollama (local)" with the Local badge', /Ollama \(local\)/.test(await card.textContent()) && /Local · nada sai do servidor/.test(await card.textContent()));
await surface('consent');
check('Consent dialog follows the provider (local)', /Ollama \(local\)/.test(await p.locator('[role="alertdialog"]').textContent()) && /local · nada sai do servidor/.test(await p.locator('[role="alertdialog"]').textContent()));
await setTool('tool-local', false);

await surface('folha');
p = phone();
const original = await p.locator('.ns__text').textContent();
await p.locator('[data-act="organize"]').click();
check('Folha: ✦ Organizar texto shows the busy state', (await p.locator('[data-act="organize"]').textContent()).includes('Organizando'));
await p.locator('.ai-card').waitFor({ timeout: 3000 });
check('Folha: the preview is a comparable editable card with Aceitar / Descartar and the raw-transcript hint', (await p.locator('.ai-card textarea').count()) === 1 && /O texto bruto nunca muda/.test(await p.locator('.ai-card').textContent()) && (await p.locator('[data-act="organize-accept"]').count()) === 1 && (await p.locator('[data-act="organize-discard"]').count()) === 1);
check('Folha: the note text is still the original while the preview is open', (await p.locator('.ns__text').textContent()) === original);
await p.locator('.ai-card textarea').fill('Texto editado na prévia.');
await p.locator('[data-act="organize-accept"]').click();
check('Folha: Aceitar updates only the clean text and closes the preview', (await p.locator('.ns__text').textContent()) === 'Texto editado na prévia.' && (await p.locator('.ai-card').count()) === 0);
await p.locator('[data-act="tags"]').click();
await p.locator('.chip--ghost').first().waitFor({ timeout: 3000 });
check('Folha: ✦ Sugerir tags shows ghost chips with Dispensar', (await p.locator('.chip--ghost').count()) === 2 && (await p.locator('[data-act="tag-dismiss"]').count()) === 1);
const ghost = await p.locator('.chip--ghost').first().textContent();
await p.locator('.chip--ghost').first().click();
check('Folha: one tap accepts a suggested tag (solid chip, ✓)', (await p.locator('.chip--on', { hasText: ghost.trim() }).count()) === 1 && (await p.locator('.chip--ghost').count()) === 1);
await p.locator('[data-act="tag-dismiss"]').click();
check('Folha: Dispensar clears the remaining suggestions', (await p.locator('.chip--ghost').count()) === 0);
check('Folha: the radar lists local recurrences with links before any AI call', (await p.locator('.radar__list .radar__line').count()) === 3 && (await p.locator('.radar__list a').count()) >= 3 && (await p.locator('.radar__synth').count()) === 0);
await p.locator('[data-act="radar"]').click();
await p.locator('.radar__synth').waitFor({ timeout: 3000 });
check('Folha: ✦ Sintetizar padrão adds one short synthesis with the related notes', (await p.locator('.radar__synth').count()) === 1 && (await p.locator('.radar__links a').count()) === 3);

await surface('gaveta');
p = phone();
await page.locator('.figure').first().locator('.phone-cap button[data-drawer="connect"]').click();
const sheet = p.locator('.vs-sheet');
check('+ Conectar: ✦ Sugerir conexões sits above the search and the local candidates', (await sheet.locator('[data-act="conn-suggest"]').count()) === 1 && (await sheet.locator('.sug__item').count()) === 3);
await sheet.locator('[data-act="conn-suggest"]').click();
await sheet.locator('.sug[aria-label="Sugestões da IA"] .sug__item').first().waitFor({ timeout: 3000 });
const reasons = await sheet.locator('.sug[aria-label="Sugestões da IA"] .sug__item i').allTextContents();
check('+ Conectar: 2 suggestions, each with a one-sentence reason', reasons.length === 2 && reasons.every((r) => r.trim().endsWith('.') && r.length <= 140));
await sheet.locator('.sug[aria-label="Sugestões da IA"] [data-act="link"]').first().click();
check('+ Conectar: Conectar links in one tap and the sheet lists the new connection', (await p.locator('.conn__item').count()) === 2);
await page.locator('.figure').first().locator('.phone-cap button[data-drawer="ask"]').click();
check('Pergunta IA: empty state explains the on-demand call and what is sent', /Nada é enviado sem este toque/.test(await sheet.textContent()) && /Contexto: esta nota/.test(await sheet.textContent()));
await sheet.locator('[data-act="ask"]').click();
await sheet.locator('.q__item').first().waitFor({ timeout: 3000 });
const qs = await sheet.locator('.q__item').allTextContents();
check('Pergunta IA: 1–2 short open questions, saved with a date and the provider', qs.length === 2 && qs.every((q) => q.trim().endsWith('?') && q.length <= 140) && /Salvas em 24 de dez\./.test(await sheet.textContent()) && /Groq API/.test(await sheet.textContent()));
check('Pergunta IA: "Gerar novas perguntas" is offered (no chat input)', (await sheet.locator('[data-act="ask"]').textContent()).includes('Gerar novas perguntas') && (await sheet.locator('textarea, input[type="text"]').count()) === 0);
await setTool('tool-crisis', true);
check('Pergunta IA: crisis signal shows only the factual CVV block (188), no questions, no advice', (await p.locator('.crisis').count()) === 1 && /188/.test(await p.locator('.crisis').textContent()) && /terapeuta/.test(await p.locator('.crisis').textContent()) && (await p.locator('.q__item').count()) === 0 && !/deve|tente|procure|recomendo/i.test(await p.locator('.crisis').textContent()));
await setTool('tool-crisis', false);

await surface('pauta');
p = phone();
await p.locator('.seg button[data-view="chrono"]').click();
check('Pauta: chronological order by default with ✦ Agrupar por tema and the "no note changes" hint', (await p.locator('[data-act="group"]').count()) === 1 && /nenhuma nota é alterada/.test(await p.textContent()) && (await p.locator('.agenda-item').count()) === 4);
await p.locator('[data-act="group"]').click();
await p.locator('.theme-group').first().waitFor({ timeout: 3000 });
const titles = await p.locator('.theme-group__title').allTextContents();
check('Pauta: themes group every item exactly once with a count', titles.length === 2 && (await p.locator('.theme-group .agenda-item').count()) === 4 && /3 notas/.test(titles[0]) && /1 nota/.test(titles[1]));
check('Pauta: segmented control marks "Por tema" as current', (await p.locator('.seg button[data-view="theme"]').getAttribute('aria-checked')) === 'true');
await p.locator('.seg button[data-view="chrono"]').click();
check('Pauta: back to the chronological order', (await p.locator('.theme-group').count()) === 0 && (await p.locator('.agenda-item').count()) === 4);
await p.locator('.agenda-item').nth(2).click();
check('Pauta: tapping an item opens the folha of that note', (await p.locator('.ns__title').textContent()).includes('Ansiedade antes da reunião'));
check('Folha: the ✦ actions never run without consent (revoked state disables them)', await (async () => { await surface('ajustes'); await p.locator('[data-act="revoke"]').click(); await p.locator('[data-act="revoke-confirm"]').click(); await surface('folha'); return (await p.locator('[data-act="organize"]').isDisabled()) && (await p.locator('.ns__bar button[data-drawer="ask"]').isDisabled()) && /Autorize o uso de IA/.test(await p.locator('.ns__body').textContent()); })());

await browser.close();
server.kill();
const failed = checks.filter((c) => !c.ok);
process.stdout.write(`\nCHECKS: ${checks.length - failed.length}/${checks.length} ok\n`);
for (const c of failed) process.stdout.write(`  ✗ ${c.name}${c.extra ? '  [' + c.extra + ']' : ''}\n`);
process.stdout.write(`PAGE ERRORS: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}\n`);
process.exitCode = failed.length || errors.length ? 1 : 0;
