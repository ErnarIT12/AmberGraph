import type {
  EntAttempt,
  EntItem,
  EntMode,
  EntPoints,
  EntResults,
  EntReviewStates,
} from '@/lib/api/ent';

/** One task of a made-up attempt. Context tasks are the questions of one block, in a row. */
export interface MadeTask {
  id: string;
  /** 2 points make it a matching task, 1 a single-choice one. */
  maximum?: 1 | 2;
  points?: EntPoints;
  skipped?: boolean;
  slow?: boolean;
  unverified?: boolean;
  /** Tasks that name the same block become one context item with this id. */
  block?: string;
  state?: EntReviewStates[string];
}

const four: [string, string, string, string] = ['a', 'b', 'c', 'd'];

function item(task: MadeTask, block: MadeTask[]): EntItem {
  const base = {
    schema: 1 as const,
    topic: '1',
    difficulty: 'A' as const,
    lang: 'ru' as const,
    explanation: 'why',
    cites: [],
    verified: !task.unverified,
  };
  if (task.block)
    return {
      ...base,
      id: task.block,
      content: {
        kind: 'context',
        stimulus: 'text',
        questions: block.map((q) => ({
          id: q.id,
          difficulty: 'A',
          explanation: 'why',
          stem: q.id,
          options: four,
          correct: 0,
        })),
      },
    };
  if (task.maximum === 2)
    return {
      ...base,
      id: task.id,
      content: { kind: 'matching', stem: task.id, left: ['l', 'm'], right: four, correct: [0, 1] },
    };
  return {
    ...base,
    id: task.id,
    content: { kind: 'single', stem: task.id, options: four, correct: 0 },
  };
}

/** What `ent_get_attempt` returns for these tasks. A task has full points unless told. */
export function madeAttempt(
  tasks: MadeTask[],
  change: {
    mode?: EntMode;
    limit_ms?: number | null;
    started?: number;
    finished?: number;
    pauses?: { count: number; total_ms: number };
  } = {},
): { attempt: EntAttempt; results: EntResults; review: EntReviewStates } {
  const groups: MadeTask[][] = [];
  for (const task of tasks) {
    const last = groups[groups.length - 1];
    if (task.block && last?.[0].block === task.block) last.push(task);
    else groups.push([task]);
  }
  const lines = groups.flatMap((group) =>
    group.map((task) => {
      const maximum = task.maximum ?? 1;
      return {
        task_id: task.id,
        item_id: task.block ?? task.id,
        points: task.points ?? maximum,
        maximum,
        elapsed_ms: 30_000,
        skipped: task.skipped ?? false,
        slow: task.slow ?? false,
      };
    }),
  );
  const review: EntReviewStates = {};
  for (const line of lines)
    if (line.points < line.maximum)
      review[line.task_id] = tasks.find((t) => t.id === line.task_id)?.state ?? 'can_add';
  const score = lines.reduce((sum, line) => sum + line.points, 0);
  const maximum = lines.reduce((sum, line) => sum + line.maximum, 0);
  return {
    attempt: {
      schema: 1,
      subject: 'mathematics',
      mode: change.mode ?? 'subject_drill',
      started: change.started ?? 0,
      finished: change.finished ?? 600_000,
      items: groups.map((group) => ({
        item: item(group[0], group),
        results: group.map((task) => ({
          task_id: task.id,
          answer:
            task.maximum === 2 && !task.block
              ? { kind: 'matching', selected: [0, 1] }
              : { kind: 'single', selected: task.skipped ? null : 0 },
          points: task.points ?? task.maximum ?? 1,
          elapsed_ms: 30_000,
          flagged: false,
        })),
      })),
      id: null,
      limit_ms: change.limit_ms === undefined ? 1_200_000 : change.limit_ms,
      pauses: change.pauses ?? { count: 0, total_ms: 0 },
    },
    results: {
      score,
      maximum,
      threshold: 5,
      full: false,
      passed: null,
      unverified: tasks.some((t) => t.unverified),
      types: [],
      topics: [],
      tasks: lines,
      missed: [...new Set(lines.filter((l) => l.points < l.maximum).map((l) => l.item_id))],
    },
    review,
  };
}
