import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const tokens = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
/** The approved dark palette: Sketch 006, Variante C · Cacau (the source of the dark block). */
const darkCacau = readFileSync(
  resolve(process.cwd(), '..', '.planning/sketches/themes/dark-cacau.css'),
  'utf8',
);

/** The 15 palette tokens of themes/default.css plus the 4 added by Sketch 006 (19 per theme). */
const palette = [
  '--color-bg',
  '--color-surface',
  '--color-surface-subtle',
  '--color-border',
  '--color-card-border',
  '--color-border-strong',
  '--color-text',
  '--color-text-muted',
  '--color-primary',
  '--color-primary-hover',
  '--color-on-primary',
  '--color-primary-soft',
  '--color-primary-text',
  '--color-secondary-soft',
  '--color-secondary-text',
  '--color-success',
  '--color-warning',
  '--color-danger',
  '--color-danger-soft',
];
/** Light values: the approved Castanho / warm paper ones, unchanged, plus the 4 new ones. */
const lightPalette: Readonly<Record<string, string>> = {
  '--color-bg': '#F7F4EE',
  '--color-surface': '#FFFDF9',
  '--color-surface-subtle': '#EFE9DF',
  '--color-border': '#E5DDD0',
  '--color-card-border': '#E5DDD0',
  '--color-border-strong': '#8E8274',
  '--color-text': '#26221E',
  '--color-text-muted': '#6E655B',
  '--color-primary': '#8E5238',
  '--color-primary-hover': '#75422C',
  '--color-on-primary': '#FFFDF9',
  '--color-primary-soft': '#F5EAE4',
  '--color-primary-text': '#7A432C',
  '--color-secondary-soft': '#EAF1EC',
  '--color-secondary-text': '#3F6352',
  '--color-success': '#3F6A58',
  '--color-warning': '#A67532',
  '--color-danger': '#A94B3E',
  '--color-danger-soft': '#F6E6E2',
};
const fonts = ['--font-serif', '--font-sans', '--font-mono'];
const spacing = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6'];
const radii = ['--radius-sm', '--radius-md', '--radius-lg', '--radius-full'];

/** Declarations (`name: value;`) of the first rule with exactly this selector, comments stripped. */
function rule(css: string, selector: string): Map<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  if (!body) throw new Error(`no ${selector} rule`);
  return new Map(
    Array.from(body.matchAll(/([-\w]+)\s*:\s*([^;]+);/g), ([, name, value]) => {
      if (!name || !value) throw new Error('unparsable declaration');
      return [name, value.trim()] as const;
    }),
  );
}

function colorNames(vars: Map<string, string>): string[] {
  return [...vars.keys()].filter((name) => name.startsWith('--color-')).sort();
}

describe('tokens.css', () => {
  const root = rule(tokens, ':root');
  const dark = rule(tokens, ":root[data-appearance='dark']");

  it('declares the 33 variables of the light theme (themes/default.css + Sketch 006)', () => {
    const names = [...palette, '--scrim', ...fonts, ...spacing, ...radii];
    expect(palette).toHaveLength(19);
    expect(names).toHaveLength(33);
    for (const name of names) expect(root.has(name), name).toBe(true);
    expect(spacing.includes('--space-5')).toBe(true);
    expect(root.get('--space-5')).toBe('20px');
  });

  it('keeps the approved Castanho and warm paper values', () => {
    expect(tokens).toMatch(/--color-primary:\s*#8E5238/);
    expect(tokens).toMatch(/--color-bg:\s*#F7F4EE/);
  });

  it('keeps every light palette value and declares the light scrim', () => {
    for (const [name, value] of Object.entries(lightPalette)) {
      expect(root.get(name), name).toBe(value);
    }
    expect(colorNames(root)).toEqual([...palette].sort());
    expect(root.get('--scrim')).toBe('rgb(38 34 30 / 0.38)');
  });

  it('copies the 19 dark color tokens from dark-cacau.css and declares the dark scrim', () => {
    const approved = rule(darkCacau, ':root');
    expect(approved.size).toBe(19);
    for (const [name, value] of approved) {
      expect(name).toMatch(/^--color-/);
      expect(dark.get(name), name).toBe(value);
    }
    expect(colorNames(dark)).toEqual(colorNames(approved));
    expect(dark.get('--scrim')).toBe('rgb(0 0 0 / 0.55)');
  });

  it('gives both themes the same color names and shares typography, spacing and radii', () => {
    expect(colorNames(dark)).toEqual(colorNames(root));
    for (const name of dark.keys()) {
      expect(
        name === '--scrim' || name.startsWith('--color-') || name === 'color-scheme',
        name,
      ).toBe(true);
    }
  });

  it('declares color-scheme per theme (light dark by default, only light opts out of auto-dark)', () => {
    expect(root.get('color-scheme')).toBe('light dark');
    expect(rule(tokens, ":root[data-appearance='light']").get('color-scheme')).toBe('only light');
    expect(dark.get('color-scheme')).toBe('dark');
  });
});
