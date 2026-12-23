#!/usr/bin/env node
// Sketch 006 — WCAG 2.1 contrast check for the three warm dark themes.
// Usage: node contrast-check.mjs            # table (exit 1 when a dark theme pair fails)
//        node contrast-check.mjs --inline     # scoped token blocks to paste into index.html
//        node contrast-check.mjs --markdown  # CONTRAST.md source
//        node contrast-check.mjs --write-themes  # regenerate ../themes/dark-*.css from these tokens
//        node contrast-check.mjs --verify-html   # fail when index.html inline tokens drifted
// Exit code 1 when any required pair fails its threshold.
//
// Thresholds: text pairs use AA 1.4.3 (>= 4.5:1); UI/graphic pairs use AA 1.4.11 (>= 3:1).

export const themes = {
  light: {
    label: 'Claro atual (Sketch 001 D)',
    tokens: {
      'color-bg': '#F7F4EE',
      'color-surface': '#FFFDF9',
      'color-surface-subtle': '#EFE9DF',
      'color-border': '#E5DDD0',
      'color-card-border': '#E5DDD0',
      'color-border-strong': '#8E8274',
      'color-text': '#26221E',
      'color-text-muted': '#6E655B',
      'color-primary': '#8E5238',
      'color-primary-hover': '#75422C',
      'color-on-primary': '#FFFDF9',
      'color-primary-soft': '#F5EAE4',
      'color-primary-text': '#7A432C',
      'color-secondary-soft': '#EAF1EC',
      'color-secondary-text': '#3F6352',
      'color-success': '#3F6A58',
      'color-warning': '#A67532',
      'color-danger': '#A94B3E',
      'color-danger-soft': '#F6E6E2',
    },
  },
  cafe: {
    label: 'Variante A — Café (espresso profundo, superfícies planas)',
    tokens: {
      'color-bg': '#1B1613',
      'color-surface': '#251E1A',
      'color-surface-subtle': '#2F2722',
      'color-border': '#3A302A',
      'color-card-border': '#3A302A',
      'color-border-strong': '#7C6A5B',
      'color-text': '#F3ECE4',
      'color-text-muted': '#B9AC9E',
      'color-primary': '#D08A64',
      'color-primary-hover': '#DD9A74',
      'color-on-primary': '#1B1613',
      'color-primary-soft': '#3D2C23',
      'color-primary-text': '#E9B896',
      'color-secondary-soft': '#283530',
      'color-secondary-text': '#B5D0BF',
      'color-success': '#9BC7A8',
      'color-warning': '#E0AE68',
      'color-danger': '#EF9A8C',
      'color-danger-soft': '#3F2622',
    },
  },
  casca: {
    label: 'Variante B — Casca & Sálvia (grafite quente em camadas)',
    tokens: {
      'color-bg': '#1C1B17',
      'color-surface': '#2A2923',
      'color-surface-subtle': '#36352D',
      'color-border': '#3B3931',
      'color-card-border': 'transparent',
      'color-border-strong': '#7C7866',
      'color-text': '#F1EEE6',
      'color-text-muted': '#B7B2A4',
      'color-primary': '#C9956C',
      'color-primary-hover': '#D6A57E',
      'color-on-primary': '#1C1B17',
      'color-primary-soft': '#3A3026',
      'color-primary-text': '#E5BE9A',
      'color-secondary-soft': '#2B3A33',
      'color-secondary-text': '#BBD3C1',
      'color-success': '#A3C9AE',
      'color-warning': '#DCAE6C',
      'color-danger': '#E89A90',
      'color-danger-soft': '#3F2A27',
    },
  },
  cacau: {
    label: 'Variante C — Cacau (castanho saturado, acento âmbar)',
    tokens: {
      'color-bg': '#231714',
      'color-surface': '#31221C',
      'color-surface-subtle': '#3E2B24',
      'color-border': '#4E382E',
      'color-card-border': '#4E382E',
      'color-border-strong': '#8A6D5A',
      'color-text': '#F5EDE3',
      'color-text-muted': '#C0AE9E',
      'color-primary': '#E3A75B',
      'color-primary-hover': '#EFB66E',
      'color-on-primary': '#231714',
      'color-primary-soft': '#46301F',
      'color-primary-text': '#F0C58C',
      'color-secondary-soft': '#31392C',
      'color-secondary-text': '#C2D2B2',
      'color-success': '#A6C9A0',
      'color-warning': '#E8B96C',
      'color-danger': '#F09C8E',
      'color-danger-soft': '#46261F',
    },
  },
};

