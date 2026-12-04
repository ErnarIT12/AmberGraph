/** What the results screen reads out of a finished attempt. */
import type {
  EntAnswer,
  EntAttempt,
  EntAttemptDetail,
  EntContextQuestion,
  EntItem,
  EntResults,
  EntScore,
  EntTestRequest,
} from '@/lib/api/ent';
import { alignOf, FENCE, splitRow } from '../parseMarkdown';
import { blankAnswer } from './exam';

/** One task of the attempt, in the order of the test. */
export type TaskRow = EntResults['tasks'][number] & {
  id: string;
  /** Position in the test, from 1. */
  number: number;
  item: EntItem;
  /** The question of a context block the task is; null for a task of its own. */
  question: EntContextQuestion | null;
  stem: string;
  /** What the student chose. */
  answer: EntAnswer;
  missed: boolean;
};

export function taskRows({ attempt, results }: EntAttemptDetail): TaskRow[] {
  const items = new Map(attempt.items.map((entry) => [entry.item.id, entry]));
  return results.tasks.flatMap((line, i) => {
    const entry = items.get(line.item_id);
    if (!entry) return [];
    const { content } = entry.item;
    const question =
      content.kind === 'context'
        ? (content.questions.find((q) => q.id === line.task_id) ?? null)
        : null;
    return {
      ...line,
      id: line.task_id,
      number: i + 1,
      item: entry.item,
      question,
      stem: content.kind === 'context' ? (question?.stem ?? '') : content.stem,
      answer:
        entry.results.find((r) => r.task_id === line.task_id)?.answer ?? blankAnswer(content.kind),
      missed: line.points < line.maximum,
    };
  });
}

export function keyOf({ item, question }: TaskRow): EntAnswer {
  const { content } = item;
  if (content.kind === 'matching') return { kind: 'matching', selected: content.correct };
  if (content.kind === 'multiple') return { kind: 'multiple', selected: content.correct };
  const correct = content.kind === 'single' ? content.correct : (question?.correct ?? null);
  return { kind: 'single', selected: correct };
}

/** Rounded down, so that 100 means every point. */
export const percentOf = (score: number, maximum: number) =>
  maximum > 0 ? Math.floor((score * 100) / maximum) : 0;

export function formatPercent(score: number, maximum: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(
    percentOf(score, maximum) / 100,
  );
}

export type TaskBadge = 'skipped' | 'slow' | 'partly' | 'unverified';

export function badgesOf(row: TaskRow): TaskBadge[] {
  const badges: [TaskBadge, boolean][] = [
    ['skipped', row.skipped],
    ['slow', row.slow],
    ['partly', row.missed && row.points > 0],
    ['unverified', !row.item.verified],
  ];
  return badges.filter(([, shown]) => shown).map(([badge]) => badge);
}

/** The topics that lost points, the ones that lost most on top, and those that lost none. */
export function sortTopics<T extends EntScore>(topics: T[]): { weak: T[]; solid: T[] } {
  const lost = (topic: T) => topic.maximum - topic.score;
  return {
    weak: topics.filter((topic) => lost(topic) > 0).sort((a, b) => lost(b) - lost(a)),
    solid: topics.filter((topic) => lost(topic) === 0),
  };
}

/** The mistakes that start ticked: those that can be added and passed the second check. */
export function startTicks(read: EntAttemptDetail): string[] {
  return taskRows(read)
    .filter((row) => row.missed && row.item.verified && read.review[row.id] === 'can_add')
    .map((row) => row.id);
}

/**
 * The time spent on the test: from start to end without the pauses. An untimed test can be left
 * open for days, so there it is the time its tasks were on screen.
 */
export function timeUsed({ started, finished, pauses, limit_ms, items }: EntAttempt): number {
  if (limit_ms !== null) return Math.max(0, finished - started - pauses.total_ms);
  return items.flatMap((entry) => entry.results).reduce((sum, r) => sum + r.elapsed_ms, 0);
}

/** The deadline ended the test. */
export const timeUp = (attempt: EntAttempt) =>
  attempt.limit_ms !== null && timeUsed(attempt) >= attempt.limit_ms;

/** The most items one practice takes. */
const MAX_PRACTICE = 60;

/** A practice of the items with mistakes, as they were: same language, unchecked ones too. */
export function practiceRequest({ attempt, results }: EntAttemptDetail): EntTestRequest {
  return {
    lang: attempt.items[0]?.item.lang ?? 'ru',
    ...(results.unverified ? { unverified: true } : {}),
    test: { mode: 'items', ids: results.missed.slice(0, MAX_PRACTICE) },
  };
}

const oneLine = (lines: string[]) => lines.join(' ').replace(/\s+/g, ' ').trim();

/**
 * The line a task goes by in the list. A stem may hold a block of code or a table: the words
 * before it say what is asked, else the words after, else the first line of the block.
 * `code` says that the line is code, to be shown as written.
 */
export function stemLine(stem: string): { text: string; code: boolean } {
  const lines = stem.split(/\r\n?|\n/);
  const before: string[] = [];
  const after: string[] = [];
  let block: { text: string; code: boolean } | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const next = lines[i + 1] ?? '';
    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      const code: string[] = [];
      for (i += 1; i < lines.length && !lines[i]?.trimStart().startsWith(fence); i += 1)
        code.push(lines[i] ?? '');
      block ??= { text: code.find((row) => row.trim())?.trim() ?? '', code: true };
    } else if (alignOf(next) && (line.includes('|') || next.includes('|'))) {
      block ??= { text: splitRow(line).join(', '), code: false };
      for (i += 1; lines[i + 1]?.includes('|'); i += 1);
    } else (block ? after : before).push(line);
  }
  const words = oneLine(before) || oneLine(after);
  return words || !block ? { text: words, code: false } : block;
}
