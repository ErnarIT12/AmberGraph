import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Concept, ConceptMemory } from '@/lib/api/concepts';
import * as concepts from '@/lib/api/concepts';
import * as api from '@/lib/api/session';
import type { Check } from '@/lib/api/session';
import { useConceptsStore } from './concepts';
import { modelOf, useSessionStore } from './session';

vi.mock('@/lib/api/concepts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/concepts')>()),
  listConcepts: vi.fn(),
  conceptMemory: vi.fn(),
}));
vi.mock('@/lib/api/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/session')>()),
  checkExplanation: vi.fn(),
  previewReview: vi.fn(),
  recordReview: vi.fn(),
}));
vi.mock('@/lib/api/ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/ai')>()),
  listProviders: vi.fn().mockResolvedValue(null),
  getDefaultModel: vi.fn().mockResolvedValue(null),
}));

const mockedConcepts = vi.mocked(concepts);
const mocked = vi.mocked(api);

const NOW = Math.floor(Date.now() / 1000);
const concept = (id: string, requires: string[] = []): Concept => ({
  id,
  title: id.toUpperCase(),
  aliases: [],
  definition: `${id} defined`,
  requires,
  sources: [],
  path: `${id}.md`,
});

/** Live memory the fake backend keeps; `rate` moves a concept to "studied". */
let rows: Record<string, ConceptMemory>;

const verdict = (v: Check['verdict']): Check => ({
  verdict: v,
  feedback: 'f',
  covered: [],
  missing: [],
  misconception: null,
  hint: v === 'correct' ? null : 'hint',
});

const state = () => useSessionStore.getState();

beforeEach(() => {
  useSessionStore.setState(useSessionStore.getInitialState());
  useConceptsStore.setState({ concepts: [], memory: {} });
  rows = {
    a: { id: 'a', retrievability: 0.3, due: NOW - 10, reviews: 2 },
    b: { id: 'b', retrievability: 0.5, due: NOW - 5, reviews: 1 },
    c: { id: 'c', retrievability: null, due: null, reviews: 0 },
  };
  mockedConcepts.listConcepts.mockResolvedValue([concept('a'), concept('b', ['a']), concept('c')]);
  mockedConcepts.conceptMemory.mockImplementation(async (ids) => ids.map((id) => rows[id]));
  mocked.previewReview.mockResolvedValue({
    again: NOW + 600,
    hard: NOW + 900,
    good: NOW + 86400,
    easy: NOW + 259200,
  });
  mocked.recordReview.mockImplementation(async (id) => {
    rows[id] = { id, retrievability: 1, due: NOW + 86400, reviews: rows[id].reviews + 1 };
    return null;
  });
  mocked.checkExplanation.mockResolvedValue(verdict('correct'));
});

/** Walks the current concept to the Retain step through a correct first answer. */
async function reachRetain() {
  state().setAnswer('my answer');
  await state().submit();
  state().next();
  if (state().step.phase === 'connect') state().next();
}

describe('start', () => {
  it('queues due concepts first, then new ones', async () => {
    expect(await state().start()).toBe(true);
    expect(state().items.map((i) => `${i.id}:${i.kind}`)).toEqual(['a:due', 'b:due', 'c:new']);
    expect(state().step.selfCheck).toBe(true);
  });

  it('does nothing when no concept is waiting', async () => {
    rows = {};
    mockedConcepts.listConcepts.mockResolvedValue([]);
    expect(await state().start()).toBe(false);
    expect(state().status).toBe('idle');
  });

  it('ignores a second start while the first is running', async () => {
    const [first, second] = await Promise.all([state().start(), state().start()]);
    expect([first, second]).toEqual([true, false]);
    expect(mockedConcepts.listConcepts).toHaveBeenCalledTimes(1);
  });
});

describe('refresh', () => {
  it('shares one load between callers and marks the store loaded after it', async () => {
    useSessionStore.setState({ loaded: false });
    const first = state().refresh();
    const second = state().refresh();
    expect(second).toBe(first);
    expect(state().loaded).toBe(false);
    await Promise.all([first, second]);
    expect(state().loaded).toBe(true);
    expect(mockedConcepts.listConcepts).toHaveBeenCalledTimes(1);
    expect(useConceptsStore.getState().concepts).toHaveLength(3);
    await state().refresh();
    expect(mockedConcepts.listConcepts).toHaveBeenCalledTimes(2);
  });
});

describe('modelOf', () => {
  const provider = (over: Partial<Parameters<typeof modelOf>[0][number]>) =>
    ({
      id: 'p',
      name: 'P',
      kind: 'api_key',
      key_required: true,
      has_key: true,
      enabled: false,
      ...over,
    }) as Parameters<typeof modelOf>[0][number];

  it('needs a selection on a connected provider', () => {
    const selection = { provider: 'p', model: 'm' };
    expect(modelOf([provider({})], selection)).toEqual({ provider: 'P', model: 'm', local: false });
    expect(modelOf([provider({ has_key: false })], selection)).toBeNull();
    expect(modelOf([provider({})], null)).toBeNull();
    expect(
      modelOf([provider({ kind: 'local', key_required: false, enabled: true })], selection)?.local,
    ).toBe(true);
  });
});

