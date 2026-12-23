import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Every feature/component stylesheet must be imported by some module: a CSS file nobody imports
 * ships unstyled without failing any test (voice.css was missing from VoiceSheet until 006).
 */
const src = resolve(process.cwd(), 'src');

function walk(dir: string, filter: (file: string) => boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path, filter);
    return filter(path) ? [path] : [];
  });
}

const stylesheets = walk(src, (f) => f.endsWith('.css') && !f.endsWith('tokens.css'));
const modules = walk(
  src,
  (f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'),
);
const sources = modules.map((file) => ({ file, text: readFileSync(file, 'utf8') }));

describe('stylesheet imports', () => {
  it('imports every feature and component stylesheet from at least one module', () => {
    const orphan = stylesheets.filter(
      (css) =>
        !sources.some(
          ({ text }) =>
            text.includes(`./${relative(join(css, '..'), css)}`) ||
            text.includes(relative(src, css)),
        ),
    );
    expect(orphan.map((f) => relative(src, f))).toEqual([]);
  });

  it('ships the voice sheet stylesheet from its container', () => {
    const sheet = readFileSync(resolve(src, 'features/voice/ui/VoiceSheet.tsx'), 'utf8');
    expect(sheet).toContain("import './voice.css';");
  });
});
