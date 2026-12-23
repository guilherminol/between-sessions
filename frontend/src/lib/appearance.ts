/**
 * Appearance: Automático / Claro / Escuro (Sketch 006, owner's pick: C · Cacau for dark).
 *
 * The choice is stored on the device and resolved to a `data-appearance` attribute on
 * `<html>`, which `styles/tokens.css` uses to select the light or the dark palette (and the
 * matching `color-scheme`, which also opts the page out of Chrome's forced auto-darkening).
 * `public/theme-init.js` repeats the same resolution before the first paint — as an external
 * classic script, because the CSP is `script-src 'self'` — so a stored choice never flashes.
 */
import { useSyncExternalStore } from 'react';

export type AppearancePreference = 'auto' | 'light' | 'dark';
export type ResolvedAppearance = 'light' | 'dark';

export interface AppearanceState {
  preference: AppearancePreference;
  resolved: ResolvedAppearance;
}

export const APPEARANCE_STORAGE_KEY = 'entre-sessoes:appearance';

/** Status-bar / PWA frame color per theme. `public/theme-init.js` repeats these two values. */
export const THEME_COLOR: Readonly<Record<ResolvedAppearance, string>> = {
  light: '#F7F4EE',
  dark: '#231714',
};

const SYSTEM_QUERY = '(prefers-color-scheme: dark)';
const PREFERENCES: ReadonlyArray<AppearancePreference> = ['auto', 'light', 'dark'];
const THEME_COLOR_ATTR = 'data-appearance-theme';

export function isAppearancePreference(value: unknown): value is AppearancePreference {
  return typeof value === 'string' && (PREFERENCES as ReadonlyArray<string>).includes(value);
}

type Reader = Pick<Storage, 'getItem'> | null;
type Writer = Pick<Storage, 'setItem'> | null;

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // storage blocked (private mode, policy): the choice simply does not persist
  }
}

function safeMql(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  try {
    return window.matchMedia(SYSTEM_QUERY);
  } catch {
    return null;
  }
}

/** Last choice written while storage was unavailable (applies for this visit only). */
let memoryPreference: AppearancePreference | null = null;

/** Stored choice, `auto` when missing or invalid. */
export function readAppearancePreference(storage: Reader = safeStorage()): AppearancePreference {
  if (!storage) return memoryPreference ?? 'auto';
  try {
    const value = storage.getItem(APPEARANCE_STORAGE_KEY);
    return isAppearancePreference(value) ? value : 'auto';
  } catch {
    return memoryPreference ?? 'auto'; // storage blocked: the choice of this visit
  }
}

/** What the OS asks for right now (light when the browser cannot tell). */
export function systemAppearance(mql: MediaQueryList | null = safeMql()): ResolvedAppearance {
  return mql?.matches ? 'dark' : 'light';
}

export function resolveAppearance(
  preference: AppearancePreference,
  system: ResolvedAppearance,
): ResolvedAppearance {
  return preference === 'auto' ? system : preference;
}

/** Value of `<meta name="color-scheme">` for a choice (Samsung Internet reads the meta, not the CSS). */
export function colorSchemeFor(preference: AppearancePreference): string {
  if (preference === 'light') return 'only light';
  if (preference === 'dark') return 'dark';
  return 'light dark';
}

function applyColorSchemeMeta(preference: AppearancePreference, doc: Document): void {
  let meta = doc.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = doc.createElement('meta');
    meta.name = 'color-scheme';
    doc.head.append(meta);
  }
  meta.setAttribute('content', colorSchemeFor(preference));
}

/** Theme-color metas declared in index.html with `data-appearance-theme="light|dark"`. */
function themeColorMetas(doc: Document): HTMLMetaElement[] {
  return Array.from(doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).filter(
    (meta) => meta.hasAttribute(THEME_COLOR_ATTR),
  );
}

/**
 * `data-appearance` on `<html>`, the `color-scheme` meta (per choice) and the two theme-color
 * metas: forced choices point both at the chosen color (no media query), Automático keeps one
 * meta per system appearance.
 */
