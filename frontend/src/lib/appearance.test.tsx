import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APPEARANCE_STORAGE_KEY,
  applyAppearance,
  colorSchemeFor,
  getAppearanceState,
  isAppearancePreference,
  readAppearancePreference,
  resolveAppearance,
  setAppearancePreference,
  startAppearance,
  subscribeAppearance,
  systemAppearance,
  useAppearance,
  writeAppearancePreference,
} from './appearance';
import { mockSystemAppearance, resetAppearance } from '@/test/appearance';

function metas(): HTMLMetaElement[] {
  return Array.from(document.querySelectorAll('meta[name="theme-color"]'));
}

function colorSchemeMeta(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]');
}

function installMetas(): void {
  const scheme = document.createElement('meta');
  scheme.name = 'color-scheme';
  scheme.content = 'light dark';
  document.head.append(scheme);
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
}

beforeEach(() => {
  resetAppearance();
  installMetas();
});

afterEach(() => {
  for (const meta of metas()) meta.remove();
  colorSchemeMeta()?.remove();
});

describe('appearance resolution', () => {
  it('reads auto for a missing or invalid stored value', () => {
    expect(readAppearancePreference()).toBe('auto');
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, 'purple');
    expect(readAppearancePreference()).toBe('auto');
    expect(isAppearancePreference('dark')).toBe(true);
    expect(isAppearancePreference('Dark')).toBe(false);
    expect(isAppearancePreference(null)).toBe(false);
  });

  it('reads a stored choice and tolerates blocked storage', () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, 'dark');
    expect(readAppearancePreference()).toBe('dark');
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readAppearancePreference(blocked)).toBe('auto');
    expect(readAppearancePreference(null)).toBe('auto');
  });

  it('resolves auto through the system and the other choices directly', () => {
    expect(resolveAppearance('auto', 'dark')).toBe('dark');
    expect(resolveAppearance('auto', 'light')).toBe('light');
    expect(resolveAppearance('light', 'dark')).toBe('light');
    expect(resolveAppearance('dark', 'light')).toBe('dark');
    expect(systemAppearance({ matches: true } as MediaQueryList)).toBe('dark');
    expect(systemAppearance({ matches: false } as MediaQueryList)).toBe('light');
    expect(systemAppearance(null)).toBe('light');
  });
});

describe('applyAppearance', () => {
  it('sets data-appearance and keeps one media-scoped theme-color meta per system theme on auto', () => {
    applyAppearance({ preference: 'auto', resolved: 'dark' });
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
    const [light, dark] = metas();
    expect(light?.content).toBe('#F7F4EE');
    expect(light?.getAttribute('media')).toBe('(prefers-color-scheme: light)');
    expect(dark?.content).toBe('#231714');
    expect(dark?.getAttribute('media')).toBe('(prefers-color-scheme: dark)');
  });

  it('points every theme-color meta at the forced color without a media query', () => {
    applyAppearance({ preference: 'light', resolved: 'light' });
    expect(document.documentElement).toHaveAttribute('data-appearance', 'light');
    for (const meta of metas()) {
      expect(meta.content).toBe('#F7F4EE');
      expect(meta).not.toHaveAttribute('media');
    }
    applyAppearance({ preference: 'dark', resolved: 'dark' });
    for (const meta of metas()) expect(meta.content).toBe('#231714');
  });

  it('maps each choice to the color-scheme meta value Samsung Internet reads', () => {
    expect(colorSchemeFor('auto')).toBe('light dark');
    expect(colorSchemeFor('light')).toBe('only light');
    expect(colorSchemeFor('dark')).toBe('dark');
  });

  it('keeps the color-scheme meta in step with the choice', () => {
    applyAppearance({ preference: 'light', resolved: 'light' });
    expect(colorSchemeMeta()).toHaveAttribute('content', 'only light');
    applyAppearance({ preference: 'dark', resolved: 'dark' });
    expect(colorSchemeMeta()).toHaveAttribute('content', 'dark');
    applyAppearance({ preference: 'auto', resolved: 'dark' });
    expect(colorSchemeMeta()).toHaveAttribute('content', 'light dark');
  });

  it('creates the color-scheme meta when the page has none', () => {
    colorSchemeMeta()?.remove();
    applyAppearance({ preference: 'dark', resolved: 'dark' });
    expect(colorSchemeMeta()).toHaveAttribute('content', 'dark');
  });

  it('leaves theme-color metas it does not own alone', () => {
    const foreign = document.createElement('meta');
    foreign.name = 'theme-color';
    foreign.content = '#8E5238';
    document.head.append(foreign);
    applyAppearance({ preference: 'dark', resolved: 'dark' });
    expect(foreign.content).toBe('#8E5238');
  });
});

