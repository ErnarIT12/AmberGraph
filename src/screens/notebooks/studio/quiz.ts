/** One question's outcome. `picked` is the chosen option of a multiple-choice question. */
export interface Result {
  correct: boolean;
  picked?: number;
  /** The model's comment on a short answer. */
  feedback?: string;
}

/** A pass through (part of) a quiz. Results are kept per question across passes. */
export interface QuizRun {
  total: number;
  /** Question indexes of this pass, in order. */
  order: number[];
  /** Position in `order`. */
  pos: number;
  results: Readonly<Record<number, Result>>;
}

export const newRun = (total: number): QuizRun => ({
  total,
  order: Array.from({ length: total }, (_, i) => i),
  pos: 0,
  results: {},
});

/** The question being asked, or null once the pass is over. */
export const currentQuestion = (run: QuizRun): number | null => run.order[run.pos] ?? null;

export const isFinished = (run: QuizRun) => run.pos >= run.order.length;

export const record = (run: QuizRun, question: number, result: Result): QuizRun => ({
  ...run,
  results: { ...run.results, [question]: result },
});

export const advance = (run: QuizRun): QuizRun => ({ ...run, pos: run.pos + 1 });

export const score = (run: QuizRun): number =>
  Object.values(run.results).filter((r) => r.correct).length;

/** Questions answered wrongly, in quiz order. */
export const wrong = (run: QuizRun): number[] =>
  Object.entries(run.results)
    .filter(([, r]) => !r.correct)
    .map(([q]) => Number(q))
    .sort((a, b) => a - b);

/** A new pass over the wrong questions only; right answers keep counting towards the score. */
export function retryWrong(run: QuizRun): QuizRun {
  const redo = wrong(run);
  const results = { ...run.results };
  for (const q of redo) delete results[q];
  return { ...run, order: redo, pos: 0, results };
}
