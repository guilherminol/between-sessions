// Sketch 009 verification harness: screenshots, axe (WCAG AA) in both themes, 44 px targets at 360 px and interaction checks.
// Usage (repo root, after `npm ci` in frontend/): node .planning/sketches/009-compartilhamento-seletivo-fase-5/verify.mjs
// Screenshots go to $SKETCH009_OUT (default /tmp/opencode/sketch009). Exit code 1 on any failure.
import { chromium } from '../../../frontend/node_modules/playwright/index.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';

const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok, extra }); };
// Served over HTTP like the live preview (file:// makes the linked theme stylesheet cross-origin for axe).
const sketchesDir = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const port = 8769;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', sketchesDir], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const url = `http://127.0.0.1:${port}/009-compartilhamento-seletivo-fase-5/index.html`;
const axeSource = readFileSync(new URL('../../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.env.SKETCH009_OUT || '/tmp/opencode/sketch009';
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
const cap = () => page.locator('.figure').first(); // the caption above the phone carries the state switchers
const setTool = (id, on) => page.evaluate(([id, on]) => { const el = document.getElementById(id); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, on]);
const surface = (name) => page.click(`.tabs button[data-surface="${name}"]`);
// The owner's 44 × 44 rule at 360 px: every control (a label row is the target of its checkbox) is at least 44 px
// wide and tall and lies inside the viewport width.
const TARGETS = 'button, a[href], input:not([type=checkbox]):not([type=radio]), textarea, select, label.sh__row';
async function targets44(label) {
  const report = await page.evaluate((selector) => {
    const root = document.querySelector('.phone');
    const pr = root.getBoundingClientRect();
    const width = pr.width;
    const bad = [];
    let count = 0;
    root.querySelectorAll(selector).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      count += 1;
      if (r.height < 44 || r.width < 44) bad.push(`${el.tagName.toLowerCase()}[data-act="${el.dataset.act ?? ''}"] ${Math.round(r.width)}×${Math.round(r.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
      if (r.right > pr.right + 0.5 || r.left < pr.left - 0.5) bad.push(`${el.tagName.toLowerCase()}[data-act="${el.dataset.act ?? ''}"] outside viewport`);
    });
    return { count, bad, phoneWidth: width };
  }, TARGETS);
  check(`${label} @360: phone is 360 px wide`, report.phoneWidth === 360, String(report.phoneWidth));
  check(`${label} @360: every control is ≥ 44×44 px and inside the viewport (${report.count} controls)`, report.bad.length === 0, report.bad.join(' | '));
}
const setTheme = async (theme) => { await page.click(`.theme-switch button[data-theme-value="${theme}"]`); };
const wait = (ms = 250) => page.waitForTimeout(ms);
async function shot(name) {
  await wait(350);
  // The link / text / revoke states live at the end of the sheet: capture them in view.
  if (/passo2-(link|text|revoke)/.test(name)) await phone().locator('.ns__body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  if (/publico/.test(name)) await phone().locator('.pub').evaluate((el) => { el.scrollTop = 0; });
  await wait(100);
  await phone().screenshot({ path: `${out}/${name}.png` });
}

// ---------- 1. Every surface and state in both themes: theme applied, axe, screenshot ----------
await page.evaluate(() => document.getElementById('tool-narrow').click()); // 360 px from here on (the owner's rule)
const STATES = [
  ['pauta', async () => { await surface('pauta'); }],
  ['passo1', async () => { await surface('passo1'); }],
  ['passo1-search', async () => { await surface('passo1'); await phone().locator('.sh__search').fill('notícias'); await phone().locator('.sh__group').nth(1).locator('input[type=checkbox]').first().click(); await phone().locator('[data-act="include-commitments"]').click(); }],
  ['passo2', async () => { await withSelection(); await surface('passo2'); }],
  ['passo2-link', async () => { await withSelection(); await surface('passo2'); await phone().locator('[data-act="generate"]').click(); await phone().locator('.linkbox').waitFor({ timeout: 3000 }); }],
  ['passo2-text', async () => { await withSelection(); await surface('passo2'); await cap().locator('.mini-seg button[data-mode="text"]').click(); await phone().locator('[data-act="copy-text"]').click(); }],
  ['passo2-revoke', async () => { await withSelection(); await surface('passo2'); await phone().locator('[data-act="generate"]').click(); await phone().locator('.linkbox').waitFor({ timeout: 3000 }); await phone().locator('[data-act="revoke-link"]').click(); }],
  ['publico-gate', async () => { await withSelection(); await surface('publico'); await cap().locator('.mini-seg button[data-state="gate"]').click(); }],
  ['publico-open', async () => { await withSelection(); await surface('publico'); await cap().locator('.mini-seg button[data-state="open"]').click(); }],
  ['publico-expired', async () => { await surface('publico'); await cap().locator('.mini-seg button[data-state="expired"]').click(); }],
  ['publico-consumed', async () => { await surface('publico'); await cap().locator('.mini-seg button[data-state="consumed"]').click(); }],
  ['publico-revoked', async () => { await surface('publico'); await cap().locator('.mini-seg button[data-state="revoked"]').click(); }],
  ['ajustes', async () => { await surface('ajustes'); await cap().locator('.mini-seg button[data-panel="card"]').click(); }],
  ['ajustes-transparencia', async () => { await surface('ajustes'); await phone().locator('[data-act="open-transparency"]').click(); }],
  ['ajustes-apagar', async () => { await surface('ajustes'); await cap().locator('.mini-seg button[data-panel="erase"]').click(); await phone().locator('#erase-input').fill('APAGAR'); }],
  ['all', async () => { await withSelection(); await surface('all'); }],
];
const withSelection = () => page.evaluate(() => { Object.assign(state, { selected: [1, 3], includeCommitments: true, intro: 'Essa semana reparei que a necessidade de certeza apareceu de novo antes de agir, e que o descanso ainda vem com culpa.\nQuero levar isso para a sessão.', label: '' }); });
const fresh = () => page.evaluate(() => { Object.assign(state, { step: 1, selected: [], search: '', includeCommitments: false, intro: '', opening: null, openingBusy: false, openingNotice: null, mode: 'hours24', label: '', link: null, linkRevoked: false, revokeConfirm: false, copied: false, textCopied: false, generating: false, publicState: 'gate', drawer: false, erase: false, eraseText: '', erased: false, consent: true, crisis: false, localProvider: false, keptAudio: true, links: [ { id: 1, label: 'Pauta de 26 de dez.', mode: 'hours24', meta: 'Expira em 25 dez. 22:41 · 0 leituras', revoked: false, confirm: false }, { id: 2, label: 'Pauta de 19 de dez.', mode: 'single_use', meta: '1 leitura · ainda não aberto', revoked: false, confirm: false } ] }); render(); });
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  for (const [name, go] of STATES) {
    await fresh();
    await go();
    await wait(250);
    check(`${theme}/${name}: phone renders with the theme`, (await phone().getAttribute('data-theme')) === theme);
    await shot(`${theme}-${name}`);
    await axe(`${theme}/${name}`);
    if (theme === 'light') await targets44(name);
  }
}
await page.evaluate(() => document.getElementById('tool-narrow').click()); // back to 390 px for the interaction checks
await fresh();

// ---------- 2. Interactions (light theme, one surface at a time) ----------
await setTheme('light');
await surface('pauta');
let p = phone();
check('Pauta: "Compartilhar seleção" sits under the session card with the "only what you choose" hint', (await p.locator('[data-act="open-share"]').count()) === 1 && /Só o que você escolher/.test(await p.locator('.share-entry').textContent()));
await p.locator('[data-act="open-share"]').click();
check('Pauta: the share sheet opens as a dialog named "Compartilhar com o terapeuta" with the 2-step stepper', (await p.locator('[role="dialog"][aria-label="Compartilhar com o terapeuta"]').count()) === 1 && (await p.locator('.sh__step[aria-current="step"]').textContent()) === '1 Selecionar');
p = phone();
const agendaRows = p.locator('.sh__group').nth(0).locator('label.sh__row');
check('Passo 1: the current agenda is on top with its 4 notes and nothing pre-checked', (await agendaRows.count()) === 4 && (await agendaRows.locator('input:checked').count()) === 0);
check('Passo 1: the counter reads 0 selected and "Ver prévia" is disabled', /0 selecionadas · o restante fica só com você/.test(await p.locator('.sh__count').textContent()) && (await p.locator('[data-act="to-preview"]').isDisabled()));
const commitToggle = p.locator('[data-act="include-commitments"]');
check('Passo 1: the commitments block is optional and unchecked by default', !(await commitToggle.isChecked()) && /Opcional · desmarcado por padrão/.test(await p.locator('.sh__group').nth(2).textContent()) && (await p.locator('.sh__commit-list').count()) === 0);
await p.locator('.sh__search').fill('notícias');
await p.locator('.sh__group').nth(1).locator('label.sh__row').waitFor({ timeout: 3000 });
check('Passo 1: the Caderno search finds a note outside the agenda (FTS on title or text)', (await p.locator('.sh__group').nth(1).locator('label.sh__row').count()) === 1 && /Sono ruim depois de ver notícias/.test(await p.locator('.sh__group').nth(1).textContent()));
await p.locator('.sh__group').nth(1).locator('label.sh__row input').click();
await p.locator('.sh__group').nth(0).locator('label.sh__row input').first().click();
check('Passo 1: selecting an agenda note and a searched note updates the counter and enables "Ver prévia"', /2 selecionadas/.test(await p.locator('.sh__count').textContent()) && (await p.locator('[data-act="to-preview"]').isEnabled()));
await commitToggle.click();
check('Passo 1: the optional block lists the 3 commitments once checked', (await p.locator('.sh__commit-list li').count()) === 3);
check('Passo 1: the footer names what never enters a share', /Nunca entram: texto bruto, texto original, áudios, rascunhos offline e perguntas da IA/.test(await p.locator('.sh__foot').textContent()));
await p.locator('[data-act="to-preview"]').click();
p = phone();
check('Passo 2: the preview dialog opens with step 2 current and the "Editar seleção" way back', (await p.locator('[role="dialog"][aria-label="Prévia e link"]').count()) === 1 && (await p.locator('.sh__step[aria-current="step"]').textContent()) === '2 Prévia e link' && (await p.locator('[data-act="edit-selection"]').count()) === 1);
const docText = await p.locator('.doc').textContent();
check('Passo 2: the preview shows exactly the 2 selected notes (not the untouched agenda notes)', (await p.locator('.doc__note').count()) === 2 && /Sono ruim depois de ver notícias/.test(docText) && /Cena de série/.test(docText) && !/Culpa no domingo/.test(docText) && !/Ansiedade antes da reunião/.test(docText));
check('Passo 2: the commitments enter when the optional block was checked', (await p.locator('.doc__commit li').count()) === 3);
check('Passo 2: anonymous by default, empty opening note, ✦ Sintetizar abertura enabled', /De Anônimo · 2 notas/.test(await p.locator('.doc__by').textContent()) && (await p.locator('[data-act="intro"]').inputValue()) === '' && (await p.locator('[data-act="opening"]').isEnabled()));
const notesBefore = await p.locator('.doc__note').allTextContents();
await p.locator('[data-act="opening"]').click();
check('Passo 2: ✦ Sintetizar abertura shows the busy state', (await p.locator('[data-act="opening"]').textContent()).includes('Sintetizando') && (await p.locator('[data-act="opening"]').getAttribute('aria-busy')) === 'true');
await page.waitForFunction(() => { const t = document.querySelector('.phone [data-act="intro"]'); return t && t.value.length > 0; }, null, { timeout: 4000 });
const opening = await p.locator('[data-act="intro"]').inputValue();
check('Passo 2: the opening lands as 2–3 editable first-person lines in the textarea, the notes stay intact', opening.split('\n').length >= 2 && opening.split('\n').length <= 3 && /\beu\b|\bmeu\b|\bQuero\b/i.test(opening) && !/você deve|tente|procure|recomendo/i.test(opening) && JSON.stringify(await p.locator('.doc__note').allTextContents()) === JSON.stringify(notesBefore));
await p.locator('[data-act="label"]').fill('Gui');
check('Passo 2: an optional alias replaces "Anônimo" in the byline', /De Gui · 2 notas/.test(await p.locator('.doc__by').textContent()));
await p.locator('[data-act="label"]').fill('');
check('Passo 2: an empty alias is anonymous again', /De Anônimo/.test(await p.locator('.doc__by').textContent()));
check('Passo 2: the mode radiogroup defaults to "Expira 24h" and explains it', (await p.locator('.sh__modes [role="radio"][aria-checked="true"]').textContent()) === 'Expira 24h' && /revogado a qualquer momento/.test(await p.locator('.sh__modes .hint').textContent()));
await p.locator('.sh__modes [role="radio"][data-mode="single_use"]').click();
check('Passo 2: "1 leitura" is selected and the hint changes', (await p.locator('.sh__modes [role="radio"][data-mode="single_use"]').getAttribute('aria-checked')) === 'true' && /abre uma única vez/.test(await p.locator('.sh__modes .hint').textContent()));
await p.locator('[data-act="generate"]').click();
await p.locator('.linkbox').waitFor({ timeout: 3000 });
check('Passo 2: creating the link shows the box with a high-entropy /s/ URL and the expiry line', /\/s\/[A-Za-z0-9_-]{20,}/.test(await p.locator('.linkbox__url').textContent()) && /expira após 1 leitura/.test(await p.locator('.linkbox__head').textContent()) && /0 leituras/.test(await p.locator('.linkbox__meta').textContent()));
await p.locator('[data-act="copy"]').click();
check('Passo 2: one tap copies (✓ Link copiado! as a status)', /✓ Link copiado!/.test(await p.locator('.linkbox__meta').textContent()) && (await p.locator('.linkbox__meta').getAttribute('role')) === 'status');
check('Passo 2: revoke sits on its own separated row (dashed divider), not next to copy', (await p.locator('.sh__revoke-row [data-act="revoke-link"]').count()) === 1 && (await p.locator('.linkbox [data-act="revoke-link"]').count()) === 0);
await p.locator('[data-act="revoke-link"]').click();
check('Passo 2: revoking asks first (alertdialog)', (await p.locator('[role="alertdialog"]').count()) === 1 && /Revogar este link\?/.test(await p.locator('[role="alertdialog"]').textContent()));
await p.locator('[data-act="revoke-confirm"]').click();
check('Passo 2: the revoked state says so and offers a new link', /Link revogado/.test(await p.locator('.sh__revoked').textContent()) && (await p.locator('[data-act="generate"]').textContent()).includes('Criar novo link'));
await p.locator('.sh__modes [role="radio"][data-mode="text"]').click();
check('Passo 2: "Só texto" swaps the CTA to copy the text and never shows a link box', (await p.locator('[data-act="copy-text"]').count()) === 1 && (await p.locator('.linkbox').count()) === 0 && (await p.locator('[data-act="generate"]').count()) === 0);
await p.locator('[data-act="copy-text"]').click();
check('Passo 2: "Só texto" confirms the copy and says no link was created', /✓ Texto copiado! Nenhum link foi criado no servidor/.test(await p.locator('.sh__cta').textContent()));
await p.locator('[data-act="edit-selection"]').click();
check('Passo 2 → 1: "Editar seleção" goes back with the selection kept', (await p.locator('.sh__step[aria-current="step"]').textContent()) === '1 Selecionar' && (await p.locator('input[data-act="select"]:checked').count()) === 2);
await setTool('tool-noconsent', true);
check('Passo 2: without consent the ✦ button is disabled and points to Ajustes › IA', (await p.locator('[data-act="opening"]').isDisabled()) && /Autorize o uso de IA em Ajustes › IA/.test(await p.locator('.sh__opening').textContent()));
await setTool('tool-noconsent', false);
await setTool('tool-crisis', true);
check('Passo 2: a crisis signal replaces the ✦ result by the factual CVV block (no advice)', (await p.locator('.crisis').count()) === 1 && /188/.test(await p.locator('.crisis').textContent()) && /terapeuta/.test(await p.locator('.crisis').textContent()) && !/deve|tente|procure|recomendo/i.test(await p.locator('.crisis').textContent()));
await setTool('tool-crisis', false);

await surface('publico');
await cap().locator('.mini-seg button[data-state="gate"]').click();
p = phone();
const gateText = await p.locator('.pub').textContent();
check('Public page (gate): neutral metadata only — the title, the byline, no note text, and the "Abrir resumo" button', /Resumo para a sessão/.test(gateText) && /De Anônimo/.test(gateText) && !/Cena de série/.test(gateText) && !/Sono ruim/.test(gateText) && (await p.locator('[data-act="open-public"]').count()) === 1);
check('Public page (gate): says no login is needed and that the link stops working', /Nenhum login é necessário/.test(gateText) && /deixa de funcionar/.test(gateText));
await p.locator('[data-act="open-public"]').click();
const openText = await p.locator('.pub').textContent();
check('Public page (open): "Abrir resumo" reveals the shared notes and the commitments, nothing else', (await p.locator('.pub__note').count()) === 2 && /Combinados da semana/.test(openText) && !/Culpa no domingo/.test(openText) && /Este link não abre de novo|expira em/.test(openText));
for (const [state, title] of [['expired', 'Este link expirou'], ['consumed', 'Este resumo já foi aberto'], ['revoked', 'Este link foi revogado']]) {
  await cap().locator(`.mini-seg button[data-state="${state}"]`).click();
  const t = await phone().locator('.pub').textContent();
  check(`Public page (${state}): "${title}" and no note text`, t.includes(title) && !/Cena de série/.test(t) && (await phone().locator('.pub__note').count()) === 0);
}
check('Public page: no app chrome (no bottom tabs, no app header) and no link back into the app', (await phone().locator('.bottom-tabs, .app-header').count()) === 0 && (await phone().locator('a[href^="/"]').count()) === 0);

await surface('ajustes');
p = phone();
const cards = p.locator('.card');
check('Ajustes: "Privacidade e dados" is one card and the IA card follows it, separate', (await cards.count()) === 3 && /Privacidade e dados/.test(await cards.nth(0).textContent()) && /Inteligência artificial/.test(await cards.nth(1).textContent()));
check('Ajustes › Privacidade: the 2 active links are listed with their validity and a separated "Revogar" each', (await p.locator('.priv__link').count()) === 2 && /Expira em 25 dez\. 22:41/.test(await p.locator('.priv__link').nth(0).textContent()) && /1 leitura · ainda não aberto/.test(await p.locator('.priv__link').nth(1).textContent()) && (await p.locator('[data-act="set-revoke"]').count()) === 2);
await p.locator('[data-act="set-revoke"]').nth(1).click();
check('Ajustes › Privacidade: revoking asks first', /Revogar este link\?/.test(await p.locator('[role="alertdialog"]').textContent()));
await p.locator('[data-act="set-revoke-confirm"]').click();
check('Ajustes › Privacidade: the revoked link moves below with the "Revogado" badge, one link stays active', (await p.locator('[data-act="set-revoke"]').count()) === 1 && /Revogado em 26 de dez\./.test(await p.locator('.priv__link').nth(1).textContent()));
check('Ajustes › Privacidade: two separate export buttons and the audio notice when audio is kept', (await p.locator('[data-act="export-json"]').count()) === 1 && (await p.locator('[data-act="export-md"]').count()) === 1 && /2 áudios guardados\. Arquivos de áudio não entram no pacote de texto\./.test(await p.locator('.priv__notice').textContent()));
await setTool('tool-audio', false);
check('Ajustes › Privacidade: no audio notice when no audio is kept', (await phone().locator('.priv__notice').count()) === 0);
await setTool('tool-audio', true);
await phone().locator('[data-act="open-transparency"]').click();
p = phone();
const sheet = p.locator('.vs-sheet[role="dialog"]');
check('Transparência: the drawer lists the three processors of the instance', (await sheet.locator('.proc__item').count()) === 3 && /1\. Armazenamento/.test(await sheet.textContent()) && /2\. Transcrição de voz/.test(await sheet.textContent()) && /3\. Inteligência artificial/.test(await sheet.textContent()));
check('Transparência: storage is Local, transcription and AI are Groq with the ZDR badge, each with the official privacy link', /Local · nada sai do servidor/.test(await sheet.locator('.proc__item').nth(0).textContent()) && /Groq API/.test(await sheet.locator('.proc__item').nth(1).textContent()) && /sem retenção \(ZDR\)/.test(await sheet.locator('.proc__item').nth(1).textContent()) && /openai\/gpt-oss-120b/.test(await sheet.locator('.proc__item').nth(2).textContent()));
const hrefs = await sheet.locator('a.proc__link').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
check('Transparência: the two external processors link to Groq\'s privacy policy (official page)', hrefs.length === 2 && hrefs.every((h) => h === 'https://groq.com/privacy-policy/'));
await sheet.locator('[data-act="close-transparency"]').click();
check('Transparência: Fechar closes the drawer and the row button is collapsed again', (await phone().locator('.vs-sheet').count()) === 0 && (await phone().locator('[data-act="open-transparency"]').getAttribute('aria-expanded')) === 'false');
await setTool('tool-local', true);
await phone().locator('[data-act="open-transparency"]').click();
check('Transparência: local providers read "Whisper local" and "Ollama (local)" with the Local badge and no external link', /Whisper local/.test(await phone().locator('.vs-sheet').textContent()) && /Ollama \(local\)/.test(await phone().locator('.vs-sheet').textContent()) && (await phone().locator('.vs-sheet .badge--local').count()) === 3 && (await phone().locator('.vs-sheet a.proc__link').count()) === 0);
await setTool('tool-local', false);
await surface('ajustes');
await phone().locator('[data-act="erase-open"]').click();
p = phone();
const dialog = p.locator('[role="alertdialog"]');
check('Apagar tudo: the dialog lists what goes and what stays, and the destructive button is disabled', /Apagar todos os meus dados\?/.test(await dialog.textContent()) && /Fica: seu login e suas passkeys/.test(await dialog.textContent()) && /Não dá para desfazer/.test(await dialog.textContent()) && (await p.locator('[data-act="erase-confirm"]').isDisabled()));
await p.locator('#erase-input').fill('apagar');
check('Apagar tudo: a lowercase word keeps the button disabled', (await p.locator('[data-act="erase-confirm"]').isDisabled()));
await p.locator('#erase-input').fill('APAGAR');
check('Apagar tudo: typing APAGAR enables "Apagar tudo"', (await p.locator('[data-act="erase-confirm"]').isEnabled()));
await p.locator('[data-act="erase-cancel"]').click();
check('Apagar tudo: Cancelar closes without erasing', (await p.locator('[role="alertdialog"]').count()) === 0 && (await p.locator('[data-act="erase-open"]').count()) === 1);
await p.locator('[data-act="erase-open"]').click();
await p.locator('#erase-input').fill('APAGAR');
await p.locator('[data-act="erase-confirm"]').click();
check('Apagar tudo: confirmed — the card says the data is gone and the login stays, the AI consent is gone, no link stays active', /Dados apagados em 26 de dez\. Sua conta e suas passkeys continuam/.test(await phone().locator('.priv__done').textContent()) && /Revogado em 26 de dez\./.test(await phone().locator('.card').nth(1).textContent()) && (await phone().locator('[data-act="set-revoke"]').count()) === 0);

await browser.close();
server.kill();
const failed = checks.filter((c) => !c.ok);
process.stdout.write(`\nCHECKS: ${checks.length - failed.length}/${checks.length} ok\n`);
for (const c of failed) process.stdout.write(`  ✗ ${c.name}${c.extra ? '  [' + c.extra + ']' : ''}\n`);
process.stdout.write(`PAGE ERRORS: ${errors.length ? '\n  ' + errors.join('\n  ') : 'none'}\n`);
process.exitCode = failed.length || errors.length ? 1 : 0;
