import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntAnswer, EntMode, EntSessionView } from '@/lib/api/ent';
import { resetTauri } from '@/test/tauri';
import { NO_EXAM, useEntStore } from './ent';
import { useEntResults } from './entResults';

const initial = useEntStore.getState();
const four: [string, string, string, string] = ['a', 'b', 'c', 'd'];
let sessions = 0;

function view(mode: EntMode): EntSessionView {
  const single = (id: string) => ({
    id,
    topic: '1',
    topic_title: null,
    verified: true,
    content: { kind: 'single' as const, stem: id, options: four },
    tasks: [{ id, answer: null, flagged: false, elapsed_ms: 0 }],
  });
  return {
    id: `session-${++sessions}`,
    subject: 'mathematics',
    mode,
    lang: 'ru',
    started: 0,
    limit_ms: mode === 'subject_drill' ? 240_000 : null,
    remaining_ms: null,
    deadline: mode === 'subject_drill' ? Date.now() + 240_000 : null,
    paused: false,
    pauses: { count: 0, total_ms: 0 },
    tasks: 2,
    answered: 0,
    items: [single('t1'), single('t2')],
  };
}

type Args = Record<string, unknown>;

/** A core that keeps one session. `hooks` take over a command. */
function backend(mode: EntMode = 'subject_drill') {
  const calls: [string, Args][] = [];
  let session: EntSessionView | null = view(mode);
  let finished = false;
  const hooks: Record<string, (args: Args) => unknown> = {};
  const open = () => ({ state: 'open', session: structuredClone(session) });
  const outcome = () => (finished ? { state: 'finished', attempt: 1 } : open());
  const task = (id: unknown) => session!.items.flatMap((i) => i.tasks).find((t) => t.id === id)!;
  const save = (args: Args) => {
    if (!finished) task(args.taskId).answer = args.answer as EntAnswer;
    return outcome();
  };
  mockIPC((cmd, raw) => {
    const args = (raw ?? {}) as Args;
    calls.push([cmd, args]);
    if (hooks[cmd]) return hooks[cmd](args);
    if (cmd === 'ent_session') return session ? outcome() : { state: 'none' };
    if (cmd === 'ent_answer') return save(args);
    if (cmd === 'ent_flag') {
      task(args.taskId).flagged = args.flagged as boolean;
      return outcome();
    }
    if (cmd === 'ent_record_time') return outcome();
    if (cmd === 'ent_submit') {
      finished = true;
      return outcome();
    }
    return null;
  });
  return {
    calls,
    hooks,
    sent: (cmd: string) => calls.filter(([c]) => c === cmd).map(([, a]) => a),
    expire: () => (finished = true),
    gone: () => (session = null),
    task,
    /** Holds every answer until the test lets it through or refuses it. */
    hold: () => {
      const held: { pass: () => void; fail: (error: string) => void }[] = [];
      hooks.ent_answer = (args) =>
        new Promise((resolve, reject) =>
          held.push({ pass: () => resolve(save(args)), fail: reject }),
        );
      return held;
    },
  };
}

const reaches = <T>(list: T[], length: number) =>
  vi.waitFor(() => expect(list).toHaveLength(length));

const pick = (selected: number): EntAnswer => ({ kind: 'single', selected });
const exam = () => useEntStore.getState().exams.nb ?? NO_EXAM;
const store = () => useEntStore.getState();

beforeEach(() => {
  useEntStore.setState(initial, true);
});
afterEach(() => {
  store().unwatch();
  vi.useRealTimers();
  resetTauri();
});

