import { describe, expect, it } from 'vitest';
import { madeAttempt } from '@/test/entAttempt';
import {
  badgesOf,
  keyOf,
  percentOf,
  practiceRequest,
  sortTopics,
  startTicks,
  taskRows,
  timeUsed,
  timeUp,
} from './results';

describe('results', () => {
  it('rounds the percent down, so that 100 means every point', () => {
    expect(percentOf(39, 40)).toBe(97);
    expect(percentOf(199, 200)).toBe(99);
    expect(percentOf(40, 40)).toBe(100);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('numbers the tasks in the order of the test, each context question by itself', () => {
    const read = madeAttempt([
      { id: 's' },
      { id: 'q1', block: 'c' },
      { id: 'q2', block: 'c', points: 0 },
      { id: 'm', maximum: 2, points: 1 },
    ]);
    expect(taskRows(read).map((r) => [r.number, r.id, r.item.id, r.stem, r.missed])).toEqual([
      [1, 's', 's', 's', false],
      [2, 'q1', 'c', 'q1', false],
      [3, 'q2', 'c', 'q2', true],
      [4, 'm', 'm', 'm', true],
    ]);
  });

  it('reads the key of every kind of task out of the saved item', () => {
    const rows = taskRows(
      madeAttempt([{ id: 's' }, { id: 'q1', block: 'c' }, { id: 'm', maximum: 2 }]),
    );
    expect(rows.map(keyOf)).toEqual([
      { kind: 'single', selected: 0 },
      { kind: 'single', selected: 0 },
      { kind: 'matching', selected: [0, 1] },
    ]);
  });

  it('ticks only verified mistakes that can be added', () => {
    const read = madeAttempt([
      { id: 'right' },
      { id: 'wrong', points: 0 },
      { id: 'unverified', points: 0, unverified: true },
      { id: 'kept', points: 0, state: 'in_review' },
      { id: 'lost', points: 0, state: 'no_source' },
    ]);
    expect(startTicks(read)).toEqual(['wrong']);
  });

  it('badges a task as skipped, slow, partly right or not verified', () => {
    const rows = taskRows(
      madeAttempt([
        { id: 'a', points: 0, skipped: true },
        { id: 'b', slow: true },
        { id: 'c', maximum: 2, points: 1, unverified: true },
        { id: 'd', maximum: 2, points: 0 },
      ]),
    );
    expect(rows.map(badgesOf)).toEqual([['skipped'], ['slow'], ['partly', 'unverified'], []]);
  });

  it('puts the topics that lost points first, the ones that lost most on top', () => {
    const topic = (name: string, score: number, maximum: number) => ({
      topic: name,
      title: null,
      score,
      maximum,
    });
    const sorted = sortTopics([
      topic('full', 4, 4),
      topic('one', 1, 2),
      topic('also full', 1, 1),
      topic('three', 0, 3),
    ]);
    expect(sorted.weak.map((t) => t.topic)).toEqual(['three', 'one']);
    expect(sorted.solid.map((t) => t.topic)).toEqual(['full', 'also full']);
  });

  it('counts the time of a timed test without its pauses', () => {
    const { attempt } = madeAttempt([{ id: 'a' }], {
      started: 1000,
      finished: 601_000,
      limit_ms: 1_200_000,
      pauses: { count: 1, total_ms: 120_000 },
    });
    expect(timeUsed(attempt)).toBe(480_000);
    expect(timeUp(attempt)).toBe(false);
    expect(timeUp({ ...attempt, limit_ms: 480_000 })).toBe(true);
  });

  // An untimed test can be left open for days: only the time on its tasks was spent on it.
  it('counts the time on the tasks of an untimed test', () => {
    const { attempt } = madeAttempt([{ id: 'a' }, { id: 'b' }], {
      finished: 86_400_000,
      limit_ms: null,
    });
    expect(timeUsed(attempt)).toBe(60_000);
    expect(timeUp(attempt)).toBe(false);
  });

  it('asks to practise the missed items, in their language, at most 60 of them', () => {
    const read = madeAttempt([
      { id: 'a', points: 0 },
      { id: 'b' },
      { id: 'q1', block: 'c', points: 0 },
      { id: 'q2', block: 'c', points: 0 },
    ]);
    expect(practiceRequest(read)).toEqual({ lang: 'ru', test: { mode: 'items', ids: ['a', 'c'] } });
    const long = madeAttempt(
      Array.from({ length: 70 }, (_, i) => ({ id: `t${i}`, points: 0, unverified: i === 69 })),
    );
    const request = practiceRequest(long);
    expect(request.unverified).toBe(true);
    expect(request.test).toMatchObject({ ids: long.results.missed.slice(0, 60) });
  });
});
