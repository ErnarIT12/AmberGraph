import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Concept } from '@/lib/api/concepts';
import {
  DEFAULT_SETTINGS,
  inNotebook,
  loadSettings,
  RANGES,
  STORAGE_KEY,
  useGraphSettings,
} from './graphSettings';

const concept = (id: string, ...notes: string[]): Concept => ({
  id,
  title: id,
  aliases: [],
  definition: '',
  requires: [],
  sources: notes.map((note) => ({ note, path: `${note}.md`, quote: '', start: 0, end: 0 })),
  path: `${id}.md`,
});

describe('loadSettings', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to neutral nodes with labels', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.memoryColour).toBe(false);
  });

  it('reads saved values and clamps sliders into range', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        repulsion: 99999,
        linkDistance: -4,
        memoryColour: true,
        notebookId: 'nb-1',
      }),
    );
    const settings = loadSettings();
    expect(settings.repulsion).toBe(RANGES.repulsion.max);
    expect(settings.linkDistance).toBe(RANGES.linkDistance.min);
    expect(settings.memoryColour).toBe(true);
    expect(settings.notebookId).toBe('nb-1');
    expect(settings.labels).toBe(true);
  });

  it('falls back to the defaults when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    vi.restoreAllMocks();
  });

  it('ignores garbage', () => {
    localStorage.setItem(STORAGE_KEY, '{nope');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ repulsion: 'x', labels: 3 }));
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('inNotebook', () => {
  const all = [concept('a', 'n1'), concept('b', 'n2'), concept('c', 'n1', 'n2'), concept('d')];

  it('keeps everything without a notebook', () => {
    expect(inNotebook(all, undefined)).toHaveLength(4);
  });

  it('keeps concepts anchored in an active source of the notebook', () => {
    const ids = (nb: { sources: string[]; excluded_sources: string[] }) =>
      inNotebook(all, nb).map((c) => c.id);
    expect(ids({ sources: ['n1'], excluded_sources: [] })).toEqual(['a', 'c']);
    expect(ids({ sources: ['n1', 'n2'], excluded_sources: ['n2'] })).toEqual(['a', 'c']);
    expect(ids({ sources: ['n1'], excluded_sources: ['n1'] })).toEqual([]);
  });
});

describe('useGraphSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('writes once, after the last change, and not at all without one', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const { result, unmount } = renderHook(() => useGraphSettings());
    vi.advanceTimersByTime(1000);
    expect(set).not.toHaveBeenCalled();
    act(() => result.current.change({ repulsion: 100 }));
    act(() => result.current.change({ repulsion: 120 }));
    expect(set).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(set).toHaveBeenCalledTimes(1);
    expect(loadSettings().repulsion).toBe(120);
    unmount();
    expect(set).toHaveBeenCalledTimes(1);
    set.mockRestore();
  });

  it('flushes a pending change when the screen unmounts', () => {
    const { result, unmount } = renderHook(() => useGraphSettings());
    act(() => result.current.change({ labels: false }));
    unmount();
    expect(loadSettings().labels).toBe(false);
  });
});
