import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedValue } from './useDebouncedValue';

function setup(initial: string, delay = 250) {
  return renderHook(({ value, ms }) => useDebouncedValue(value, ms), {
    initialProps: { value: initial, ms: delay },
  });
}

/** Runs the timers inside act so the setState in the timer callback is flushed. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useDebouncedValue', () => {
  beforeEach(() => {
    // Only timers: React's scheduler and fake-indexeddb use setImmediate and must keep working.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => vi.useRealTimers());

  it('returns the first value at once (nothing is delayed on mount)', () => {
    const { result } = setup('certeza');
    expect(result.current).toBe('certeza');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('emits a changed value only after the delay', async () => {
    const { result, rerender } = setup('cer');
    rerender({ value: 'certeza', ms: 250 });
    expect(result.current).toBe('cer');
    await advance(249);
    expect(result.current).toBe('cer');
    await advance(1);
    expect(result.current).toBe('certeza');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('drops intermediate values: only the last one inside the window is emitted', async () => {
    const { result, rerender } = setup('');
    rerender({ value: 'c', ms: 250 });
    await advance(100);
    rerender({ value: 'ce', ms: 250 });
    await advance(100);
    rerender({ value: 'cer', ms: 250 });
    expect(result.current).toBe('');
    await advance(249);
    expect(result.current).toBe('');
    await advance(1);
    expect(result.current).toBe('cer');
  });

  it('cancels the pending emission when the value comes back to the current one', async () => {
    const { result, rerender } = setup('a');
    rerender({ value: 'b', ms: 250 });
    rerender({ value: 'a', ms: 250 });
    expect(vi.getTimerCount()).toBe(0);
    await advance(500);
    expect(result.current).toBe('a');
  });

  it('does not emit for a value that is unchanged by Object.is', async () => {
    const { result, rerender } = setup('a');
    rerender({ value: 'a', ms: 250 });
    expect(vi.getTimerCount()).toBe(0);
    await advance(500);
    expect(result.current).toBe('a');
  });

  it('honours the delay it is given', async () => {
    const { result, rerender } = setup('a', 100);
    rerender({ value: 'b', ms: 100 });
    await advance(99);
    expect(result.current).toBe('a');
    await advance(1);
    expect(result.current).toBe('b');
  });

  it('clears the pending timer on unmount', async () => {
    const { rerender, unmount } = setup('a');
    rerender({ value: 'b', ms: 250 });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('works with object values (identity based)', async () => {
    const first = { q: '', tag: null };
    const next = { q: 'certeza', tag: null };
    const { result, rerender } = renderHook(({ params }) => useDebouncedValue(params, 250), {
      initialProps: { params: first },
    });
    rerender({ params: next });
    expect(result.current).toBe(first);
    await advance(250);
    expect(result.current).toBe(next);
  });

  it('with isEqual, a fresh object holding the same values does not count as a change', async () => {
    const same = (a: { q: string }, b: { q: string }) => a.q === b.q;
    const first = { q: '' };
    const { result, rerender } = renderHook(({ params }) => useDebouncedValue(params, 250, same), {
      initialProps: { params: first },
    });
    rerender({ params: { q: 'nada' } });
    rerender({ params: { q: '' } }); // typed and erased inside the window
    expect(vi.getTimerCount()).toBe(0);
    await advance(500);
    expect(result.current).toBe(first); // never replaced: the value never really changed
    rerender({ params: { q: 'certeza' } });
    await advance(250);
    expect(result.current).toEqual({ q: 'certeza' });
  });
});
