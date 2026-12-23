// PLT-02 / D-07 guard: no user-facing string literal inside components.
//
// Walks src/features and src/components for .tsx files and fails (exit 1) when it finds
// a JSX text node containing letters or a literal placeholder / aria-label / title / alt
// / label attribute. Allowed: {" "}, numeric text and attributes bound to expressions.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dirs = ['src/features', 'src/components'].map((d) => join(root, d));
const LETTER = /[A-Za-zÀ-ÿ]/;
const ATTR = /\b(placeholder|aria-label|title|alt|label)\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
const CODEHints = /[(){};=]|^\s*(return|import|export|const|let|var|if|else|for|while)\b/;

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (name.endsWith('.tsx')) out.push(path);
  }
  return out;
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

// Removes balanced {...} expressions (string-aware) but keeps the surrounding structure.
function stripExpressions(src) {
  let out = '';
  let i = 0;
  let depth = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    if (quote) {
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (depth === 0 && (c === '"' || c === "'" || c === '`')) {
      quote = c;
      out += c;
      i++;
      continue;
    }
    if (c === '{') {
      depth++;
      i++;
      continue;
    }
    if (c === '}') {
      depth--;
      i++;
      continue;
    }
    if (depth === 0) out += c;
    i++;
  }
  return out;
}

function checkFile(file) {
  const src = stripExpressions(stripComments(readFileSync(file, 'utf8')));
  const problems = [];
  const tagRe = /<\/?[A-Za-z][^<>]*>/g;
  const tags = [];
  let last = 0;
  let m;
  const segments = [];
  while ((m = tagRe.exec(src))) {
    segments.push({ text: src.slice(last, m.index), tag: null });
    tags.push(m[0]);
    segments.push({ text: m[0], tag: true });
    last = m.index + m[0].length;
  }
  segments.push({ text: src.slice(last), tag: null });

  for (const tag of tags) {
    let a;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(tag))) {
      const value = a[2] ?? a[3] ?? a[4] ?? '';
      if (LETTER.test(value)) problems.push(`attribute ${a[1]}="${value}"`);
    }
  }

  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    if (seg.tag) continue;
    const prevIsTag = idx > 0 && segments[idx - 1].tag;
    const nextIsTag = idx + 1 < segments.length && segments[idx + 1].tag;
    if (!prevIsTag || !nextIsTag) continue;
    const text = seg.text;
    if (LETTER.test(text) && !CODEHints.test(text)) {
      problems.push(`text node ${JSON.stringify(text.trim().slice(0, 60))}`);
    }
  }
  return problems;
}

let failed = false;
for (const dir of dirs) {
  for (const file of walk(dir)) {
    const problems = checkFile(file);
    if (problems.length) {
      failed = true;
      console.log(`hard-coded string in ${relative(root, file)}:`);
      for (const p of problems) console.log(`  - ${p}`);
    }
  }
}

if (failed) {
  console.error('check-i18n: user-facing strings must come from src/i18n (D-07).');
  process.exit(1);
}
console.log('check-i18n: ok');
