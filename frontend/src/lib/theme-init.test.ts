import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * public/theme-init.js runs before the bundle (classic script, CSP `script-src 'self'`), so it
 * is exercised as plain text: evaluated in a sandbox that only has what a <head> script has.
 */
const source = readFileSync(resolve(process.cwd(), 'public/theme-init.js'), 'utf8');
const KEY = 'entre-sessoes:appearance';

function metas(): HTMLMetaElement[] {
  return Array.from(document.querySelectorAll('meta[name="theme-color"]'));
}

let scheme: string | null = null;

function run(stored: string | null, systemDark: boolean, storageBlocked = false): string {
  const attribute = { value: '' };
  const schemeMeta = {
    content: null as string | null,
    setAttribute(name: string, value: string) {
      if (name === 'content') this.content = value;
    },
  };
  scheme = null;
  const metaElements = metas().map((meta) => ({
    content: meta.content,
    media: meta.getAttribute('media'),
    setAttribute(name: string, value: string) {
      if (name === 'content') this.content = value;
      if (name === 'media') this.media = value;
    },
    removeAttribute(name: string) {
      if (name === 'media') this.media = null;
    },
  }));
  runInNewContext(source, {
    window: {
      localStorage: {
        getItem: () => {
          if (storageBlocked) throw new Error('blocked');
          return stored;
        },
      },
      matchMedia: (query: string) => ({ matches: query.includes('dark') && systemDark }),
    },
    document: {
      documentElement: {
        setAttribute: (_name: string, value: string) => (attribute.value = value),
      },
      querySelector: (selector: string) =>
        selector === 'meta[name="color-scheme"]' ? schemeMeta : null,
      querySelectorAll: (selector: string) =>
        selector.includes('data-appearance-theme') ? metaElements : [],
    },
  });
  scheme = schemeMeta.content;
  for (const [index, meta] of metas().entries()) {
    meta.content = metaElements[index]?.content ?? meta.content;
    const media = metaElements[index]?.media;
    if (media === null) meta.removeAttribute('media');
    else if (media) meta.setAttribute('media', media);
  }
  return attribute.value;
}

beforeEach(() => {
  for (const theme of ['light', 'dark'] as const) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.setAttribute('data-appearance-theme', theme);
    meta.content = theme === 'dark' ? '#231714' : '#F7F4EE';
    // HTMLMetaElement has no `media` IDL attribute: set the content attribute, as index.html does.
    meta.setAttribute(
      'media',
      theme === 'dark' ? '(prefers-color-scheme: dark)' : '(prefers-color-scheme: light)',
    );
    document.head.append(meta);
  }
});

afterEach(() => {
  for (const meta of metas()) meta.remove();
});

describe('public/theme-init.js', () => {
  it('is a classic script with no imports, no eval and no inline event handlers', () => {
    expect(source).not.toMatch(/\bimport\b|\brequire\(|\beval\(|new Function\(/);
    expect(source).toMatch(/^\s*\(function \(\) \{/m);
  });

  it('resolves Automático through the system before the first paint', () => {
    expect(run(null, true)).toBe('dark');
    expect(run('auto', true)).toBe('dark');
    expect(run(null, false)).toBe('light');
  });

  it('forces a stored choice regardless of the system and pins both theme-color metas', () => {
    expect(run('light', true)).toBe('light');
    expect(metas().map((m) => m.content)).toEqual(['#F7F4EE', '#F7F4EE']);
    expect(metas().every((m) => !m.hasAttribute('media'))).toBe(true);
    expect(run('dark', false)).toBe('dark');
    expect(metas().map((m) => m.content)).toEqual(['#231714', '#231714']);
  });

  it('keeps the media-scoped metas on Automático and never throws on blocked storage', () => {
    expect(run(null, true)).toBe('dark');
    expect(metas().map((m) => m.getAttribute('media'))).toEqual([
      '(prefers-color-scheme: light)',
      '(prefers-color-scheme: dark)',
    ]);
    expect(run('purple', false)).toBe('light');
    expect(run('dark', false, true)).toBe('light');
  });

  it('pins the color-scheme meta to the stored choice before the first paint', () => {
    expect(run('light', true)).toBe('light');
    expect(scheme).toBe('only light');
    expect(run('dark', false)).toBe('dark');
    expect(scheme).toBe('dark');
    expect(run(null, true)).toBe('dark');
    expect(scheme).toBe('light dark');
    expect(run('auto', false)).toBe('light');
    expect(scheme).toBe('light dark');
    expect(run('purple', false)).toBe('light');
    expect(scheme).toBe('light dark');
    expect(run('dark', false, true)).toBe('light');
    expect(scheme).toBe('light dark');
  });

  it('shares the storage key, theme colors and color-scheme values with src/lib/appearance.ts', async () => {
    const appearance = await import('./appearance');
    expect(source).toContain(appearance.APPEARANCE_STORAGE_KEY);
    expect(source).toContain(appearance.THEME_COLOR.light);
    expect(source).toContain(appearance.THEME_COLOR.dark);
    expect(source).toContain(appearance.colorSchemeFor('light'));
    expect(source).toContain(appearance.colorSchemeFor('dark'));
    expect(source).toContain(appearance.colorSchemeFor('auto'));
    expect(KEY).toBe(appearance.APPEARANCE_STORAGE_KEY);
  });
});
