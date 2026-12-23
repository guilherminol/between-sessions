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
