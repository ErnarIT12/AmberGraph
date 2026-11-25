import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatShortDate, formatToday } from './date';

const date = new Date(2026, 10, 25);

afterEach(() => vi.restoreAllMocks());

describe('formatToday', () => {
  it('capitalises the weekday in every UI language', () => {
    expect(formatToday(date, 'en')).toBe('Wednesday, November 25');
    expect(formatToday(date, 'ru')).toMatch(/^Среда, 25 ноября$/);
    expect(formatToday(date, 'kk')).toBe('25 қараша, сәрсенбі');
  });

  it('falls back to built-in Kazakh names when the engine has no locale data', () => {
    const real = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
      locale?: string | string[],
      options?: Intl.DateTimeFormatOptions,
    ) {
      return locale === 'kk'
        ? new real('en-u-nu-latn', { month: 'numeric' })
        : new real(locale, options);
    } as unknown as typeof Intl.DateTimeFormat);
    expect(formatToday(date, 'kk')).toBe('25 қараша, сәрсенбі');
    expect(formatShortDate(date, 'kk')).toBe('25 қар.');
  });
});

describe('formatShortDate', () => {
  it('uses the locale month names', () => {
    expect(formatShortDate(date, 'en')).toBe('Nov 25');
  });
});
