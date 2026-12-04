import type {
  EntAnswer,
  EntContentView,
  EntItemType,
  EntItemView,
  EntSessionView,
  EntTaskView,
} from '@/lib/api/ent';
import type { Draft } from '@/store/ent';

export interface ExamTask {
  id: string;
  /** Position in the test, from 1; each question of a context block has its own. */
  number: number;
  /** The screen it is on. */
  item: number;
  kind: EntItemType;
  view: EntTaskView;
}

export function listTasks(items: EntItemView[]): ExamTask[] {
  let number = 0;
  return items.flatMap((entry, item) =>
    entry.tasks.map((view) => ({
      id: view.id,
      number: ++number,
      item,
      kind: entry.content.kind,
      view,
    })),
  );
}

export function blankAnswer(kind: EntContentView['kind']): EntAnswer {
  if (kind === 'matching') return { kind, selected: [null, null] };
  if (kind === 'multiple') return { kind, selected: [] };
  return { kind: 'single', selected: null };
}

/** Nothing chosen: such an answer clears the task. */
export function isBlank(answer: EntAnswer): boolean {
  if (answer.kind === 'single') return answer.selected === null;
  if (answer.kind === 'matching') return answer.selected.every((s) => s === null);
  return answer.selected.length === 0;
}

/** Whether the strip and the finish count treat a task as answered: matching needs both rows. */
export function isAnswered(answer: EntAnswer | null): boolean {
  if (!answer) return false;
  if (answer.kind === 'matching') return answer.selected.every((s) => s !== null);
  return !isBlank(answer);
}

/** What the task shows as chosen: the choice the core does not have yet, else the saved one. */
export const shownAnswer = (task: ExamTask, draft: Draft | undefined): EntAnswer =>
  draft?.answer ?? task.view.answer ?? blankAnswer(task.kind);

/** Whether the task counts as answered. A choice waiting for Check does not. */
export function isDone(task: ExamTask, draft: Draft | undefined): boolean {
  if (task.view.reveal) return true;
  return isAnswered(draft && draft.state !== 'local' ? draft.answer : task.view.answer);
}

/** What finishing now would leave: counted for the confirmation. */
export function tally(
  tasks: ExamTask[],
  drafts: Record<string, Draft>,
  flags: Record<string, boolean>,
) {
  const states = Object.values(drafts).map((draft) => draft.state);
  return {
    unanswered: tasks.filter((task) => !isDone(task, drafts[task.id])).length,
    flagged: tasks.filter((task) => flags[task.id] ?? task.view.flagged).length,
    unchecked: states.filter((state) => state === 'local').length,
    unsaved: states.filter((state) => state === 'failed').length,
  };
}

/** The ticked options of a task with one list of them. */
export function chosenOptions(answer: EntAnswer): number[] {
  if (answer.kind === 'multiple') return answer.selected;
  return answer.kind === 'single' && answer.selected !== null ? [answer.selected] : [];
}

export const optionCount = (kind: EntItemType) => (kind === 'multiple' ? 6 : 4);
export const LETTERS = 'ABCDEF';

/** The answer after the student picks `option`; `row` is the matching row it was picked in. */
export function choose(answer: EntAnswer, option: number, row = 0): EntAnswer {
  if (answer.kind === 'single') return { kind: 'single', selected: option };
  if (answer.kind === 'matching') {
    const selected: [number | null, number | null] = [...answer.selected];
    selected[row] = option;
    return { kind: 'matching', selected };
  }
  const selected = answer.selected.includes(option)
    ? answer.selected.filter((s) => s !== option)
    : [...answer.selected, option].sort((a, b) => a - b);
  return { kind: 'multiple', selected };
}

/** The first task of the screen `delta` screens away from the one `at` is on, or null. */
export function neighbour(tasks: ExamTask[], at: string, delta: 1 | -1): string | null {
  const item = tasks.find((task) => task.id === at)?.item;
  if (item === undefined) return null;
  return tasks.find((task) => task.item === item + delta)?.id ?? null;
}

/** Splits screen time evenly between the tasks that were on screen, losing no millisecond. */
export function splitTime(ids: string[], ms: number): [string, number][] {
  const whole = Math.max(0, Math.round(ms));
  const share = Math.floor(whole / Math.max(1, ids.length));
  const rest = whole - share * ids.length;
  return ids.map((id, i) => [id, share + (i < rest ? 1 : 0)]);
}

/** Time left now: to the deadline while it runs, what Rust kept while paused. Null if untimed. */
export function timeLeft(session: EntSessionView, now: number): number | null {
  if (session.deadline !== null) return Math.max(0, session.deadline - now);
  return session.remaining_ms;
}

/** `m:ss`, rounded up so that 0:00 shows only once the time is out. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Minutes left at which the countdown is announced. */
const WARNINGS = [5, 15] as const;

/** The warning passed between two readings of the time left, if any, while there is time left. */
export function warningCrossed(before: number, now: number): 5 | 15 | null {
  if (now <= 0) return null;
  return WARNINGS.find((minutes) => before > minutes * 60_000 && now <= minutes * 60_000) ?? null;
}

export type Shortcut =
  { type: 'step'; delta: 1 | -1 } | { type: 'flag' } | { type: 'digit'; index: number };

interface KeyPress {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** By physical key, so the shortcuts also work on Russian and Kazakh layouts. */
export function shortcutOf(key: KeyPress): Shortcut | null {
  if (key.ctrlKey || key.metaKey || key.shiftKey) return null;
  if (key.altKey) {
    if (key.code === 'ArrowRight' || key.code === 'ArrowDown') return { type: 'step', delta: 1 };
    if (key.code === 'ArrowLeft' || key.code === 'ArrowUp') return { type: 'step', delta: -1 };
    return null;
  }
  if (key.code === 'KeyJ') return { type: 'step', delta: 1 };
  if (key.code === 'KeyK') return { type: 'step', delta: -1 };
  if (key.code === 'KeyF') return { type: 'flag' };
  const digit = /^(?:Digit|Numpad)([1-6])$/.exec(key.code);
  return digit ? { type: 'digit', index: Number(digit[1]) - 1 } : null;
}

/** A field that takes typed text: shortcuts stay out of it. */
export function takesText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !['radio', 'checkbox'].includes(target.type);
  return target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName);
}
