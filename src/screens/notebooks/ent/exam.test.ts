import { describe, expect, it } from 'vitest';
import type { EntItemView, EntSessionView, EntTaskView } from '@/lib/api/ent';
import type { Draft } from '@/store/ent';
import {
  blankAnswer,
  choose,
  formatClock,
  isAnswered,
  isBlank,
  listTasks,
  neighbour,
  shortcutOf,
  shownAnswer,
  splitTime,
  takesText,
  tally,
  timeLeft,
  warningCrossed,
} from './exam';

const task = (id: string, extra: Partial<EntTaskView> = {}): EntTaskView => ({
  id,
  answer: null,
  flagged: false,
  elapsed_ms: 0,
  ...extra,
});
const four: [string, string, string, string] = ['a', 'b', 'c', 'd'];
const item = (id: string, content: EntItemView['content'], tasks: EntTaskView[]): EntItemView => ({
  id,
  topic: '1',
  topic_title: null,
  verified: true,
  content,
  tasks,
});

const ITEMS = [
  item('s', { kind: 'single', stem: 's', options: four }, [task('s')]),
  item(
    'c',
    {
      kind: 'context',
      stimulus: 't',
      questions: [
        { id: 'c1', stem: '1', options: four },
        { id: 'c2', stem: '2', options: four },
      ],
    },
    [task('c1'), task('c2', { flagged: true })],
  ),
  item('m', { kind: 'matching', stem: 'm', left: ['x', 'y'], right: four }, [task('m')]),
];

describe('tasks', () => {
  const tasks = listTasks(ITEMS);

  it('numbers every question and knows its screen', () => {
    expect(tasks.map((t) => [t.id, t.number, t.item, t.kind])).toEqual([
      ['s', 1, 0, 'single'],
      ['c1', 2, 1, 'context'],
      ['c2', 3, 1, 'context'],
      ['m', 4, 2, 'matching'],
    ]);
  });

  it('steps from screen to screen, not from question to question', () => {
    expect(neighbour(tasks, 's', 1)).toBe('c1');
    expect(neighbour(tasks, 'c2', 1)).toBe('m');
    expect(neighbour(tasks, 'm', -1)).toBe('c1');
    expect(neighbour(tasks, 's', -1)).toBeNull();
    expect(neighbour(tasks, 'm', 1)).toBeNull();
    expect(neighbour(tasks, 'gone', 1)).toBeNull();
  });

  it('shows a draft over the saved answer, and a blank without either', () => {
    const [first] = tasks;
    expect(shownAnswer(first, undefined)).toEqual({ kind: 'single', selected: null });
    const draft: Draft = { answer: { kind: 'single', selected: 2 }, state: 'failed', seq: 1 };
    expect(shownAnswer(first, draft)).toBe(draft.answer);
  });

  it('counts what finishing would leave; a practice choice not checked is not an answer', () => {
    const saved = listTasks([
      item('s', ITEMS[0].content, [task('s', { answer: { kind: 'single', selected: 0 } })]),
      ITEMS[1],
      ITEMS[2],
    ]);
    const drafts: Record<string, Draft> = {
      c1: { answer: { kind: 'single', selected: 1 }, state: 'local', seq: 1 },
      c2: { answer: { kind: 'single', selected: 1 }, state: 'failed', seq: 2 },
    };
    expect(tally(saved, drafts, { m: true })).toEqual({
      unanswered: 2,
      flagged: 2,
      unchecked: 1,
      unsaved: 1,
    });
  });
});

