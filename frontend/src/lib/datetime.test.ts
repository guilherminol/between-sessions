import { describe, expect, it } from 'vitest';

import { formatDayMonth, formatPtBRDate, formatRelativeDay, toISODate } from './datetime';

describe('datetime', () => {
  it('toISODate returns an ISO 8601 UTC timestamp', () => {
    expect(toISODate(new Date('2026-12-23T15:40:00Z'))).toBe('2026-12-23T15:40:00.000Z');
  });

  it('formatPtBRDate formats weekday, day and month in pt-BR', () => {
    const out = formatPtBRDate(new Date('2026-12-23T12:00:00'));
    expect(out.toLowerCase()).toMatch(/23 de dezembro/);
    expect(out.toLowerCase()).toMatch(/feira/);
  });

  it('formatRelativeDay says Hoje / Ontem / day-month', () => {
    const now = new Date('2026-12-23T12:00:00');
    expect(formatRelativeDay('2026-12-23T08:00:00', now)).toBe('Hoje');
    expect(formatRelativeDay('2026-12-22T23:30:00', now)).toBe('Ontem');
    expect(formatRelativeDay('2026-12-16T10:00:00', now)).toBe(
      formatDayMonth(new Date('2026-12-16T10:00:00')),
    );
    expect(formatRelativeDay('2026-12-16T10:00:00', now)).toMatch(/^16\s+dez$/);
  });

  it('returns an empty label for invalid dates', () => {
    expect(formatRelativeDay('not-a-date')).toBe('');
  });
});
