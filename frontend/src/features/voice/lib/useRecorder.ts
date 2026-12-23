import { useCallback, useEffect, useRef, useState } from 'react';

import { pickMimeType } from './mime';
import { RecorderController, type StopReason } from './recorder';
import {
  type RecordingRecord,
  createRecording,
  deleteRecording,
  getRecording,
} from './recordingStore';

export type RecorderState = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';
export type RecorderErrorKind = 'permission' | 'unsupported' | 'generic' | null;

export interface UseRecorderResult {
  state: RecorderState;
  elapsedMs: number;
  levels: number[] | null;
  chunkCount: number;
  mimeType: string | null;
  recordingId: number | null;
  error: RecorderErrorKind;
  lastStopReason: StopReason | null;
  lastFinished: RecordingRecord | null;
  /** True while paused because the tab went hidden (not by the patient): shown as a calm note. */
  autoPaused: boolean;
  start: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => Promise<RecordingRecord | null>;
  cancel: () => Promise<void>;
}

export function classifyRecorderError(err: unknown): Exclude<RecorderErrorKind, null> {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'permission';
    if (err.name === 'NotSupportedError' || err.name === 'NotFoundError') return 'unsupported';
  }
  return 'generic';
}

/** The UI-facing recorder (contract in 02-02-PLAN.md): renders state, never touches the mic itself. */
export function useRecorder(): UseRecorderResult {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [levels, setLevels] = useState<number[] | null>(null);
  const [chunkCount, setChunkCount] = useState(0);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<number | null>(null);
  const [error, setError] = useState<RecorderErrorKind>(null);
  const [lastStopReason, setLastStopReason] = useState<StopReason | null>(null);
  const [lastFinished, setLastFinished] = useState<RecordingRecord | null>(null);
  const [autoPaused, setAutoPaused] = useState(false);
  const controllerRef = useRef<RecorderController | null>(null);
  // Latest state for the visibilitychange listener (installed once, outside the render).
  const stateRef = useRef<RecorderState>('idle');
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const start = useCallback(async () => {
    if (controllerRef.current) return;
    setError(null);
    setLastStopReason(null);
    setLastFinished(null);
    setAutoPaused(false);
    setState('starting');
    const picked = pickMimeType();
    if (!picked) {
      setError('unsupported');
      setState('idle');
      return;
    }
    const row = await createRecording({
      clientId: crypto.randomUUID(),
      occurredAt: new Date().toISOString(),
      mimeType: picked.mimeType,
      extension: picked.extension,
    });
    setRecordingId(row.id ?? null);
    setMimeType(picked.mimeType);
    setChunkCount(0);
    setElapsedMs(0);
    try {
      controllerRef.current = await RecorderController.start({
        recordingId: row.id as number,
        mimeType: picked.mimeType,
        onLevels: (next) => setLevels(next),
        onTick: (ms) => setElapsedMs(ms),
        onChunk: (count) => setChunkCount(count),
        onFinished: (reason) => {
          setLastStopReason(reason);
          void getRecording(row.id as number).then((r) => setLastFinished(r ?? null));
          if (reason !== 'user') setState('idle');
        },
      });
      setState('recording');
    } catch (err) {
      controllerRef.current = null;
      setError(classifyRecorderError(err));
      setState('idle');
      await deleteRecording(row.id as number).catch(() => undefined);
      setRecordingId(null);
    }
  }, []);

  const pause = useCallback(() => {
    controllerRef.current?.pause();
    setAutoPaused(false); // a pause asked by the patient is never reported as automatic
    setState('paused');
  }, []);

  const resume = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    setAutoPaused(false);
    if (controller.resume() === 'resumed') {
      setState('recording');
      return;
    }
    // The microphone track ended while the tab was hidden (OS revoked it): transcribe what
    // was saved, through the same path as an OS kill.
    void controller
      .stop('external')
      .then((finished) => {
        setLastStopReason('external');
        setLastFinished(finished);
        setState('idle');
        setLevels(null);
      })
      .catch(() => setState('idle'));
  }, []);

  const stop = useCallback(async (): Promise<RecordingRecord | null> => {
    const controller = controllerRef.current;
    if (!controller) return lastFinished;
    setState('stopping');
    const finished = await controller.stop('user');
    controllerRef.current = null;
    setLastStopReason('user');
    setLastFinished(finished);
    setState('idle');
    setLevels(null);
    setAutoPaused(false);
    return finished;
  }, [lastFinished]);

  const cancel = useCallback(async () => {
    const controller = controllerRef.current;
    controllerRef.current = null;
    if (controller) await controller.cancel();
    setRecordingId(null);
    setLevels(null);
    setChunkCount(0);
    setElapsedMs(0);
    setAutoPaused(false);
    setState('idle');
  }, []);

  // Leaving the page mid-recording must never leave the microphone open.
  useEffect(
    () => () => {
      void controllerRef.current?.cancel();
      controllerRef.current = null;
    },
    [],
  );

  // Android keeps a hidden tab alive but silences its microphone, so a recording left alone
  // would collect silence until the patient comes back (owner's finding, 2026-12-23). Pause
  // through the safe path (chunk flushed to IndexedDB) and say so calmly on return; a tab the
  // browser really kills is still covered by the recovery banner (interrupted row).
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'hidden' || stateRef.current !== 'recording') return;
      controllerRef.current?.pause({ flush: true });
      setAutoPaused(true);
      setState('paused');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  return {
    state,
    elapsedMs,
    levels,
    chunkCount,
    mimeType,
    recordingId,
    error,
    lastStopReason,
    lastFinished,
    autoPaused,
    start,
    pause,
    resume,
    stop,
    cancel,
  };
}
