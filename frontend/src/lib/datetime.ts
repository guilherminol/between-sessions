/** ISO timestamps and pt-BR date labels (Intl does the locale work). */

export function toISODate(date: Date): string {
  return date.toISOString();
}

const weekdayMonth = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

/** "terça-feira, 23 de dezembro" for the header. */
export function formatPtBRDate(date: Date): string {
  return weekdayMonth.format(date);
}

function sameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** "22 dez" (short month from Intl, without the trailing dot). */
export function formatDayMonth(date: Date): string {
  const parts = dayMonth.formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = (parts.find((p) => p.type === 'month')?.value ?? '').replace(/\./g, '');
  return `${day} ${month}`.trim();
}

/** Relative label for a note: "Hoje", "Ontem" or "22 dez". */
export function formatRelativeDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  if (sameCalendarDay(date, now)) return 'Hoje';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameCalendarDay(date, yesterday)) return 'Ontem';
  return formatDayMonth(date);
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The civil date of an ISO value as a UTC-midnight instant, so Intl with `timeZone: 'UTC'` never
 * shifts it: a `YYYY-MM-DD` string is read literally (the API contract of the next appointment),
 * while a timestamp keeps the local calendar day of the device (a session held at 22:42 is that
 * day for the patient, whatever the offset says).
 */
function calendarDate(iso: string): Date | null {
  const match = DATE_ONLY.exec(iso);
  if (match) {
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(y, m - 1, d));
    // JS would roll an overflow such as 2027-13-40 into another month: refuse it instead
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
      return null;
    }
    return date;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
}

const appointmentDate = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const dayMonthLong = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** "qui, 7 de janeiro" for the next appointment (short weekday without Intl's trailing dot). */
export function formatAppointmentDate(iso: string): string {
  const date = calendarDate(iso);
  if (!date) return '';
  return appointmentDate.format(date).replace(/^(\S+)\./, '$1');
}

/** "23 de dezembro" for the session cards and the timeline sections. */
export function formatDayMonthLong(iso: string): string {
  const date = calendarDate(iso);
  return date ? dayMonthLong.format(date) : '';
}
