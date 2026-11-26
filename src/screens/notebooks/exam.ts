import type { TFunction } from 'i18next';

const DAY_MS = 86_400_000;

/** Whole calendar days from today to a `YYYY-MM-DD` date; negative once it has passed. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.UTC(year, month - 1, day) - today) / DAY_MS);
}

/** "in 12 days", "tomorrow", "today" or "passed". */
export function examText(t: TFunction, date: string, now?: Date): string {
  const days = daysUntil(date, now);
  if (days < 0) return t('notebooks.exam.passed');
  if (days === 0) return t('notebooks.exam.today');
  if (days === 1) return t('notebooks.exam.tomorrow');
  return t('notebooks.exam.in', { count: days });
}
