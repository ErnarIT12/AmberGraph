import type { Notebook } from '@/lib/api/notebooks';

/** Sources the tutor and Studio may use: the notebook's sources minus the excluded ones. */
export function selectedSources(notebook: Notebook): string[] {
  const off = new Set(notebook.excluded_sources);
  return notebook.sources.filter((id) => !off.has(id));
}

/** The notebook has sources, but all of them are switched off. */
export function noneSelected(notebook: Notebook): boolean {
  return notebook.sources.length > 0 && selectedSources(notebook).length === 0;
}

/** The excluded list after switching one source on or off. */
export function toggleExcluded(notebook: Notebook, id: string): string[] {
  const rest = notebook.excluded_sources.filter((s) => s !== id);
  return rest.length === notebook.excluded_sources.length ? [...rest, id] : rest;
}

/** Everything off, unless everything is already off, in which case everything on. */
export function toggleAll(notebook: Notebook): string[] {
  return selectedSources(notebook).length === 0 ? [] : [...notebook.sources];
}
