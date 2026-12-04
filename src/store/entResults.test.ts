import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntReviewStates } from '@/lib/api/ent';
import { madeAttempt, type MadeTask } from '@/test/entAttempt';
import { resetTauri } from '@/test/tauri';
import { useEntResults } from './entResults';
import { useSessionStore } from './session';

const initial = useEntResults.getState();

const TASKS: MadeTask[] = [
  { id: 'right' },
  { id: 'wrong', points: 0 },
  { id: 'other', points: 0 },
  { id: 'unverified', points: 0, unverified: true },
];

type Args = Record<string, unknown>;

/** A core with one attempt per notebook; `states` is what the vault says now. */
function backend() {
  const read = madeAttempt(TASKS);
  const states: EntReviewStates = { ...read.review };
  const calls: [string, Args][] = [];
  const hooks: Record<string, (args: Args) => unknown> = {};
  mockIPC((cmd, raw) => {
    const args = (raw ?? {}) as Args;
    calls.push([cmd, args]);
    if (hooks[cmd]) return hooks[cmd](args);
    if (cmd === 'ent_get_attempt') return structuredClone({ ...read, review: states });
    if (cmd === 'ent_add_to_review') {
      for (const id of args.taskIds as string[]) states[id] = 'in_review';
      return { ...states };
    }
    // The Review tile counts the concepts again after cards were added.
    return [];
  });
  return {
    states,
    hooks,
    sent: (cmd: string) => calls.filter(([c]) => c === cmd).map(([, a]) => a),
  };
}

const store = () => useEntResults.getState();
const view = (id = 'nb') => store().views[id];

async function opened(id = 'nb', attempt = 1) {
  store().open(id, attempt);
  await store().read(id);
}

beforeEach(() => {
  useEntResults.setState(initial, true);
});
afterEach(resetTauri);

