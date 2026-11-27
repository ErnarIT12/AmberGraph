/** Sample content shown with `?demo=1`. Names live in the locale files under `demo.*`. */
export type DemoKind = 'pdf' | 'md' | 'txt';

export interface DemoSource {
  id: 'deepLearning' | 'linearAlgebra' | 'attention' | 'gradient' | 'statistics' | 'seminar';
  kind: DemoKind;
  addedDaysAgo: number;
  concepts: number;
}

export const DEMO_SOURCES: readonly DemoSource[] = [
  { id: 'deepLearning', kind: 'pdf', addedDaysAgo: 1, concepts: 12 },
  { id: 'linearAlgebra', kind: 'md', addedDaysAgo: 3, concepts: 9 },
  { id: 'attention', kind: 'pdf', addedDaysAgo: 6, concepts: 14 },
  { id: 'gradient', kind: 'md', addedDaysAgo: 12, concepts: 6 },
  { id: 'statistics', kind: 'txt', addedDaysAgo: 19, concepts: 8 },
  { id: 'seminar', kind: 'txt', addedDaysAgo: 34, concepts: 4 },
];