export function applyAppearance(state: AppearanceState, doc: Document = document): void {
  doc.documentElement.setAttribute('data-appearance', state.resolved);
  applyColorSchemeMeta(state.preference, doc);
  for (const meta of themeColorMetas(doc)) {
    if (state.preference === 'auto') {
      const theme = meta.getAttribute(THEME_COLOR_ATTR);
      meta.setAttribute('content', THEME_COLOR[theme === 'dark' ? 'dark' : 'light']);
      meta.setAttribute('media', theme === 'dark' ? SYSTEM_QUERY : '(prefers-color-scheme: light)');
    } else {
      meta.setAttribute('content', THEME_COLOR[state.resolved]);
      meta.removeAttribute('media');
    }
  }
}

/** Persists the choice (always, including `auto`) and applies it, even if storage is blocked. */
export function writeAppearancePreference(
  preference: AppearancePreference,
  storage: Writer = safeStorage(),
): void {
  memoryPreference = preference;
  if (storage) {
    try {
      storage.setItem(APPEARANCE_STORAGE_KEY, preference);
    } catch {
      /* storage blocked: kept in memory for this visit */
    }
  }
  refreshAppearance(true);
}

let current: AppearanceState | null = null;
/** State subscribers were last told about (the snapshot may sync silently without notifying). */
let notified: AppearanceState | null = null;
/** `${preference}:${resolved}` last written to the DOM, so silent snapshot syncs cannot skip it. */
let applied: string | null = null;
const listeners = new Set<() => void>();
/** The `window.matchMedia` the system listener is bound to (identity never changes in a browser). */
let boundMatchMedia: ((query: string) => MediaQueryList) | null = null;

function computeState(): AppearanceState {
  const preference = readAppearancePreference();
  return { preference, resolved: resolveAppearance(preference, systemAppearance()) };
}

function sameState(a: AppearanceState | null, b: AppearanceState): boolean {
  return a !== null && a.preference === b.preference && a.resolved === b.resolved;
}

/** Recomputes and keeps the snapshot object when nothing changed (stable reference). */
function syncState(): AppearanceState {
  const next = computeState();
  if (current === null || !sameState(current, next)) current = next;
  return current;
}

/** Recomputes; applies when the DOM is stale (or `force`), notifies when the state changed. */
function refreshAppearance(force = false): AppearanceState {
  const state = syncState();
  const key = `${state.preference}:${state.resolved}`;
  if (force || key !== applied) {
    applyAppearance(state);
    applied = key;
  }
  if (!sameState(notified, state)) {
    notified = state;
    for (const listener of listeners) listener();
  }
  return state;
}

/**
 * Current state (stable reference until it changes) — the snapshot for useSyncExternalStore.
 * Reads the sources again, so a change made elsewhere shows up on the next render even without
 * a notification; subscribers are then considered up to date.
 */
export function getAppearanceState(): AppearanceState {
  const state = syncState();
  notified = state;
  return state;
}

export function subscribeAppearance(listener: () => void): () => void {
  listeners.add(listener);
  getAppearanceState();
  ensureWatching();
  return () => {
    listeners.delete(listener);
  };
}

/** Follows the system (while Automático) and changes made in another tab; idempotent. */
function ensureWatching(): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  if (boundMatchMedia === window.matchMedia) return;
  const mql = safeMql();
  if (!mql) return;
  const matchMedia = window.matchMedia;
  mql.addEventListener('change', () => {
    // A listener left behind by a replaced matchMedia (tests do that) stays inert. The stored
    // choice is read directly (not through the snapshot) so the change still notifies React.
    if (boundMatchMedia === matchMedia && readAppearancePreference() === 'auto') {
      refreshAppearance();
    }
  });
  if (!boundMatchMedia) {
    window.addEventListener('storage', (event) => {
      if (event.key === APPEARANCE_STORAGE_KEY || event.key === null) refreshAppearance();
    });
  }
  boundMatchMedia = matchMedia;
}

export function setAppearancePreference(preference: AppearancePreference): void {
  writeAppearancePreference(preference);
}

/**
 * Call once before the first render: applies the stored choice (the init script already set the
 * attribute; this also fixes the theme-color metas) and keeps following the system while the
 * choice is Automático, plus changes made in another tab.
 */
export function startAppearance(): void {
  refreshAppearance(true);
  ensureWatching();
}

/** React binding: `{ preference, resolved, setPreference }`, re-rendered on every change. */
export function useAppearance(): AppearanceState & {
  setPreference: (preference: AppearancePreference) => void;
} {
  const state = useSyncExternalStore(subscribeAppearance, getAppearanceState, getAppearanceState);
  return {
    preference: state.preference,
    resolved: state.resolved,
    setPreference: setAppearancePreference,
  };
}