// [foreground token, background token, where it is used, kind]
export const pairs = [
  ['color-text', 'color-bg', 'texto sobre o fundo (revisão, composer)', 'text'],
  ['color-text', 'color-surface', 'texto sobre cards e sheet', 'text'],
  ['color-text', 'color-surface-subtle', 'texto sobre pills e campos de fundo sutil', 'text'],
  ['color-text-muted', 'color-bg', 'texto secundário no fundo (botão secundário, data)', 'text'],
  ['color-text-muted', 'color-surface', 'texto secundário em cards (corpo, nota, subtítulo)', 'text'],
  ['color-text-muted', 'color-surface-subtle', '"Salvo no celular", transcrição bruta, timer', 'text'],
  ['color-primary-text', 'color-surface', 'botões de texto, selo, rótulo em maiúsculas', 'text'],
  ['color-primary-text', 'color-primary-soft', 'chips ativos, aba ativa, selo do provedor', 'text'],
  ['color-primary-text', 'color-bg', 'segmento "Aparência" selecionado (fundo bg)', 'text'],
  ['color-secondary-text', 'color-secondary-soft', 'chip "Para levar" e tags de emoção/gatilho', 'text'],
  ['color-secondary-text', 'color-surface', 'aviso positivo (senha alterada)', 'text'],
  ['color-danger', 'color-surface', '"Remover", "Encerrar todas as sessões"', 'text'],
  ['color-danger', 'color-bg', 'botão de perigo sobre o fundo', 'text'],
  ['color-danger', 'color-danger-soft', 'aviso de erro sobre fundo de perigo', 'text'],
  ['color-warning', 'color-surface', 'aviso de atenção (token reservado, não usado no app hoje)', 'text'],
  ['color-success', 'color-surface', 'mensagem de sucesso (token reservado, não usado no app hoje)', 'text'],
  ['color-on-primary', 'color-primary', 'texto do botão primário ("Falar nota", "Salvar na pauta")', 'text'],
  ['color-on-primary', 'color-primary-hover', 'texto do botão primário no hover', 'text'],
  ['color-primary', 'color-surface', 'barras da onda, foco, trilha do switch ligado (componente)', 'ui'],
  ['color-primary', 'color-bg', 'foco e detalhes sobre o fundo (componente)', 'ui'],
  ['color-danger', 'color-surface', 'ponto "gravando" (componente)', 'ui'],
  ['color-border-strong', 'color-surface', 'borda de campos de texto, chips, switch desligado (componente)', 'ui'],
  ['color-border-strong', 'color-bg', 'borda de campos sobre o fundo (componente)', 'ui'],
  ['color-primary-soft', 'color-surface', 'fundo do chip/aba ativa (decorativo; estado lido pelo texto ≥ 4,5:1 + ✓)', 'info'],
  ['color-secondary-soft', 'color-surface', 'fundo do chip "Para levar"/tags (decorativo; texto ≥ 4,5:1)', 'info'],
  ['color-surface', 'color-bg', 'card contra o fundo (camada)', 'layer'],
  ['color-surface-subtle', 'color-surface', 'pill/bruto contra o card (camada)', 'layer'],
  ['color-card-border', 'color-surface', 'contorno decorativo dos cards (transparente na Variante B) (informativo)', 'info'],
];

