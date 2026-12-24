import { describe, expect, it } from 'vitest';

import {
  formatAppointmentDate,
  formatDayMonth,
  formatDayMonthLong,
  formatPtBRDate,
  formatRelativeDay,
  toISODate,
} from './datetime';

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

describe('appointment and session dates (Phase 3)', () => {
  it('formatAppointmentDate renders "qui, 7 de janeiro" for a YYYY-MM-DD date', () => {
    const out = formatAppointmentDate('2027-01-07');
    expect(out).toBe('qui, 7 de janeiro');
    expect(out).toMatch(/jan/);
    expect(out.startsWith('qui')).toBe(true);
  });

  it('formatAppointmentDate never shifts a date-only input with the machine time zone', () => {
    expect(formatAppointmentDate('2026-12-31')).toBe('qui, 31 de dezembro');
    expect(formatAppointmentDate('2026-01-01')).toBe('qui, 1 de janeiro');
  });

  it('formatDayMonthLong renders "23 de dezembro" for the session cards', () => {
    expect(formatDayMonthLong('2026-12-23')).toBe('23 de dezembro');
    expect(formatDayMonthLong('2027-01-01')).toBe('1 de janeiro');
  });

  it('formatDayMonthLong keeps the local calendar day of a timestamp with an offset', () => {
    // A session held at 22:42 local time is the 23rd for the patient, whatever the offset says
    const local = new Date(2026, 11, 23, 22, 42);
    expect(formatDayMonthLong(local.toISOString())).toBe('23 de dezembro');
  });

  it('return an empty label for invalid input', () => {
    expect(formatAppointmentDate('not-a-date')).toBe('');
    expect(formatAppointmentDate('2027-13-40')).toBe('');
    expect(formatDayMonthLong('')).toBe('');
  });
});