describe('exam store', () => {
  it('opens the session of a notebook on its first task', async () => {
    backend();
    await store().load('nb');
    expect(exam()).toMatchObject({ phase: 'open', at: 't1' });
  });

  it('offers the setup when there is no session, and when there is no desktop app', async () => {
    await store().load('nb');
    expect(exam().phase).toBe('setup');
  });

  it('tells a failed read from a damaged session, and can try again', async () => {
    const core = backend();
    core.hooks.ent_session = () => Promise.reject('io');
    await store().load('nb');
    expect(exam().phase).toBe('failed');
    core.hooks.ent_session = () => ({ state: 'damaged' });
    await store().load('nb');
    expect(exam().phase).toBe('damaged');
  });

  it('saves a drill answer at once and drops the draft', async () => {
    const core = backend();
    await store().load('nb');
    await store().answer('nb', 't1', pick(2));
    expect(core.task('t1').answer).toEqual(pick(2));
    expect(exam().drafts).toEqual({});
    expect(exam().session?.items[0].tasks[0].answer).toEqual(pick(2));
  });

  it('keeps the last of quick choices, and calls in order', async () => {
    const core = backend();
    await store().load('nb');
    const all = [0, 1, 2].map((option) => store().answer('nb', 't1', pick(option)));
    const other = store().answer('nb', 't2', pick(3));
    await Promise.all([...all, other]);
    expect(core.sent('ent_answer').map((a) => [a.taskId, a.answer])).toEqual([
      ['t1', pick(2)],
      ['t2', pick(3)],
    ]);
  });

  it('keeps a newer choice while the answer before it is late', async () => {
    const core = backend();
    await store().load('nb');
    const held = core.hold();
    const first = store().answer('nb', 't1', pick(0));
    await reaches(held, 1);
    const second = store().answer('nb', 't1', pick(1));
    held[0].pass();
    await first;
    expect(exam().session?.items[0].tasks[0].answer).toEqual(pick(0));
    expect(exam().drafts.t1).toMatchObject({ answer: pick(1), state: 'saving' });
    await reaches(held, 2);
    held[1].pass();
    await second;
    expect(exam().drafts).toEqual({});
    expect(core.task('t1').answer).toEqual(pick(1));
  });

  it('does not mark a choice failed for the failure of the one it replaced', async () => {
    const core = backend();
    await store().load('nb');
    const held = core.hold();
    const first = store().answer('nb', 't1', pick(0));
    await reaches(held, 1);
    const second = store().answer('nb', 't1', pick(1));
    const other = store().answer('nb', 't2', pick(2));
    held[0].fail('io');
    await first;
    expect(exam().drafts.t1).toMatchObject({ answer: pick(1), state: 'saving' });
    await reaches(held, 2);
    held[1].pass();
    await reaches(held, 3);
    held[2].fail('io');
    await Promise.all([second, other]);
    expect(Object.keys(exam().drafts)).toEqual(['t2']);
    expect(exam().drafts.t2.state).toBe('failed');
  });

  it('finishes only after an answer on its way, sending it again if it failed', async () => {
    const core = backend();
    await store().load('nb');
    const held = core.hold();
    void store().answer('nb', 't1', pick(2));
    await reaches(held, 1);
    const finish = store().finish('nb');
    held[0].fail('io');
    await reaches(held, 2);
    expect(core.sent('ent_submit')).toEqual([]);
    held[1].pass();
    expect(await finish).toBe(true);
    expect(core.task('t1').answer).toEqual(pick(2));
    expect(exam()).toMatchObject({ phase: 'finished', end: { unsaved: 0 } });
  });

  it('ends the end screen when it is left by any way', async () => {
    backend();
    await store().load('nb');
    store().show('nb');
    await store().finish('nb');
    expect(exam().phase).toBe('finished');
    store().hide('nb');
    expect(exam()).toMatchObject({ phase: 'setup', visible: false, end: null });
  });

  it('drops the open results when their view is left, and when a session is open', async () => {
    const core = backend();
    const results = () => useEntResults.getState().views.nb;
    await store().load('nb');
    store().show('nb');
    await store().finish('nb');
    useEntResults.getState().open('nb', 1);
    store().hide('nb');
    expect(results()).toBeUndefined();
    // An old attempt, opened from the start screen.
    useEntResults.getState().open('nb', 1);
    store().hide('nb');
    expect(results()).toBeUndefined();
    useEntResults.getState().open('nb', 1);
    core.hooks.ent_session = () => ({ state: 'open', session: view('subject_drill') });
    await store().load('nb');
    expect(results()).toBeUndefined();
  });

  it.each(['none', 'damaged'])('keeps nothing of a session once it reads as %s', async (state) => {
    const core = backend('topic_practice');
    await store().load('nb');
    store().goTo('nb', 't2');
    await store().answer('nb', 't2', pick(1));
    void store().flag('nb', 't1', true);
    core.hooks.ent_session = () => ({ state });
    await store().load('nb');
    expect(exam()).toMatchObject({ session: null, at: null, drafts: {}, flags: {}, error: null });
  });

  it('gives a refused start to the caller who asks for it, not to the start screen', async () => {
    const core = backend();
    core.gone();
    core.hooks.ent_start_test = () => Promise.reject('no_items');
    const failed = vi.fn();
    await useEntStore
      .getState()
      .start('nb', { lang: 'ru', test: { mode: 'items', ids: ['i'] } }, failed);
    expect(failed).toHaveBeenCalledWith('ent.error.no_items');
    expect(useEntStore.getState().exams.nb).toMatchObject({ error: null, busy: false });
  });

  it('keeps a choice that could not be saved, and saves it on retry', async () => {
    const core = backend();
    core.hooks.ent_answer = () => Promise.reject('io');
    await store().load('nb');
    await store().answer('nb', 't1', pick(1));
    expect(exam().drafts.t1).toMatchObject({ answer: pick(1), state: 'failed' });
    expect(exam().drafts.t1.error).toBe('library.error.io');
    delete core.hooks.ent_answer;
    await store().commit('nb', 't1');
    expect(core.task('t1').answer).toEqual(pick(1));
    expect(exam().drafts).toEqual({});
  });

  it('sends a practice choice only on Check, and locks it while on its way', async () => {
    const core = backend('topic_practice');
    await store().load('nb');
    await store().answer('nb', 't1', pick(1));
    expect(core.sent('ent_answer')).toEqual([]);
    const check = store().commit('nb', 't1');
    await store().answer('nb', 't1', pick(3));
    await check;
    expect(core.sent('ent_answer').map((a) => a.answer)).toEqual([pick(1)]);
    expect(exam().drafts).toEqual({});
  });

  it('does not submit while an answer cannot be saved, unless told to', async () => {
    const core = backend();
    core.hooks.ent_answer = () => Promise.reject('io');
    await store().load('nb');
    await store().answer('nb', 't1', pick(1));
    expect(await store().finish('nb')).toBe(false);
    expect(core.sent('ent_submit')).toEqual([]);
    expect(core.sent('ent_answer')).toHaveLength(2);
    expect(await store().finish('nb', true)).toBe(true);
    expect(exam()).toMatchObject({ phase: 'finished', end: { attempt: 1, unsaved: 1 } });
  });

  it('goes to the end screen when any call finds the test over, and drops later calls', async () => {
    const core = backend();
    await store().load('nb');
    core.expire();
    await Promise.all([store().flag('nb', 't1', true), store().answer('nb', 't2', pick(0))]);
    expect(exam()).toMatchObject({ phase: 'finished', session: null });
    expect(core.sent('ent_answer')).toEqual([]);
  });

  it('re-reads the session when a call finds it gone', async () => {
    const core = backend();
    await store().load('nb');
    core.gone();
    core.hooks.ent_answer = () => Promise.reject('not_found');
    await store().answer('nb', 't1', pick(0));
    expect(exam().phase).toBe('setup');
  });

  it('reports screen time on leaving a task and every 30 seconds, split evenly', async () => {
    vi.useFakeTimers();
    const core = backend();
    await store().load('nb');
    store().watch('nb', ['t1']);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(core.sent('ent_record_time')).toMatchObject([{ taskId: 't1', elapsedMs: 30_000 }]);
    store().watch('nb', ['t1', 't2']);
    await vi.advanceTimersByTimeAsync(5000);
    store().unwatch();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(core.sent('ent_record_time').slice(1)).toMatchObject([
      { taskId: 't1', elapsedMs: 1000 },
      { taskId: 't1', elapsedMs: 2500 },
      { taskId: 't2', elapsedMs: 2500 },
    ]);
  });

  it('does not count the time the computer slept', async () => {
    vi.useFakeTimers();
    const core = backend();
    await store().load('nb');
    store().watch('nb', ['t1']);
    await vi.advanceTimersByTimeAsync(10_000);
    vi.setSystemTime(Date.now() + 3_600_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(core.sent('ent_record_time')).toEqual([]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(core.sent('ent_record_time')).toMatchObject([{ elapsedMs: 30_000 }]);
    // A late timer is not sleep: up to two intervals still count.
    vi.setSystemTime(Date.now() + 25_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(core.sent('ent_record_time').at(-1)).toMatchObject({ elapsedMs: 55_000 });
  });

  it('adds time that did not get through to the next report', async () => {
    vi.useFakeTimers();
    const core = backend();
    core.hooks.ent_record_time = () => Promise.reject('io');
    await store().load('nb');
    store().watch('nb', ['t1']);
    await vi.advanceTimersByTimeAsync(30_000);
    delete core.hooks.ent_record_time;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(core.sent('ent_record_time').at(-1)).toMatchObject({ elapsedMs: 60_000 });
    expect(exam().error).toBeNull();
  });

  it('keeps the exams of two notebooks apart', async () => {
    backend();
    await store().load('nb');
    await store().load('other');
    store().show('nb');
    store().goTo('nb', 't2');
    expect(useEntStore.getState().exams.other).toMatchObject({ at: 't1', visible: false });
  });
});
