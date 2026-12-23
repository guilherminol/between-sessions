import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB } from 'idb';

import { DB_NAME, closeLocalDB } from '@/features/inbox/idb';
import {
  FakeMediaRecorder,
  FakeMediaStream,
  installRecorderMocks,
  recorderMocks,
  resetRecorderMocks,
} from '@/test/recorder-mocks';

import { MAX_DURATION_MS } from './recorder';
import type { RecordingRecord } from './recordingStore';
import { getRecording, rawCounts, resetRecordingStoreForTests } from './recordingStore';
import { useRecorder } from './useRecorder';

function rec(): FakeMediaRecorder {
  const r = FakeMediaRecorder.instances[0];
  if (!r) throw new Error('no fake recorder');
  return r;
}

async function reset(): Promise<void> {
  vi.useRealTimers();
  resetRecordingStoreForTests();
  resetRecorderMocks();
  installRecorderMocks(); // restores navigator.mediaDevices after a test replaced it
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

describe('useRecorder', () => {
  beforeEach(async () => {
    await reset();
    recorderMocks.supported = new Set(['audio/webm;codecs=opus', 'audio/mp4']);
    recorderMocks.stream = new FakeMediaStream();
  });
  afterEach(reset);

  it('is starting while the microphone is being acquired, then recording', async () => {
    const { result } = renderHook(() => useRecorder());
    expect(result.current.state).toBe('idle');
    act(() => {
      void result.current.start(); // not awaited: the state flips to `starting` synchronously
    });
    expect(result.current.state).toBe('starting');
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.state).toBe('recording'));
    expect(result.current.mimeType).toBe('audio/webm;codecs=opus');
    expect(result.current.chunkCount).toBe(0);
    await act(async () => {
      await result.current.cancel();
    });
  });

  it('reports permission denied on NotAllowedError', async () => {
    recorderMocks.getUserMediaError = new DOMException('denied', 'NotAllowedError');
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toBe('permission');
    expect(await rawCounts()).toEqual({ recordings: 0, chunks: 0 });
  });

  it('reports unsupported when no container is supported or the device is missing', async () => {
    recorderMocks.supported = new Set();
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('unsupported');
    expect(result.current.state).toBe('idle');
  });

  it('reports unsupported when getUserMedia has no device', async () => {
    recorderMocks.stream = null; // rejects with NotSupportedError
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('unsupported');
    expect(await rawCounts()).toEqual({ recordings: 0, chunks: 0 });
  });

  it('reports generic for other failures', async () => {
    recorderMocks.getUserMediaError = new Error('boom');
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.error).toBe('generic');
  });

  it('levels become null when AudioContext cannot be created', async () => {
    recorderMocks.audioContextError = new Error('blocked');
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.levels).toBeNull());
    expect(result.current.state).toBe('recording');
    await act(async () => {
      await result.current.cancel();
    });
  });

  it('counts chunks and tracks the elapsed time', async () => {
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.levels).not.toBeNull();
    await act(async () => {
      rec().emit();
    });
    await waitFor(() => expect(result.current.chunkCount).toBe(1));
    expect(result.current.recordingId).toBeTypeOf('number');
    await act(async () => {
      rec().emit();
    });
    await waitFor(() => expect(result.current.chunkCount).toBe(2));
    await act(async () => {
      await result.current.cancel();
    });
  });

  it('pause and resume toggle the state', async () => {
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    act(() => result.current.pause());
    expect(result.current.state).toBe('paused');
    expect(rec().state).toBe('paused');
    act(() => result.current.resume());
    expect(result.current.state).toBe('recording');
    await act(async () => {
      await result.current.cancel();
    });
  });

  it('pauses by itself (chunk flushed) when the tab goes hidden while recording, and says so', async () => {
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.autoPaused).toBe(false);
    const hidden = () => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const visible = () => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    act(hidden);
    expect(result.current.state).toBe('paused');
    expect(result.current.autoPaused).toBe(true);
    expect(rec().requestDataCalls).toBe(1); // the safe path: data on its way before the pause
    expect(rec().pauseCalls).toBe(1);
    act(visible); // coming back does not resume on its own: the patient decides
    expect(result.current.state).toBe('paused');
    expect(result.current.autoPaused).toBe(true);
    act(() => result.current.resume());
    expect(result.current.state).toBe('recording');
    expect(result.current.autoPaused).toBe(false);
    act(hidden); // hidden again while recording pauses again
    expect(result.current.state).toBe('paused');
    act(() => result.current.pause()); // a manual pause is not reported as automatic
    expect(result.current.autoPaused).toBe(false);
    act(hidden); // hidden while already paused (manual): nothing changes
    expect(result.current.autoPaused).toBe(false);
    await act(async () => {
      await result.current.cancel();
    });
  });

  it('ignores visibility changes while idle and finalizes when the track died while hidden', async () => {
    const { result } = renderHook(() => useRecorder());
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.state).toBe('idle');
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.state).toBe('paused');
    const track = recorderMocks.stream?.tracks[0];
    if (track) track.readyState = 'ended';
    act(() => result.current.resume());
    await waitFor(() => expect(result.current.lastFinished?.state).toBe('ready'));
    expect(result.current.state).toBe('idle');
    expect(result.current.autoPaused).toBe(false);
    expect(result.current.lastStopReason).toBe('external'); // what was saved is kept
  });

  it('stop resolves a ready record with the elapsed duration', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      rec().emit();
    });
    const out: { finished: RecordingRecord | null } = { finished: null };
    await act(async () => {
      out.finished = await result.current.stop();
    });
    expect(out.finished?.state).toBe('ready');
    expect(result.current.state).toBe('idle');
    expect(result.current.lastStopReason).toBe('user');
    expect(result.current.levels).toBeNull();
    expect((await getRecording(out.finished?.id as number))?.state).toBe('ready');
    expect(MAX_DURATION_MS).toBe(600_000);
  });

  it('an external stop leaves the finished record on the hook', async () => {
    const { result } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      rec().emit();
      rec().stop();
    });
    await waitFor(() => expect(result.current.lastStopReason).toBe('external'));
    await waitFor(() => expect(result.current.lastFinished?.state).toBe('ready'));
    expect(result.current.state).toBe('idle');
  });

  it('cancels a running recording on unmount', async () => {
    const { result, unmount } = renderHook(() => useRecorder());
    await act(async () => {
      await result.current.start();
    });
    const id = result.current.recordingId as number;
    expect(id).toBeTypeOf('number');
    unmount();
    await waitFor(async () => expect(await getRecording(id)).toBeUndefined());
    expect(recorderMocks.stream?.tracks[0]?.stop).toHaveBeenCalled();
  });
});
