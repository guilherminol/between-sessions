import { describe, expect, it } from 'vitest';

import { formatClock, formatPlayback } from './format';

describe('formatPlayback', () => {
  it('writes m:ss for the kept-audio player (0:04, 1:02, 12:05), floors partial seconds', () => {
    expect(formatPlayback(0)).toBe('0:00');
    expect(formatPlayback(4.2)).toBe('0:04');
    expect(formatPlayback(62.9)).toBe('1:02');
    expect(formatPlayback(725)).toBe('12:05');
  });

  it('clamps negatives and NaN to 0:00 (a seek before the metadata, a not- finite value)', () => {
    expect(formatPlayback(-3)).toBe('0:00');
    expect(formatPlayback(Number.NaN)).toBe('0:00');
  });

  it('keeps the recording timer in mm:ss (two different clocks on purpose)', () => {
    expect(formatClock(4000)).toBe('00:04');
    expect(formatPlayback(4)).toBe('0:04');
  });
});
