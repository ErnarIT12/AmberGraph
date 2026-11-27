import { describe, expect, it } from 'vitest';
import type { Notebook } from '@/lib/api/notebooks';
import { filterNotebooks } from './filter';

const nb = (title: string, goal = ''): Notebook => ({
  id: title,
  title,
  goal,
  exam_date: null,
  sources: [],
  excluded_sources: [],
  preferences: [],
  notes: '',
  path: title,
  created: '2026-11-01T10:00:00Z',
  updated: '2026-11-02T10:00:00Z',
});
const all = [nb('Calculus', 'Pass the exam'), nb('Биология'), nb('History')];

describe('filterNotebooks', () => {
  it('returns everything for a blank query', () => {
    expect(filterNotebooks(all, '  ')).toBe(all);
  });

  it('matches title or goal, ignoring case, in any alphabet', () => {
    expect(filterNotebooks(all, 'calc').map((n) => n.title)).toEqual(['Calculus']);
    expect(filterNotebooks(all, 'EXAM').map((n) => n.title)).toEqual(['Calculus']);
    expect(filterNotebooks(all, 'био').map((n) => n.title)).toEqual(['Биология']);
    expect(filterNotebooks(all, 'zzz')).toEqual([]);
  });
});
