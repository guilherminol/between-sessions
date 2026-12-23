/**
 * System-appearance mock for unit tests (jsdom has no matchMedia). The returned helper flips
 * the OS preference and dispatches `change` like a browser would. One mock per test file; the
 * stored choice and the `data-appearance` attribute are reset after each test.
 */
import { afterEach, vi } from 'vitest';

import { APPEARANCE_STORAGE_KEY } from '@/lib/appearance';

type Theme = 'light' | 'dark';
type Listener = ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null;

/** MediaQueryList with a writable `matches` (the real one is read-only, the OS owns it). */
type MutableMediaQueryList = Omit<MediaQueryList, 'matches'> & { matches: boolean };

export interface SystemAppearanceMock {
  set(theme: Theme): void;
  mql: MutableMediaQueryList;
}

/** One MediaQueryList per test file: the appearance store binds its system listener once. */
let cached: SystemAppearanceMock | null = null;

/** Installs `window.matchMedia` answering `(prefers-color-scheme: dark)` from the mock. */
export function mockSystemAppearance(initial: Theme): SystemAppearanceMock {
  if (cached) {
    cached.mql.matches = initial === 'dark';
    return cached;
  }
  const listeners: Listener[] = [];
  const fire = (event: Event) => {
    for (const listener of [...listeners]) listener?.call(mql, event as MediaQueryListEvent);
  };
  const mql = {
    matches: initial === 'dark',
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, listener: Listener) => {
      listeners.push(listener);
    },
    removeEventListener: (_type: string, listener: Listener) => {
      const index = listeners.indexOf(listener);
      if (index >= 0) listeners.splice(index, 1);
    },
    addListener: (listener: Listener) => {
      listeners.push(listener);
    },
    removeListener: (listener: Listener) => {
      const index = listeners.indexOf(listener);
      if (index >= 0) listeners.splice(index, 1);
    },
    dispatchEvent: (event: Event) => {
      fire(event);
      return true;
    },
  } as unknown as MutableMediaQueryList;
  // The implementation is the mock's original: vitest's restoreMocks resets to it before each
  // test, so the cached mock keeps answering for the whole file.
  window.matchMedia = vi.fn((query: string) =>
    query.includes('prefers-color-scheme') ? mql : { ...mql, matches: false, media: query },
  );
  cached = {
    mql,
    set(theme: Theme) {
      mql.matches = theme === 'dark';
      fire(new Event('change'));
    },
  };
  return cached;
}

/** Back to Automático with a clean DOM (call from beforeEach in appearance-related suites). */
export function resetAppearance(): void {
  window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
  document.documentElement.removeAttribute('data-appearance');
}

afterEach(() => {
  resetAppearance();
});