describe('results store', () => {
  it('starts an attempt on its mistakes, with the verified ones ticked', async () => {
    backend();
    await opened();
    expect(view()).toMatchObject({
      attempt: 1,
      filter: 'mistakes',
      open: [],
      ticks: ['wrong', 'other'],
      scroll: 0,
      focus: null,
      added: null,
    });
    expect(view().data?.results.score).toBe(1);
  });

  it('keeps everything the student set on the way back from the reader', async () => {
    const core = backend();
    await opened();
    store().setFilter('nb', 'all');
    store().toggleOpen('nb', 'wrong');
    store().toggleTick('nb', 'wrong');
    store().toggleTick('nb', 'unverified');
    store().remember('nb', { scroll: 240, focus: { task: 'wrong', kind: 'cite', n: 1 } });
    // The screen mounts again: opening the same attempt changes nothing, reading it keeps all.
    await opened();
    expect(view()).toMatchObject({
      filter: 'all',
      open: ['wrong'],
      ticks: ['other', 'unverified'],
      scroll: 240,
      focus: { task: 'wrong', kind: 'cite', n: 1 },
    });
    expect(core.sent('ent_get_attempt')).toHaveLength(2);
  });

  it('drops the ticks that new states no longer allow, and keeps the rest', async () => {
    const core = backend();
    await opened();
    store().toggleTick('nb', 'unverified');
    core.states.wrong = 'in_review';
    core.states.unverified = 'no_source';
    await store().read('nb');
    expect(view().ticks).toEqual(['other']);
    expect(view().data?.review).toMatchObject({ wrong: 'in_review', unverified: 'no_source' });
  });

  it('starts fresh after it was left, and for another attempt', async () => {
    backend();
    await opened();
    store().setFilter('nb', 'all');
    store().toggleTick('nb', 'wrong');
    store().close('nb');
    expect(view()).toBeUndefined();
    await opened();
    expect(view()).toMatchObject({ filter: 'mistakes', ticks: ['wrong', 'other'] });
    store().toggleOpen('nb', 'wrong');
    store().open('nb', 2);
    expect(view()).toMatchObject({ attempt: 2, open: [], data: null });
  });

  it('adds the ticked mistakes once, and says how many', async () => {
    const core = backend();
    await opened();
    const first = store().add('nb');
    // A second press while the first is on its way does nothing.
    const second = store().add('nb');
    expect(view().adding).toBe(true);
    await Promise.all([first, second]);
    expect(core.sent('ent_add_to_review')).toMatchObject([
      { notebookId: 'nb', attempt: 1, taskIds: ['wrong', 'other'] },
    ]);
    expect(view()).toMatchObject({ adding: false, added: 2, ticks: [], addError: null });
    expect(view().data?.review).toMatchObject({ wrong: 'in_review', other: 'in_review' });
    await store().add('nb');
    expect(core.sent('ent_add_to_review')).toHaveLength(1);
  });

  it('keeps the ticks of a failed addition, with the reason, and can try again', async () => {
    const core = backend();
    core.hooks.ent_add_to_review = () => Promise.reject('io');
    await opened();
    await store().add('nb');
    expect(view()).toMatchObject({
      adding: false,
      added: null,
      addError: 'library.error.io',
      ticks: ['wrong', 'other'],
    });
    delete core.hooks.ent_add_to_review;
    await store().add('nb');
    expect(view()).toMatchObject({ added: 2, addError: null });
  });

  /** Holds every addition back until `answer(i)` lets the i-th one through. */
  function held(core: ReturnType<typeof backend>) {
    const waiting: (() => void)[] = [];
    core.hooks.ent_add_to_review = (args) =>
      new Promise((resolve) => {
        waiting.push(() => {
          for (const id of args.taskIds as string[]) core.states[id] = 'in_review';
          resolve({ ...core.states });
        });
      });
    return (i: number) => waiting[i]?.();
  }

  it('leaves another attempt alone when an addition ends late, and still counts the cards', async () => {
    const core = backend();
    const answer = held(core);
    const refresh = vi.fn(async () => undefined);
    useSessionStore.setState({ refresh });
    await opened('nb', 1);
    const late = store().add('nb');
    await opened('nb', 2);
    const next = store().add('nb');
    answer(0);
    await late;
    expect(view()).toMatchObject({ attempt: 2, adding: true, added: null });
    expect(refresh).toHaveBeenCalledTimes(1);
    answer(1);
    await next;
    expect(view()).toMatchObject({ adding: false, added: 2 });
  });

  it('does not take the answer of an earlier addition after the same attempt was reopened', async () => {
    const core = backend();
    const answer = held(core);
    const refresh = vi.fn(async () => undefined);
    useSessionStore.setState({ refresh });
    await opened();
    const late = store().add('nb');
    store().close('nb');
    await opened();
    const next = store().add('nb');
    answer(0);
    await late;
    expect(view()).toMatchObject({ adding: true, added: null, ticks: ['wrong', 'other'] });
    answer(1);
    await next;
    expect(view()).toMatchObject({ adding: false, added: 2 });
    // Cards written for results that are gone are counted too.
    store().close('nb');
    core.states.wrong = 'can_add';
    await opened();
    const gone = store().add('nb');
    store().close('nb');
    answer(2);
    await gone;
    expect(view()).toBeUndefined();
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('drops the reason of a failed addition when nothing is left to add', async () => {
    const core = backend();
    core.hooks.ent_add_to_review = () => Promise.reject('io');
    await opened();
    await store().add('nb');
    await store().read('nb');
    expect(view().addError).toBe('library.error.io');
    core.states.wrong = 'in_review';
    core.states.other = 'in_review';
    await store().read('nb');
    expect(view()).toMatchObject({ ticks: [], addError: null });
  });

  it('is not undone by a read that started before an addition ended', async () => {
    const core = backend();
    await opened();
    const stale = madeAttempt(TASKS);
    let answer = (): void => undefined;
    core.hooks.ent_get_attempt = () =>
      new Promise((resolve) => {
        answer = () => resolve(stale);
      });
    const late = store().read('nb');
    await store().add('nb');
    answer();
    await late;
    expect(view().data?.review.wrong).toBe('in_review');
    expect(view().ticks).toEqual([]);
  });

  it('keeps the reason of a failed read until a read works', async () => {
    const core = backend();
    core.hooks.ent_get_attempt = () => Promise.reject('io');
    await opened();
    expect(view()).toMatchObject({ data: null, error: 'library.error.io' });
    delete core.hooks.ent_get_attempt;
    await store().read('nb');
    expect(view().error).toBeNull();
    expect(view().data).not.toBeNull();
  });

  it('drops what arrives after the results were left', async () => {
    const core = backend();
    let answer = (): void => undefined;
    core.hooks.ent_get_attempt = () =>
      new Promise((resolve) => {
        answer = () => resolve(madeAttempt(TASKS));
      });
    store().open('nb', 1);
    const late = store().read('nb');
    store().close('nb');
    answer();
    await late;
    expect(view()).toBeUndefined();
  });

  it('keeps two notebooks apart', async () => {
    const core = backend();
    await opened('nb', 1);
    await opened('other', 7);
    store().setFilter('nb', 'all');
    store().toggleTick('nb', 'wrong');
    store().toggleOpen('nb', 'other');
    expect(view('other')).toMatchObject({
      attempt: 7,
      filter: 'mistakes',
      open: [],
      ticks: ['wrong', 'other'],
    });
    await store().add('other');
    expect(core.sent('ent_add_to_review')).toMatchObject([{ notebookId: 'other', attempt: 7 }]);
    expect(view('nb').ticks).toEqual(['other']);
    store().close('nb');
    await vi.waitFor(() => expect(view('other').added).toBe(2));
  });
});
