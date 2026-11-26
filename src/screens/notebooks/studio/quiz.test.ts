import { describe, expect, it } from 'vitest';
import {
  advance,
  currentQuestion,
  isFinished,
  newRun,
  record,
  retryWrong,
  score,
  wrong,
} from './quiz';

/** Answers the whole pass: the questions listed in `right` correctly, the others wrongly. */
function play(run: ReturnType<typeof newRun>, right: number[]) {
  let next = run;
  while (!isFinished(next)) {
    const q = currentQuestion(next) ?? -1;
    next = advance(record(next, q, { correct: right.includes(q) }));
  }
  return next;
}

describe('quiz run', () => {
  it('asks the questions in order and scores them', () => {
    const run = play(newRun(4), [0, 2, 3]);
    expect(isFinished(run)).toBe(true);
    expect(currentQuestion(run)).toBeNull();
    expect(score(run)).toBe(3);
    expect(wrong(run)).toEqual([1]);
  });

  it('retries only the wrong ones and keeps the right ones in the score', () => {
    const first = play(newRun(5), [0, 3]);
    const retry = retryWrong(first);
    expect(retry.order).toEqual([1, 2, 4]);
    expect(retry.pos).toBe(0);
    expect(score(retry)).toBe(2);

    const second = play(retry, [1, 4]);
    expect(score(second)).toBe(4);
    expect(wrong(second)).toEqual([2]);
    expect(retryWrong(second).order).toEqual([2]);
  });

  it('has nothing to retry after a perfect pass', () => {
    const run = play(newRun(3), [0, 1, 2]);
    expect(retryWrong(run).order).toEqual([]);
    expect(isFinished(retryWrong(run))).toBe(true);
  });

  it('keeps the picked option and feedback with the result', () => {
    const run = record(newRun(2), 1, { correct: false, picked: 2, feedback: 'Close.' });
    expect(run.results[1]).toEqual({ correct: false, picked: 2, feedback: 'Close.' });
    expect(wrong(run)).toEqual([1]);
  });
});
