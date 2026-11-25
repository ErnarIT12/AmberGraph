/** Sample content shown with `?demo=1`. Names live in the locale files under `demo.*`. */
export type DemoKind = 'pdf' | 'md' | 'txt';

export interface DemoSource {
  id: 'deepLearning' | 'linearAlgebra' | 'attention' | 'gradient' | 'statistics' | 'seminar';
  kind: DemoKind;
  addedDaysAgo: number;
  concepts: number;
  /** Concepts learned so far, for "Continue learning". */
  learned: number;
}

export const DEMO_SOURCES: readonly DemoSource[] = [
  { id: 'deepLearning', kind: 'pdf', addedDaysAgo: 1, concepts: 12, learned: 7 },
  { id: 'linearAlgebra', kind: 'md', addedDaysAgo: 3, concepts: 9, learned: 3 },
  { id: 'attention', kind: 'pdf', addedDaysAgo: 6, concepts: 14, learned: 1 },
  { id: 'gradient', kind: 'md', addedDaysAgo: 12, concepts: 6, learned: 6 },
  { id: 'statistics', kind: 'txt', addedDaysAgo: 19, concepts: 8, learned: 2 },
  { id: 'seminar', kind: 'txt', addedDaysAgo: 34, concepts: 4, learned: 0 },
];

/** Concepts to refresh soon, names from `graph.node.*`. Retention is FSRS retrievability. */
export const DEMO_FADING: ReadonlyArray<{ id: string; retention: number }> = [
  { id: 'lr', retention: 0.38 },
  { id: 'backprop', retention: 0.46 },
  { id: 'optimizer', retention: 0.58 },
];

export const DEMO_REVIEW_TOTAL = 12;
