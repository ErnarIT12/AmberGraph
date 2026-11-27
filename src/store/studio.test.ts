import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudioItem, StudioSummary } from '@/lib/api/studio';
import { resetTauri } from '@/test/tauri';
import { useStudioStore, withSummary } from './studio';

const initial = useStudioStore.getState();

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
    expect(state.generating).toBeNull();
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

  it('treats a stopped run as a choice and a failed one as an error', async () => {
    backend(() => Promise.reject('cancelled'));
    await useStudioStore.getState().enter('nb');
    await useStudioStore.getState().generate('quiz', '', 5);
    expect(useStudioStore.getState().error).toBeNull();
    expect(useStudioStore.getState().generating).toBeNull();

    resetTauri();
    backend(() => Promise.reject('no_model'));
    await useStudioStore.getState().generate('quiz', '', 5);
    expect(useStudioStore.getState().error).toBe('settings.ai.error.no_model');
  });

  it('stop cancels the running request', async () => {
    let finish: (item: StudioItem) => void = () => undefined;
    const calls = backend(() => new Promise((resolve) => (finish = resolve)));
    await useStudioStore.getState().enter('nb');
    const run = useStudioStore.getState().generate('quiz', '', 5);
    const requestId = useStudioStore.getState().generating?.requestId;
    expect(requestId).toMatch(/^studio-/);
    useStudioStore.getState().stop();
    await Promise.resolve();
    expect(calls.find((c) => c.cmd === 'cancel_chat')?.args).toEqual({ requestId });
    finish(THEORY);
    await run;
  });

  it('drops a result that arrives after the notebook was left', async () => {
    let finish: (item: StudioItem) => void = () => undefined;
    backend(() => new Promise((resolve) => (finish = resolve)));
    await useStudioStore.getState().enter('nb');
    const run = useStudioStore.getState().generate('theory', 'Limits', null);
    useStudioStore.getState().leave();
    finish(THEORY);
    await run;
    expect(useStudioStore.getState().item).toBeNull();
    expect(useStudioStore.getState().items).toEqual([]);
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