describe('a session', () => {
  beforeEach(async () => {
    await state().start();
  });

  it('rates once even when the key is pressed twice, then moves on', async () => {
    await reachRetain();
    expect(state().step.phase).toBe('retain');
    expect(state().reviewId).toBeTruthy();
    expect(state().intervals?.again).toBe(NOW + 600);
    await Promise.all([state().rate('good'), state().rate('good')]);
    expect(mocked.recordReview).toHaveBeenCalledTimes(1);
    expect(mocked.recordReview).toHaveBeenCalledWith('a', expect.any(String), 'good');
    expect(state().index).toBe(1);
    expect(state().step.phase).toBe('recall');
  });

  it('keeps the review id when saving fails, so a retry cannot count twice', async () => {
    await reachRetain();
    mocked.recordReview.mockRejectedValueOnce({ kind: 'worker_failed' });
    const id = state().reviewId;
    await state().rate('hard');
    expect(state()).toMatchObject({ rating: false, failedRating: 'hard', index: 0 });
    await state().rate('hard');
    expect(mocked.recordReview.mock.calls.map((c) => c[1])).toEqual([id, id]);
    expect(state().index).toBe(1);
  });

  it('after a failed save only the same rating can be tried again', async () => {
    await reachRetain();
    mocked.recordReview.mockRejectedValueOnce({ kind: 'worker_failed' });
    await state().rate('hard');
    await state().rate('easy');
    expect(mocked.recordReview).toHaveBeenCalledTimes(1);
    await state().rate('hard');
    expect(mocked.recordReview).toHaveBeenCalledTimes(2);
    expect(state()).toMatchObject({ index: 1, failedRating: null });
  });

  it('cannot end the session while a rating is being saved', async () => {
    await reachRetain();
    let release: () => void = () => undefined;
    mocked.recordReview.mockReturnValueOnce(
      new Promise((resolve) => (release = () => resolve(null))),
    );
    const saving = state().rate('good');
    state().end();
    expect(state().status).toBe('running');
    release();
    await saving;
    expect(state().results).toHaveLength(1);
    state().end();
    expect(state().status).toBe('summary');
  });

  it('ends in a summary naming what the session unlocked', async () => {
    mocked.checkExplanation.mockResolvedValue(verdict('correct'));
    for (let i = 0; i < 3; i++) {
      await reachRetain();
      await state().rate('good');
    }
    expect(state().status).toBe('summary');
    expect(state().summary).toMatchObject({ reviewed: 3, learned: 1, unlocked: [] });
    expect(state().summary?.queue.items).toEqual([]);
  });

  it('falls back to self-check when the check fails', async () => {
    mocked.checkExplanation.mockRejectedValueOnce('timeout');
    state().setAnswer('text');
    await state().submit();
    expect(state().step).toMatchObject({ phase: 'recall', selfCheck: true, notice: true });
  });

  it('ignores a check result that arrives after the concept changed', async () => {
    let release: (check: Check) => void = () => undefined;
    mocked.checkExplanation.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    state().setAnswer('text');
    const pending = state().submit();
    expect(state().step.phase).toBe('checking');
    state().end();
    release(verdict('correct'));
    await pending;
    expect(state().status).toBe('idle');
    expect(state().step.phase).toBe('checking');
  });

  it('sends hints already shown with the next check, not with the say-it check', async () => {
    mocked.checkExplanation.mockResolvedValueOnce(verdict('partial'));
    state().setAnswer('one');
    await state().submit();
    state().send('retry');
    state().setAnswer('two');
    await state().submit();
    expect(mocked.checkExplanation).toHaveBeenLastCalledWith('a', 'two', ['hint']);
  });

  it('refuses an empty or over-long answer', async () => {
    state().setAnswer('   ');
    await state().submit();
    state().setAnswer('x'.repeat(4001));
    await state().submit();
    expect(mocked.checkExplanation).not.toHaveBeenCalled();
    expect(state().step.phase).toBe('recall');
  });

  it('limits the queue to the scope the session was opened for', async () => {
    state().open(['b', 'c']);
    expect(state()).toMatchObject({ scope: ['b', 'c'], status: 'idle' });
    expect(await state().start()).toBe(true);
    expect(state().items.map((i) => `${i.id}:${i.kind}`)).toEqual(['b:due', 'c:new']);
  });

  it('does not start when it is closed while the concepts load', async () => {
    state().open(['a']);
    const pending = state().start();
    state().close();
    expect(await pending).toBe(false);
    expect(state()).toMatchObject({ status: 'idle', scope: null, starting: false });
  });

  it('has nothing to start when no concept of the scope is waiting', async () => {
    state().open(['zzz']);
    expect(await state().start()).toBe(false);
    expect(state().status).toBe('idle');
  });

  it('drops the session and its summary when it is closed', async () => {
    state().open(['a']);
    await state().start();
    state().send('idk');
    state().end();
    expect(state().status).toBe('idle');
    useSessionStore.setState({ status: 'summary' });
    state().close();
    expect(state()).toMatchObject({ status: 'idle', scope: null, summary: null });
  });
});