describe('answers', () => {
  it('replaces a single choice', () => {
    const first = choose(blankAnswer('single'), 1);
    expect(choose(first, 3)).toEqual({ kind: 'single', selected: 3 });
    expect(choose(blankAnswer('context'), 0)).toEqual({ kind: 'single', selected: 0 });
  });

  it('toggles multiple choices, with no limit, in order', () => {
    let answer = blankAnswer('multiple');
    for (const option of [5, 0, 3, 1]) answer = choose(answer, option);
    expect(answer).toEqual({ kind: 'multiple', selected: [0, 1, 3, 5] });
    expect(choose(answer, 3)).toEqual({ kind: 'multiple', selected: [0, 1, 5] });
  });

  it('counts matching as answered only with both rows', () => {
    const one = choose(blankAnswer('matching'), 2, 1);
    expect(one).toEqual({ kind: 'matching', selected: [null, 2] });
    expect([isBlank(one), isAnswered(one)]).toEqual([false, false]);
    expect(isAnswered(choose(one, 0, 0))).toBe(true);
    expect(isAnswered(blankAnswer('multiple'))).toBe(false);
    expect(isAnswered(null)).toBe(false);
  });
});

describe('time', () => {
  it('splits screen time evenly without losing a millisecond', () => {
    expect(splitTime(['a', 'b', 'c'], 1000)).toEqual([
      ['a', 334],
      ['b', 333],
      ['c', 333],
    ]);
    expect(splitTime(['a'], -5)).toEqual([['a', 0]]);
  });

  it('counts to the deadline, shows what was kept while paused, nothing when untimed', () => {
    const session = (deadline: number | null, remaining_ms: number | null) =>
      ({ deadline, remaining_ms }) as EntSessionView;
    expect(timeLeft(session(5000, null), 1000)).toBe(4000);
    expect(timeLeft(session(5000, null), 9000)).toBe(0);
    expect(timeLeft(session(null, 700), 9000)).toBe(700);
    expect(timeLeft(session(null, null), 9000)).toBeNull();
  });

  it('formats minutes and seconds, reaching 0:00 only when out', () => {
    expect(formatClock(80 * 60_000)).toBe('80:00');
    expect(formatClock(61_001)).toBe('1:02');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
  });

  it('announces 15 and 5 minutes once each', () => {
    expect(warningCrossed(15 * 60_000 + 200, 15 * 60_000)).toBe(15);
    expect(warningCrossed(15 * 60_000, 15 * 60_000 - 200)).toBeNull();
    expect(warningCrossed(5 * 60_000 + 1, 4 * 60_000)).toBe(5);
    // Back after both marks: the nearer one matters.
    expect(warningCrossed(20 * 60_000, 60_000)).toBe(5);
  });
});

describe('keys', () => {
  const press = (code: string, mods: Partial<Record<'alt' | 'ctrl' | 'shift', boolean>> = {}) =>
    shortcutOf({
      code,
      altKey: !!mods.alt,
      ctrlKey: !!mods.ctrl,
      metaKey: false,
      shiftKey: !!mods.shift,
    });

  it('reads physical keys', () => {
    expect(press('KeyJ')).toEqual({ type: 'step', delta: 1 });
    expect(press('KeyK')).toEqual({ type: 'step', delta: -1 });
    expect(press('ArrowLeft', { alt: true })).toEqual({ type: 'step', delta: -1 });
    expect(press('KeyF')).toEqual({ type: 'flag' });
    expect(press('Digit1')).toEqual({ type: 'digit', index: 0 });
    expect(press('Numpad6')).toEqual({ type: 'digit', index: 5 });
  });

  it('leaves arrows, other digits and browser shortcuts alone', () => {
    expect(press('ArrowRight')).toBeNull();
    expect(press('Digit7')).toBeNull();
    expect(press('KeyF', { ctrl: true })).toBeNull();
    expect(press('KeyJ', { shift: true })).toBeNull();
    expect(press('KeyJ', { alt: true })).toBeNull();
  });

  it('stays out of text fields, not out of radios and checkboxes', () => {
    const input = (type: string) => Object.assign(document.createElement('input'), { type });
    expect(takesText(input('text'))).toBe(true);
    expect(takesText(document.createElement('textarea'))).toBe(true);
    expect(takesText(document.createElement('select'))).toBe(true);
    expect(takesText(input('radio'))).toBe(false);
    expect(takesText(input('checkbox'))).toBe(false);
    expect(takesText(document.createElement('button'))).toBe(false);
    expect(takesText(null)).toBe(false);
  });
});
