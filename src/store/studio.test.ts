import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudioItem, StudioSummary } from '@/lib/api/studio';
import { resetTauri } from '@/test/tauri';
import { useStudioStore, withSummary } from './studio';
import { runningJobs, useStudioJobs } from './studioJobs';

const initial = useStudioStore.getState();
const initialJobs = useStudioJobs.getState();

const OLD: StudioSummary = {
  id: 'a',
  kind: 'quiz',
  title: 'Old quiz',
  created: '2026-11-01T10:00',
};
const NEW: StudioSummary = { id: 'b', kind: 'plan', title: 'Plan', created: '2026-11-20T10:00' };
const THEORY: StudioItem = {
  id: 'c',
  kind: 'theory',
  title: 'Limits',
  topic: 'Limits',
  created: '2026-11-25T10:00',
  sources: [],
  data: { title: 'Limits', markdown: 'A limit is…' },
  progress: null,
};

type Call = { cmd: string; args: Record<string, unknown> | undefined };

function backend(onGenerate: () => unknown = () => THEORY) {
  const calls: Call[] = [];
  mockIPC((cmd, rawArgs) => {
    const args = rawArgs as Record<string, unknown> | undefined;
    calls.push({ cmd, args });
    if (cmd === 'list_studio') return [OLD, NEW];
    if (cmd === 'load_studio_item') return { ...THEORY, id: args?.itemId };
    if (cmd === 'studio_generate') return onGenerate();
    if (cmd === 'keep_flashcards') return [{ id: 'k1' }, { id: 'k2' }];
    return null;
  });
  return calls;
}

beforeEach(() => {
  useStudioStore.setState(initial, true);
  useStudioJobs.setState(initialJobs, true);
});
afterEach(() => {
  resetTauri();
});

describe('withSummary', () => {
  it('replaces an older copy and keeps the newest first', () => {
    const edited = { ...OLD, title: 'Renamed', created: '2026-11-30T10:00' };
    expect(withSummary([NEW, OLD], edited).map((i) => i.title)).toEqual(['Renamed', 'Plan']);
  });

  it('drops the body of a full item', () => {
    expect(withSummary([], THEORY)).toEqual([
      { id: 'c', kind: 'theory', title: 'Limits', created: '2026-11-25T10:00' },
    ]);
  });
});

describe('studio store', () => {
  it('lists the notebook items newest first', async () => {
    backend();
    await useStudioStore.getState().enter('nb');
    expect(useStudioStore.getState().items.map((i) => i.id)).toEqual(['b', 'a']);
  });

  it('opens the generated item and adds it to the list', async () => {
    const calls = backend();
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().generate('theory', '  Limits ', null);
    const request = calls.find((c) => c.cmd === 'studio_generate')?.args;
    expect(request).toMatchObject({
      notebookId: 'nb',
      kind: 'theory',
      topic: 'Limits',
      count: null,
      sourceIds: null,
    });
    const state = useStudioStore.getState();
    expect(state.item?.id).toBe('c');
    expect(state.items[0]?.id).toBe('c');
  });

  it('sends no topic when the field is blank', async () => {
    const calls = backend();
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().generate('quiz', '  ', 10);
    expect(calls.find((c) => c.cmd === 'studio_generate')?.args).toMatchObject({
      topic: null,
      count: 10,
    });
  });

  it('a stopped run is no error, a failed one waits in the jobs', async () => {
    backend(() => Promise.reject('cancelled'));
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().generate('quiz', '', 5);
    expect(useStudioStore.getState().error).toBeNull();
    expect(useStudioJobs.getState().jobs).toEqual({});

    resetTauri();
    backend(() => Promise.reject('no_model'));
    await useStudioStore.getState().generate('quiz', '', 5);
    expect(Object.values(useStudioJobs.getState().jobs)[0]).toMatchObject({
      status: 'failed',
      error: 'settings.ai.error.no_model',
    });
  });

  it('leaving the notebook does not cancel the run; the item is in the list on return', async () => {
    let finish: (item: StudioItem) => void = () => undefined;
    const calls = backend(() => new Promise((resolve) => (finish = resolve)));
    await useStudioStore.getState().enter('nb');
    const run = useStudioStore.getState().generate('theory', 'Limits', null);
    useStudioStore.getState().leave();
    expect(calls.some((c) => c.cmd === 'cancel_chat')).toBe(false);
    expect(runningJobs(useStudioJobs.getState().jobs)).toHaveLength(1);
    finish(THEORY);
    await run;
    // Nobody is looking: nothing opens, nothing is listed.
    expect(useStudioStore.getState().item).toBeNull();
    expect(useStudioStore.getState().items).toEqual([]);
    await useStudioStore.getState().enter('nb');
    expect(useStudioStore.getState().items.length).toBeGreaterThan(0);
  });

  it('a result for the open notebook lands in its list without opening over another item', async () => {
    let finish: (item: StudioItem) => void = () => undefined;
    backend(() => new Promise((resolve) => (finish = resolve)));
    await useStudioStore.getState().enter('nb');
    const run = useStudioStore.getState().generate('theory', 'Limits', null);
    await useStudioStore.getState().open('a');
    finish(THEORY);
    await run;
    expect(useStudioStore.getState().items.map((i) => i.id)).toContain('c');
    expect(useStudioStore.getState().item?.id).toBe('a');
  });

  it('an item that lands while the list loads is kept', async () => {
    backend();
    const loading = useStudioStore.getState().enter('nb');
    useStudioStore.setState({
      items: [{ id: 'c', kind: 'theory', title: 'Limits', created: '2026-11-25T10:00' }],
    });
    await loading;
    expect(useStudioStore.getState().items.map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('a result for another notebook is not listed here', async () => {
    let finish: (item: StudioItem) => void = () => undefined;
    backend(() => new Promise((resolve) => (finish = resolve)));
    await useStudioStore.getState().enter('one');
    const run = useStudioJobs.getState().start('two', 'theory', 'Limits');
    finish(THEORY);
    await run;
    expect(useStudioStore.getState().items.map((i) => i.id)).toEqual(['b', 'a']);
  });

  it('deleting the open item closes it', async () => {
    backend();
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().open('a');
    expect(useStudioStore.getState().item?.id).toBe('a');
    await useStudioStore.getState().remove('a');
    expect(useStudioStore.getState().item).toBeNull();
    expect(useStudioStore.getState().items.map((i) => i.id)).toEqual(['b']);
  });

  it('saves progress on the open item', async () => {
    const calls = backend();
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().open('a');
    await useStudioStore.getState().saveProgress({ done: ['0.1'] });
    expect(calls.find((c) => c.cmd === 'update_studio_progress')?.args).toEqual({
      notebookId: 'nb',
      itemId: 'a',
      progress: { done: ['0.1'] },
    });
    expect(useStudioStore.getState().item?.progress).toEqual({ done: ['0.1'] });
  });

  it('keeping cards reports how many concepts were added', async () => {
    const calls = backend();
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().open('a');
    expect(await useStudioStore.getState().keep([0, 2])).toBe(2);
    expect(calls.find((c) => c.cmd === 'keep_flashcards')?.args).toEqual({
      notebookId: 'nb',
      itemId: 'a',
      indexes: [0, 2],
    });
    expect(await useStudioStore.getState().keep([])).toBe(0);
  });
});
