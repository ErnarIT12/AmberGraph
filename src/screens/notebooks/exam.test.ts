import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { daysUntil, examText } from './exam';

const NOON = new Date(2026, 10, 26, 12, 30);

describe('daysUntil', () => {
  it('counts calendar days, ignoring the time of day', () => {
    expect(daysUntil('2026-11-26', NOON)).toBe(0);
    expect(daysUntil('2026-11-27', new Date(2026, 10, 26, 23, 59))).toBe(1);
    expect(daysUntil('2026-12-08', NOON)).toBe(12);
    expect(daysUntil('2026-11-20', NOON)).toBe(-6);
  });

  it('crosses a year end and a leap day', () => {
    expect(daysUntil('2027-01-01', new Date(2026, 11, 30))).toBe(2);
    expect(daysUntil('2028-03-01', new Date(2028, 1, 28))).toBe(2);
  });
});

describe('examText', () => {
  const t = i18n.getFixedT('en');
  it('words today, tomorrow, later and passed dates', () => {
    expect(examText(t, '2026-11-26', NOON)).toBe('today');
    expect(examText(t, '2026-11-27', NOON)).toBe('tomorrow');
    expect(examText(t, '2026-12-08', NOON)).toBe('in 12 days');
    expect(examText(t, '2026-11-20', NOON)).toBe('passed');
  });

  it('uses Russian plural forms', () => {
    const ru = i18n.getFixedT('ru');
    expect(examText(ru, '2026-11-28', NOON)).toBe('через 2 дня');
    expect(examText(ru, '2026-12-01', NOON)).toBe('через 5 дней');
    expect(examText(ru, '2026-12-17', NOON)).toBe('через 21 день');
  });
});
