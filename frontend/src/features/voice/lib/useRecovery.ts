import { useCallback, useEffect, useState } from 'react';

import {
  type RecordingRecord,
  getRecording,
  listInterrupted,
  listReady,
  subscribeRecordings,
} from './recordingStore';
import { discardRecording, recover, resultIds, subscribeRecovery } from './recovery';
import type { TranscriptionResponse } from './transcribe';

export interface UseRecoveryResult {
  interrupted: RecordingRecord[];
  ready: RecordingRecord[];
  recovering: boolean;
  recover: (id: number) => Promise<TranscriptionResponse>;
  discard: (id: number) => Promise<void>;
}

async function load(): Promise<[RecordingRecord[], RecordingRecord[]]> {
  const [interrupted, ready] = await Promise.all([listInterrupted(), listReady()]);
  // A recording auto-recovered in the background keeps its transcript until reviewed: offer it.
  const awaitingReview = (await Promise.all(resultIds().map((id) => getRecording(id)))).filter(
    (r): r is RecordingRecord => r !== undefined,
  );
  return [
    interrupted,
    [...ready, ...awaitingReview.filter((r) => !ready.some((x) => x.id === r.id))],
  ];
}

/** UI-facing recovery (contract in 02-02-PLAN.md): lists what is waiting and recovers one at a time. */
export function useRecovery(): UseRecoveryResult {
  const [interrupted, setInterrupted] = useState<RecordingRecord[]>([]);
  const [ready, setReady] = useState<RecordingRecord[]>([]);
  const [recovering, setRecovering] = useState(false);

  // Mirror the stores on mount and after every recording/recovery event (promise callbacks,
  // never a synchronous setState inside the effect body).
  useEffect(() => {
    let active = true;
    const refresh = () =>
      load().then(
        ([i, r]) => {
          if (!active) return;
          setInterrupted(i);
          setReady(r);
        },
        () => undefined,
      );
    void refresh();
    const unsubscribeStore = subscribeRecordings(() => {
      void refresh();
    });
    const unsubscribeRecovery = subscribeRecovery((state) => {
      if (active) setRecovering(state.active.length > 0);
    });
    return () => {
      active = false;
      unsubscribeStore();
      unsubscribeRecovery();
    };
  }, []);

  const onRecover = useCallback((id: number) => recover(id), []);
  const onDiscard = useCallback(async (id: number) => {
    await discardRecording(id);
    const [i, r] = await load();
    setInterrupted(i);
    setReady(r);
  }, []);

  return { interrupted, ready, recovering, recover: onRecover, discard: onDiscard };
}
