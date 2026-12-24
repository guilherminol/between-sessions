/**
 * AI consent store (Phase 4, D-06, PRV-05): one module-level state shared by every AI surface
 * through `useSyncExternalStore` (the pattern of lib/appearance.ts). It knows whether the
 * patient authorized the AI, shows the ConsentGate on the first AI tap, records the choice on the
 * server and keeps the promise of `ensure()` pending until the user answers.
 *
 * `ensure()` is the only door to an AI feature: it answers `true` at once when consent was
 * given, otherwise it opens the gate (after fetching the status when unknown) and resolves with
 * the answer. Several callers while the gate is open share one answer — never a second gate.
 */
import { useSyncExternalStore } from 'react';

import { getAiStatus, giveAiConsent, revokeAiConsent, type AiStatus } from './api';

export interface AiConsentState {
  /** `GET /api/ai/status`, null until the first successful refresh. */
  status: AiStatus | null;
  /** `status.consent.given`; null while unknown. */
  given: boolean | null;
  gateOpen: boolean;
  /** The consent request failed: the gate stays open with the error copy. */
  error: boolean;
  /** A consent request is in flight (the gate reads `Registrando…`). */
  saving: boolean;
  /** When consent was revoked last (the server's `revoked_at`, or the moment of this session). */
  revokedAt: string | null;
  /** The element focused when the gate opened; the gate returns focus to it. */
  opener: HTMLElement | null;
  /** Resolves true when the AI may run (given, or accepted in the gate), false when declined. */
  ensure(): Promise<boolean>;
  /** `Entendi e autorizo`: POSTs the consent, refreshes, closes the gate. */
  accept(): Promise<void>;
  /** `Agora não` / Escape: closes the gate without any request. */
  decline(): void;
  /** `Revogar consentimento`: DELETEs the consent and refreshes; false when the request failed. */
  revoke(): Promise<boolean>;
  /** Reloads the status; false when the request failed (the previous knowledge stays). */
  refresh(): Promise<boolean>;
}

type Snapshot = Omit<AiConsentState, 'ensure' | 'accept' | 'decline' | 'revoke' | 'refresh'>;

const INITIAL: Snapshot = {
  status: null,
  given: null,
  gateOpen: false,
  error: false,
  saving: false,
  revokedAt: null,
  opener: null,
};

let snapshot: Snapshot = INITIAL;
const listeners = new Set<() => void>();

function set(patch: Partial<Snapshot>): void {
  let changed = false;
  for (const key of Object.keys(patch) as Array<keyof Snapshot>) {
    if (snapshot[key] !== patch[key]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Stable reference until something changes: the snapshot for useSyncExternalStore. */
function getSnapshot(): Snapshot {
  return snapshot;
}

/** Reloads the status; a failure answers false and keeps what was known. */
async function refreshAiConsent(): Promise<boolean> {
  try {
    const status = await getAiStatus();
    const revokedAt =
      status.consent.revoked_at === undefined ? snapshot.revokedAt : status.consent.revoked_at;
    set({ status, given: status.consent.given, revokedAt });
    return true;
  } catch {
    return false;
  }
}

/** Resolvers of every `ensure()` waiting on the open gate. */
let resolvers: Array<(answer: boolean) => void> = [];
/** The answer shared by every caller while the gate is open (null once it settles). */
let gatePromise: Promise<boolean> | null = null;

function openGate(): void {
  const active = typeof document === 'undefined' ? null : document.activeElement;
  set({
    gateOpen: true,
    error: false,
    saving: false,
    opener: active instanceof HTMLElement ? active : null,
  });
}

/** Answers one `ensure()` and frees the door synchronously, before any caller continues. */
function settle(resolve: (answer: boolean) => void, answer: boolean): void {
  gatePromise = null;
  resolve(answer);
}

/** Closes the gate and answers every waiting `ensure()` with the same value. */
function closeGate(answer: boolean): void {
  const waiting = resolvers;
  resolvers = [];
  gatePromise = null;
  set({ gateOpen: false, saving: false, error: false, opener: null });
  for (const resolve of waiting) resolve(answer);
}

/**
 * The door to every AI feature. Given → true at once. Unknown → the status first. Missing → the
 * gate, and the promise stays pending until the user answers. A status fetch that fails answers
 * false without a gate: consent is only asked when the recipient is named (the facts of C1).
 */
function ensureAiConsent(): Promise<boolean> {
  if (snapshot.given === true) return Promise.resolve(true);
  if (gatePromise) return gatePromise;
  let resolveGate!: (answer: boolean) => void;
  const answer = new Promise<boolean>((resolve) => {
    resolveGate = resolve;
  });
  // Set before any state changes, so a caller reacting to the opening gate joins this answer.
  gatePromise = answer;
  void (async () => {
    if (snapshot.given === null) {
      const known = await refreshAiConsent();
      if (!known || snapshot.given === true) {
        settle(resolveGate, snapshot.given === true);
        return;
      }
    }
    resolvers.push(resolveGate);
    openGate();
  })();
  return answer;
}

async function acceptAiConsent(): Promise<void> {
  if (!snapshot.gateOpen || snapshot.saving) return;
  set({ saving: true, error: false });
  try {
    await giveAiConsent();
  } catch {
    // Never authorized before the server says so: the gate stays open with the error copy.
    set({ saving: false, error: true });
    return;
  }
  await refreshAiConsent();
  // The server answered 204: authorized whatever the refresh answered.
  set({ saving: false, given: true, revokedAt: null });
  closeGate(true);
}

function declineAiConsent(): void {
  if (!snapshot.gateOpen || snapshot.saving) return;
  closeGate(false);
}

async function revokeConsent(): Promise<boolean> {
  try {
    await revokeAiConsent();
  } catch {
    return false;
  }
  const revokedAt = new Date().toISOString();
  set({ given: false, revokedAt });
  if (snapshot.gateOpen) closeGate(false);
  await refreshAiConsent();
  return true;
}

/** Back to the initial state (tests and the test-helpers of the features). */
export function resetAiConsentForTests(): void {
  snapshot = INITIAL;
  resolvers = [];
  gatePromise = null;
}

const actions = {
  ensure: ensureAiConsent,
  accept: acceptAiConsent,
  decline: declineAiConsent,
  revoke: revokeConsent,
  refresh: refreshAiConsent,
};

/** The store outside React (the gate's focus return, `runAi`); the actions are the hook's. */
export function getAiConsentState(): AiConsentState {
  return { ...snapshot, ...actions };
}

export {
  acceptAiConsent,
  declineAiConsent,
  ensureAiConsent,
  refreshAiConsent,
  revokeConsent,
  subscribe as subscribeAiConsent,
};

/** React binding: the store re-rendered on every change; the actions never change identity. */
export function useAiConsent(): AiConsentState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { ...state, ...actions };
}
