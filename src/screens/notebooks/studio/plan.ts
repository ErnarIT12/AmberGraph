import type { PlanDay } from '@/lib/api/studio';
import { daysUntil } from '../exam';

export type DayState = 'today' | 'overdue' | 'upcoming';

/** Tasks are ticked as `"day.task"`, both counted from 0. */
export const taskKey = (day: number, task: number) => `${day}.${task}`;

export const toggleTask = (done: readonly string[], key: string): string[] =>
  done.includes(key) ? done.filter((k) => k !== key) : [...done, key];

export const tasksDone = (day: PlanDay, index: number, done: readonly string[]) =>
  day.tasks.filter((_, task) => done.includes(taskKey(index, task))).length;

/** A past day is overdue only while it still has tasks left. */
export function dayState(
  day: PlanDay,
  index: number,
  done: readonly string[],
  now: Date,
): DayState {
  const days = daysUntil(day.date, now);
  if (days === 0) return 'today';
  const complete = tasksDone(day, index, done) === day.tasks.length;
  return days < 0 && !complete ? 'overdue' : 'upcoming';
}