const hex = (h) => {
  const s = h.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** WCAG 2.1 relative luminance (https://www.w3.org/TR/WCAG21/#dfn-relative-luminance). */
export function luminance(h) {
  const [r, g, b] = hex(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio). */
export function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const threshold = (kind) => (kind === 'text' ? 4.5 : kind === 'ui' ? 3 : 0);

export function run(selected = Object.keys(themes)) {
  const rows = [];
  let failures = 0; // dark themes only (the subject of the sketch)
  let referenceFailures = 0; // the current light theme, kept as-is for comparison
  for (const key of selected) {
    const { label, tokens } = themes[key];
    for (const [fg, bg, where, kind] of pairs) {
      const ratio = contrast(tokens[fg], tokens[bg]);
      const min = threshold(kind);
      const ok = ratio >= min;
      if (!ok && min) {
        if (key === 'light') referenceFailures += 1;
        else failures += 1;
      }
      rows.push({ theme: key, label, fg, bg, where, kind, ratio, min, ok });
    }
  }
  return { rows, failures, referenceFailures };
}

const fmt = (n) => n.toFixed(2).replace('.', ',');

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, '').split('/').pop() ?? '');

const ORDER = [
  'color-bg',
  'color-surface',
  'color-surface-subtle',
  'color-border',
  'color-card-border',
  'color-border-strong',
  'color-text',
  'color-text-muted',
  'color-primary',
  'color-primary-hover',
  'color-on-primary',
  'color-primary-soft',
  'color-primary-text',
  'color-secondary-soft',
  'color-secondary-text',
  'color-success',
  'color-warning',
  'color-danger',
  'color-danger-soft',
];

/** Token block, either `:root { … }` (theme file) or scoped `[data-theme="x"] { … }` (sketch page). */
export function tokenBlock(key, selector = ':root') {
  const { tokens } = themes[key];
  const lines = ORDER.filter((k) => k in tokens).map((k) => `  --${k}: ${tokens[k]};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

/** The three dark themes as standalone theme files (same shape as themes/default.css). */
export function themeFiles() {
  const names = { cafe: 'dark-cafe.css', casca: 'dark-casca-salvia.css', cacau: 'dark-cacau.css' };
  return Object.keys(names).map((key) => ({
    path: names[key],
    content: `/* Sketch 006 — ${themes[key].label}. Validated by ../006-tema-escuro-e-ajustes/contrast-check.mjs (WCAG AA). */\n${tokenBlock(key)}\n`,
  }));
}

if (isMain && process.argv.includes('--write-themes')) {
  const { writeFileSync } = await import('node:fs');
  for (const file of themeFiles()) {
    writeFileSync(new URL('../themes/' + file.path, import.meta.url), file.content);
    process.stdout.write('wrote ../themes/' + file.path + '\n');
  }
}

if (isMain && process.argv.includes('--inline')) {
  process.stdout.write(['light', 'cafe', 'casca', 'cacau'].map((k) => tokenBlock(k, `[data-theme='${k}']`)).join('\n') + '\n');
}

if (isMain && process.argv.includes('--verify-html')) {
  // The sketch page mirrors every dark theme inline (scoped by data-theme); fail when they drift apart.
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  let drift = 0;
  for (const key of ['light', 'cafe', 'casca', 'cacau']) {
    const block = tokenBlock(key, `[data-theme='${key}']`);
    if (!html.includes(block)) {
      drift += 1;
      process.stdout.write(`index.html is missing the inline token block for '${key}'\n`);
    }
  }
  process.stdout.write(drift === 0 ? 'index.html tokens match contrast-check.mjs\n' : drift + ' token block(s) drifted\n');
  process.exitCode = drift === 0 ? 0 : 1;
}

export function toMarkdown(rows, failures, referenceFailures = 0) {
  const out = [];
  out.push('# Contraste WCAG AA — Sketch 006 (temas escuros quentes)');
  out.push('');
  out.push('Gerado por `contrast-check.mjs` (razão de contraste WCAG 2.1). Texto exige ≥ 4,5:1 (1.4.3); componentes e estados ≥ 3:1 (1.4.11); camadas e bordas decorativas são informativas (sem mínimo).');
  out.push('');
  out.push(`Resultado dos **3 temas escuros**: ${failures === 0 ? 'todos os pares obrigatórios passam' : failures + ' par(es) fora do mínimo'}.`);
  out.push('');
  out.push(`Referência **Claro atual** (tokens do app, sem alteração): ${referenceFailures === 0 ? 'todos passam' : referenceFailures + ' par(is) fora do mínimo, ver linha ✗'} (tokens warning/success são reservados e não aparecem no app hoje).`);
  out.push('');
  for (const key of Object.keys(themes)) {
    const { label } = themes[key];
    const sub = rows.filter((r) => r.theme === key);
    out.push(`## ${label}`);
    out.push('');
    out.push('| Par | Onde | Tipo | Mínimo | Razão | |');
    out.push('|---|---|---|---|---|---|');
    for (const r of sub) {
      out.push(
        `| \`${r.fg.replace('color-', '')}\` sobre \`${r.bg.replace('color-', '')}\` | ${r.where} | ${r.kind} | ${r.min ? fmt(r.min) + ':1' : '—'} | ${fmt(r.ratio)}:1 | ${r.ok ? '✓' : r.min ? '✗' : '·'} |`,
      );
    }
    out.push('');
  }
  return out.join('\n');
}

const modeFlag = ['--write-themes', '--verify-html', '--inline'].some((f) => process.argv.includes(f));
if (isMain && !modeFlag) {
  const { rows, failures, referenceFailures } = run();
  if (process.argv.includes('--markdown')) {
    process.stdout.write(toMarkdown(rows, failures, referenceFailures) + '\n');
  } else {
    for (const r of rows) {
      process.stdout.write(
        `${r.theme.padEnd(6)} ${r.fg.replace('color-', '').padEnd(16)} on ${r.bg.replace('color-', '').padEnd(18)} ${fmt(r.ratio).padStart(6)}:1  min ${String(r.min || '—').padEnd(4)} ${r.ok ? 'ok ' : 'FAIL'}  ${r.where}\n`,
      );
    }
    process.stdout.write(`\n${rows.length} pairs, ${failures} dark failure(s), ${referenceFailures} light reference failure(s)\n`);
  }
  // The sketch is validated on the three dark themes; --strict also fails on the untouched light reference.
  process.exitCode = failures === 0 && (referenceFailures === 0 || !process.argv.includes('--strict')) ? 0 : 1;
}
