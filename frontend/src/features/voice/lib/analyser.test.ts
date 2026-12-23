import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeAudioContext, FakeMediaStream, resetRecorderMocks } from '@/test/recorder-mocks';

import { WAVE_BARS, attachAnalyser, downsample } from './analyser';

let frames = 0;
let queued: FrameRequestCallback | null = null;

/** Runs one queued animation frame (tests drive frames; the mock never recurses). */
async function runFrame(): Promise<void> {
  const cb = queued;
  queued = null;
  if (cb) cb(0);
  await Promise.resolve();
}

beforeEach(() => {
  frames = 0;
  queued = null;
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    value: (cb: FrameRequestCallback) => {
      frames += 1;
      queued = cb;
      return frames;
    },
  });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    value: () => {
      queued = null;
    },
  });
});

function lastCtx(): FakeAudioContext {
  const ctx = FakeAudioContext.instances[FakeAudioContext.instances.length - 1];
  if (!ctx) throw new Error('no fake AudioContext');
  return ctx;
}

afterEach(() => resetRecorderMocks());

describe('attachAnalyser', () => {
  it('reports 7 levels within [0, 1] per frame', async () => {
    const onLevels = vi.fn();
    const detach = attachAnalyser(new FakeMediaStream() as unknown as MediaStream, onLevels);
    await Promise.resolve(); // resume() settles -> first tick
    await runFrame();
    expect(onLevels).toHaveBeenCalled();
    const levels = onLevels.mock.calls.at(-1)?.[0] as number[];
    expect(levels).toHaveLength(WAVE_BARS);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(0);
      expect(level).toBeLessThanOrEqual(1);
    }
    detach();
  });

  it('reports null once when AudioContext cannot be constructed', async () => {
    const { recorderMocks } = await import('@/test/recorder-mocks');
    recorderMocks.audioContextError = new Error('blocked');
    const onLevels = vi.fn();
    const detach = attachAnalyser(new FakeMediaStream() as unknown as MediaStream, onLevels);
    expect(onLevels).toHaveBeenCalledTimes(1);
    expect(onLevels).toHaveBeenCalledWith(null);
    expect(() => detach()).not.toThrow();
  });

  it('reports null when resume() is rejected', async () => {
    const proto = FakeAudioContext.prototype as unknown as { resume: () => Promise<void> };
    const original = proto.resume;
    proto.resume = () => Promise.reject(new Error('not allowed'));
    try {
      const onLevels = vi.fn();
      attachAnalyser(new FakeMediaStream() as unknown as MediaStream, onLevels);
      await Promise.resolve();
      await Promise.resolve();
      expect(onLevels).toHaveBeenCalledWith(null);
    } finally {
      proto.resume = original;
    }
  });

  it('feeds only the clone, never the recording stream, and detaches cleanly', async () => {
    const clone = new FakeMediaStream();
    const original = new FakeMediaStream();
    original.clone = () => clone;
    const onLevels = vi.fn();
    const detach = attachAnalyser(original.clone() as unknown as MediaStream, onLevels);
    await Promise.resolve();
    await runFrame();
    const ctx = lastCtx();
    expect(ctx.sources).toEqual([clone]);
    expect(ctx.sources).not.toContain(original);
    expect(ctx.analyser.fftSize).toBe(256);
    detach();
    expect(clone.tracks[0]?.stop).toHaveBeenCalled();
    expect(ctx.close).toHaveBeenCalled();
  });

  it('downsample maps the peak deviation around 128 into [0, 1]', () => {
    const flat = new Uint8Array(64).fill(128);
    expect(downsample(flat, 4)).toEqual([0, 0, 0, 0]);
    const max = new Uint8Array(64).fill(0); // |0 - 128| / 128 = 1
    expect(downsample(max, 4)).toEqual([1, 1, 1, 1]);
    const quiet = new Uint8Array(64).fill(192);
    expect(downsample(quiet, 4)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
});
