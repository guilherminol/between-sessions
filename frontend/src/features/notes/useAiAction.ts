/**
 * One AI action of the note sheet (Phase 4, plan 04-03): the consent door, the busy state and the
 * outcome every ✦ feature shares. `run()` asks `ensure()` first (the gate opens on a missing
 * consent, D-06), then runs the request through `runAi` and keeps the outcome; `AiActionStatus`
 * (AiActionStatus.tsx) renders the three non-result outcomes the same way everywhere (D-07).
 */
import { useCallback, useRef, useState } from 'react';

import { type AiOutcome } from '@/features/ai/api';
import { getAiConsentState } from '@/features/ai/useAiConsent';

export type AiActionState<T> =
  | { status: 'idle' }
  | { status: 'busy' }
  | { status: 'done'; value: T }
  | { status: 'crisis' }
  | { status: 'refused' }
  | { status: 'error' };

export interface AiAction<T> {
  state: AiActionState<T>;
  /** Consent door → request → outcome. Resolves to the state so a caller may react at once. */
  run: (request: () => Promise<AiOutcome<T>>) => Promise<AiActionState<T>>;
  reset: () => void;
}

/** Shared props of every ✦ feature: the buttons stay off once consent was declined. */
export interface NeedsConsent {
  /** `useAiConsent().given`: null while unknown (a tap asks), false once declined or revoked. */
  given: boolean | null;
}

export function useAiAction<T>(): AiAction<T> {
  const [state, setState] = useState<AiActionState<T>>({ status: 'idle' });
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current += 1; // an answer that lands afterwards is dropped
    setState({ status: 'idle' });
  }, []);

  const run = useCallback(async (request: () => Promise<AiOutcome<T>>) => {
    const current = ++generation.current;
    const given = await getAiConsentState().ensure();
    if (!given || current !== generation.current) return { status: 'idle' } as const;
    setState({ status: 'busy' });
    const outcome = await request();
    // A `consent` answer (the gate was declined, or consent vanished before the retry) shows
    // nothing more: the buttons already carry the Ajustes hint.
    const next: AiActionState<T> = outcome.ok
      ? { status: 'done', value: outcome.value }
      : outcome.reason === 'consent'
        ? { status: 'idle' }
        : { status: outcome.reason };
    if (current === generation.current) setState(next);
    return next;
  }, []);

  return { state, run, reset };
}
