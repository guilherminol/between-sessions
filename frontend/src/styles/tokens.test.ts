import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const tokens = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

const palette = [
  '--color-bg',
  '--color-surface',
  '--color-surface-subtle',
  '--color-border',
  '--color-text',
  '--color-text-muted',
  '--color-primary',
  '--color-primary-hover',
  '--color-primary-soft',
  '--color-primary-text',
  '--color-secondary-soft',
  '--color-secondary-text',
  '--color-success',
  '--color-warning',
  '--color-danger',
];
const fonts = ['--font-serif', '--font-sans', '--font-mono'];
const spacing = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-6'];
const radii = ['--radius-sm', '--radius-md', '--radius-lg', '--radius-full'];

describe('tokens.css', () => {
  it('declares the 27 variables from themes/default.css', () => {
    const names = [...palette, ...fonts, ...spacing, ...radii];
    expect(names).toHaveLength(27);
    for (const name of names) {
      expect(tokens, name).toMatch(new RegExp(`${name}\\s*:`));
    }
  });

  it('keeps the approved Castanho and warm paper values', () => {
    expect(tokens).toMatch(/--color-primary:\s*#8E5238/);
    expect(tokens).toMatch(/--color-bg:\s*#F7F4EE/);
  });
});
