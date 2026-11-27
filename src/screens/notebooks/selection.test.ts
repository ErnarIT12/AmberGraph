import { describe, expect, it } from 'vitest';
import type { Notebook } from '@/lib/api/notebooks';
import { noneSelected, selectedSources, toggleAll, toggleExcluded } from './selection';

const nb = (excluded: string[], sources = ['a', 'b', 'c']): Notebook => ({
  id: 'n',
  title: 'N',
  goal: '',
  exam_date: null,
  sources,
  excluded_sources: excluded,
  preferences: [],
  notes: '',
  path: 'Notebooks/N',
  created: '2026-11-01T10:00:00Z',
  updated: '2026-11-02T10:00:00Z',
});

describe('source selection', () => {
  it('selected sources are those not excluded', () => {
    expect(selectedSources(nb(['b']))).toEqual(['a', 'c']);
  });

  it('noneSelected needs sources that are all off', () => {
    expect(noneSelected(nb(['a', 'b', 'c']))).toBe(true);
    expect(noneSelected(nb(['a']))).toBe(false);
    expect(noneSelected(nb([], []))).toBe(false);
  });

  it('toggles one source in and out', () => {
    expect(toggleExcluded(nb([]), 'b')).toEqual(['b']);
    expect(toggleExcluded(nb(['b', 'c']), 'b')).toEqual(['c']);
  });

  it('the all toggle clears everything, or selects everything when none is selected', () => {
    expect(toggleAll(nb(['a']))).toEqual(['a', 'b', 'c']);
    expect(toggleAll(nb(['a', 'b', 'c']))).toEqual([]);
  });
});
