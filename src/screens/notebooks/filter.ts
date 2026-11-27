import type { Notebook } from '@/lib/api/notebooks';

/** Notebooks whose title or goal contains the query (case-insensitive); all when it is blank. */
export function filterNotebooks(notebooks: Notebook[], query: string): Notebook[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return notebooks;
  return notebooks.filter((n) => `${n.title}\n${n.goal}`.toLocaleLowerCase().includes(needle));
}