describe('appearance store', () => {
  it('persists the choice (auto included) and applies it', () => {
    // jsdom answers prefers-color-scheme from the color-scheme meta (browsers use the OS only):
    // pin the system so the store is tested, not jsdom's media evaluation
    mockSystemAppearance('light');
    writeAppearancePreference('dark');
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
    expect(getAppearanceState()).toEqual({ preference: 'dark', resolved: 'dark' });
    expect(colorSchemeMeta()).toHaveAttribute('content', 'dark');
    writeAppearancePreference('auto');
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('auto');
    expect(document.documentElement).toHaveAttribute('data-appearance', 'light');
    expect(colorSchemeMeta()).toHaveAttribute('content', 'light dark');
  });

  it('applies the choice for this visit even when storage is blocked', () => {
    mockSystemAppearance('light');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    writeAppearancePreference('dark');
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
    expect(getAppearanceState()).toEqual({ preference: 'dark', resolved: 'dark' });
    vi.restoreAllMocks();
    expect(getAppearanceState()).toEqual({ preference: 'auto', resolved: 'light' });
  });

  it('notifies subscribers only when the state changes and returns a stable snapshot', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAppearance(listener);
    const first = getAppearanceState();
    expect(getAppearanceState()).toBe(first);
    listener.mockClear();
    setAppearancePreference('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    const second = getAppearanceState();
    expect(second).not.toBe(first);
    setAppearancePreference('dark');
    expect(getAppearanceState()).toBe(second);
    unsubscribe();
    setAppearancePreference('light');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('follows the system while Automático and stops once a theme is forced', () => {
    const system = mockSystemAppearance('light');
    startAppearance();
    expect(document.documentElement).toHaveAttribute('data-appearance', 'light');
    system.set('dark');
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
    expect(getAppearanceState()).toEqual({ preference: 'auto', resolved: 'dark' });
    setAppearancePreference('light');
    system.set('light');
    system.set('dark');
    expect(document.documentElement).toHaveAttribute('data-appearance', 'light');
  });

  it('picks up a choice made in another tab', () => {
    startAppearance();
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, 'dark');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
  });
});

function Probe() {
  const { preference, resolved, setPreference } = useAppearance();
  return (
    <button type="button" onClick={() => setPreference('dark')}>
      {preference}:{resolved}
    </button>
  );
}

describe('useAppearance', () => {
  it('re-renders the hook consumer when the choice or the system changes', async () => {
    const system = mockSystemAppearance('light');
    const { unmount } = render(<Probe />);
    expect(screen.getByRole('button')).toHaveTextContent('auto:light');
    act(() => system.set('dark'));
    expect(screen.getByRole('button')).toHaveTextContent('auto:dark');
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('dark:dark');
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('dark');
    unmount();
  });

  it('exposes setPreference without the system being observable', () => {
    mockSystemAppearance('light');
    const { result } = renderHook(() => useAppearance());
    expect(result.current).toEqual({
      preference: 'auto',
      resolved: 'light',
      setPreference: expect.any(Function),
    });
    act(() => result.current.setPreference('light'));
    expect(result.current.preference).toBe('light');
  });
});
