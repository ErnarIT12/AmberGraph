import { describe, expect, it } from 'vitest';
import type { PlanDay } from '@/lib/api/studio';
import { dayState, taskKey, tasksDone, toggleTask } from './plan';

const NOW = new Date(2026, 10, 26, 15, 30);
const DAYS: PlanDay[] = [
  { date: '2026-11-24', focus: 'Limits', tasks: ['Read', 'Practice'] },
  { date: '2026-11-25', focus: 'Derivatives', tasks: ['Read'] },
  { date: '2026-11-26', focus: 'Integrals', tasks: ['Read', 'Practice'] },
  { date: '2026-11-27', focus: 'Review', tasks: [] },
];

describe('plan ticks', () => {
  it('toggles a task on and off without touching the others', () => {
    const once = toggleTask([], taskKey(0, 1));
    expect(once).toEqual(['0.1']);
    expect(toggleTask(once, taskKey(2, 0))).toEqual(['0.1', '2.0']);
    expect(toggleTask(once, taskKey(0, 1))).toEqual([]);
  });

  it('counts the ticks of one day, not of a day with the same task number', () => {
    expect(tasksDone(DAYS[0]!, 0, ['0.0', '1.0', '0.1'])).toBe(2);
    expect(tasksDone(DAYS[1]!, 1, ['0.0', '1.0'])).toBe(1);
  });
});

describe('dayState', () => {
  it('marks today, overdue and upcoming days', () => {
    const state = (i: number, done: string[] = []) => dayState(DAYS[i]!, i, done, NOW);
    expect(state(2)).toBe('today');
    expect(state(0)).toBe('overdue');
    expect(state(3)).toBe('upcoming');
  });

  it('does not call a finished past day overdue', () => {
    expect(dayState(DAYS[0]!, 0, ['0.0', '0.1'], NOW)).toBe('upcoming');
    expect(dayState(DAYS[1]!, 1, [], NOW)).toBe('overdue');
  });
});
