const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: string): boolean {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatUTCDateISO(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const ms = parseISODateUTC(dateStr) + days * 86_400_000;
  return formatUTCDateISO(ms);
}

/**
 * Returns (laterDate - earlierDate) in whole days.
 * E.g. diffDaysISO('2026-12-22', '2026-12-20') === 2
 */
export function diffDaysISO(a: string, b: string): number {
  return Math.round((parseISODateUTC(a) - parseISODateUTC(b)) / 86_400_000);
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr || !isValidDateString(dateStr)) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatWeekdayShortDate(dateStr: string | null): string {
  if (!dateStr || !isValidDateString(dateStr)) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function relativeDayLabel(dateStr: string | null, referenceDate: string): string {
  if (!dateStr) return '—';
  const diff = diffDaysISO(dateStr, referenceDate);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1) return `In ${diff}d`;
  return `${Math.abs(diff)}d ago`;
}
