import { create } from 'zustand';
import {
  entAnswer,
  entDiscard,
  entErrorKey,
  entFlag,
  entGetAttempt,
  entPause,
  entRecordTime,
  entResume,
  entSession,
  entStartTest,
  entSubmit,
  type EntAnswer,
  type EntSession,
  type EntSessionView,
  type EntTestRequest,
} from '@/lib/api/ent';
import { isBlank, listTasks, splitTime } from '@/screens/notebooks/ent/exam';
import type { Settings } from '@/screens/notebooks/ent/setup';

/** A choice the core does not have yet. */
export interface Draft {
  answer: EntAnswer;
  /** `local`: a practice choice that waits for Check. */
  state: 'local' | 'saving' | 'failed';
  /** i18n key of why it was not saved. */
  error?: string;
  /** Tells a newer choice from the one a call carries. */
  seq: number;
}

export interface EndOfTest {
  attempt: number;
  /** Answers that were chosen but did not reach the test. */
  unsaved: number;
  /** Null until the attempt has been read. */
  result: { score: number; maximum: number; timeUp: boolean } | null;
}

export interface NotebookExam {
  /** `failed`: the session could not be read; it can be tried again. */
  phase: 'loading' | 'setup' | 'open' | 'finished' | 'damaged' | 'failed';
  /** The ENT view is open in place of the chat. */
  visible: boolean;
  session: EntSessionView | null;
  /** The current task. */
  at: string | null;
  drafts: Record<string, Draft>;
  /** Flags on their way to the core. */
  flags: Record<string, boolean>;
  end: EndOfTest | null;
  /** A start, pause, resume, finish or discard is on its way. */
  busy: boolean;
  /** i18n key of the last failure that is not an unsaved answer. */
  error: string | null;
}

export const NO_EXAM: NotebookExam = {
  phase: 'loading',
  visible: false,
  session: null,
  at: null,
  drafts: {},
  flags: {},
  end: null,
  busy: false,
  error: null,
};

interface EntState {
  /** By notebook id: each notebook has its own session. */
  exams: Record<string, NotebookExam>;
  /** What the start screen is set to, by notebook id. */
  settings: Record<string, Settings>;
  setSettings: (id: string, settings: Settings) => void;
  show: (id: string) => void;
  /** Closes the view; the session, if any, goes on. */
  hide: (id: string) => void;
  load: (id: string) => Promise<void>;
  start: (id: string, request: EntTestRequest) => Promise<void>;
  discard: (id: string) => Promise<void>;
  goTo: (id: string, taskId: string) => void;
  /** A choice: saved at once in a drill, kept for Check in practice. */
  answer: (id: string, taskId: string, answer: EntAnswer) => Promise<void>;
  /** Sends the choice of a task: Check in practice, and Retry after a failed save. */
  commit: (id: string, taskId: string) => Promise<void>;
  flag: (id: string, taskId: string, flagged: boolean) => Promise<void>;
  pause: (id: string) => Promise<void>;
  resume: (id: string) => Promise<void>;
  /** Resolves false, without submitting, while answers cannot be saved and `force` is off. */
  finish: (id: string, force?: boolean) => Promise<boolean>;
  /** The deadline has passed: asks the core, which submits the test. */
  expire: (id: string) => Promise<void>;
  loadResult: (id: string) => Promise<void>;
  /** Leaves the end screen for the notebook. */
  leaveEnd: (id: string) => void;
  /** These tasks are on screen from now on. */
  watch: (id: string, taskIds: string[]) => void;
  unwatch: () => void;
  /** Reports the screen time counted so far. */
  reportTime: () => void;
}

/** How often screen time is reported, so a crash loses little of it. */
const REPORT_MS = 30_000;
/** A longer gap than this between reports is the computer asleep, not time on screen. */
const ASLEEP_MS = 2 * REPORT_MS;

// Calls of one notebook run one after another, so the core sees them in the order they were made.
const queues = new Map<string, Promise<unknown>>();
function inOrder<T>(id: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(id) ?? Promise.resolve()).then(job);
  queues.set(
    id,
    run.catch(() => undefined),
  );
  return run;
}

let seq = 0;
let onScreen: { id: string; taskIds: string[]; since: number } | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
/** Screen time not reported yet, by session id and then task id. */
const owed = new Map<string, Map<string, number>>();

function stopClock() {
  clearInterval(timer);
  onScreen = null;
}

export const useEntStore = create<EntState>((set, get) => {
  const exam = (id: string) => get().exams[id] ?? NO_EXAM;
  const patch = (id: string, change: Partial<NotebookExam>) =>
    set((s) => ({ exams: { ...s.exams, [id]: { ...(s.exams[id] ?? NO_EXAM), ...change } } }));
  const setDraft = (id: string, taskId: string, draft: Draft | null) => {
    const drafts = { ...exam(id).drafts };
    if (draft) drafts[taskId] = draft;
    else delete drafts[taskId];
    patch(id, { drafts });
  };
  const dropFlag = (id: string, taskId: string) => {
    const flags = { ...exam(id).flags };
    delete flags[taskId];
    patch(id, { flags });
  };

  function conclude(id: string, attempt: number) {
    const before = exam(id);
    if (before.end?.attempt === attempt) return;
    if (onScreen?.id === id) stopClock();
    if (before.session) owed.delete(before.session.id);
    const unsaved = Object.values(before.drafts).filter((d) => d.state !== 'local').length;
    patch(id, {
      phase: 'finished',
      session: null,
      at: null,
      drafts: {},
      flags: {},
      error: null,
      end: { attempt, unsaved, result: null },
    });
    void get().loadResult(id);
  }

  /** Takes over what a session call left behind. Outside the desktop app there is nothing. */
  function apply(id: string, outcome: EntSession | null) {
    const before = exam(id);
    if (outcome?.state === 'finished') return conclude(id, outcome.attempt);
    // Nothing of a session outlives it.
    const gone = { session: null, at: null, drafts: {}, flags: {}, error: null };
    if (outcome?.state === 'damaged') return patch(id, { phase: 'damaged', ...gone });
    if (!outcome || outcome.state === 'none') {
      if (before.phase !== 'finished') patch(id, { phase: 'setup', ...gone });
      return;
    }
    const { session } = outcome;
    const same = before.session?.id === session.id;
    const tasks = listTasks(session.items);
    // A paused session has no items: the place is kept for when they are back.
    const kept = same && (session.paused || tasks.some((t) => t.id === before.at));
    patch(id, {
      phase: 'open',
      session,
      end: null,
      at: kept ? before.at : (tasks[0]?.id ?? null),
      drafts: same ? before.drafts : {},
      flags: same ? before.flags : {},
    });
  }

  /**
   * Runs one call of the open session after those before it. A call whose session is gone by
   * then is dropped. `send` may find it has nothing left to send and resolve with undefined.
   */
  function onSession(
    id: string,
    send: () => Promise<EntSession | null | undefined>,
    failed: (key: string) => void = (key) => patch(id, { error: key }),
  ): Promise<void> {
    const sessionId = exam(id).session?.id;
    return inOrder(id, async () => {
      if (!sessionId || exam(id).session?.id !== sessionId) return;
      try {
        const outcome = await send();
        if (outcome !== undefined) apply(id, outcome);
      } catch (error) {
        failed(entErrorKey(error));
        // Something is gone: the session, or the notebook with it. Reading tells which.
        if (error === 'not_found') await entSession(id).then((now) => apply(id, now), noop);
      }
    });
  }

  function sendTime(id: string) {
    const sessionId = exam(id).session?.id;
    const times = sessionId ? owed.get(sessionId) : undefined;
    if (!sessionId || !times) return;
    for (const [taskId, ms] of times) {
      times.delete(taskId);
      void onSession(
        id,
        () => entRecordTime(id, taskId, ms),
        // Reported again with the next time.
        () => times.set(taskId, (times.get(taskId) ?? 0) + ms),
      );
    }
  }

  /** One whole-session action at a time: pause, resume. */
  async function whole(id: string, send: () => Promise<EntSession | null>) {
    if (exam(id).busy) return;
    patch(id, { busy: true, error: null });
    await onSession(id, send);
    patch(id, { busy: false });
  }

  return {
    exams: {},
    settings: {},

    setSettings: (id, settings) => set((s) => ({ settings: { ...s.settings, [id]: settings } })),

    show: (id) => {
      patch(id, { visible: true });
      if (exam(id).phase !== 'finished') void get().load(id);
    },

    // Leaving the end screen by any way ends it, so that the tile then offers a new test.
    hide: (id) =>
      exam(id).phase === 'finished' ? get().leaveEnd(id) : patch(id, { visible: false }),

    load: (id) =>
      inOrder(id, async () => {
        const { phase } = exam(id);
        if (phase === 'failed') patch(id, { phase: 'loading', error: null });
        try {
          apply(id, await entSession(id));
          patch(id, { error: null });
        } catch (error) {
          const { session, end } = exam(id);
          patch(id, {
            error: entErrorKey(error),
            ...(session || end ? {} : { phase: 'failed' as const }),
          });
        }
      }),

    start: async (id, request) => {
      if (exam(id).busy) return;
      patch(id, { busy: true, error: null });
      await inOrder(id, async () => {
        try {
          apply(id, await entStartTest(id, request));
        } catch (error) {
          patch(id, { error: entErrorKey(error) });
        }
      });
      patch(id, { busy: false });
    },

    discard: async (id) => {
      if (exam(id).busy) return;
      patch(id, { busy: true, error: null });
      await inOrder(id, async () => {
        try {
          await entDiscard(id);
          patch(id, { phase: 'setup', session: null, at: null, drafts: {}, flags: {} });
        } catch (error) {
          patch(id, { error: entErrorKey(error) });
        }
      });
      patch(id, { busy: false });
    },

    goTo: (id, taskId) => patch(id, { at: taskId }),

    answer: async (id, taskId, answer) => {
      const { session } = exam(id);
      const task = session && listTasks(session.items).find((t) => t.id === taskId);
      if (!task || task.view.reveal) return;
      if (session.mode === 'topic_practice') {
        // What Check has sent stays as sent until the core answers.
        if (exam(id).drafts[taskId]?.state === 'saving') return;
        setDraft(id, taskId, isBlank(answer) ? null : { answer, state: 'local', seq: ++seq });
        return;
      }
      setDraft(id, taskId, { answer, state: 'saving', seq: ++seq });
      await get().commit(id, taskId);
    },

    commit: (id, taskId) => {
      const draft = exam(id).drafts[taskId];
      if (!draft) return Promise.resolve();
      const mine = ++seq;
      setDraft(id, taskId, { answer: draft.answer, state: 'saving', seq: mine });
      const latest = () => exam(id).drafts[taskId]?.seq === mine;
      return onSession(
        id,
        async () => {
          // A newer choice is on its way: it wins, this one need not be sent.
          if (!latest()) return undefined;
          const outcome = await entAnswer(id, taskId, draft.answer);
          if (outcome?.state === 'open' && latest()) setDraft(id, taskId, null);
          return outcome;
        },
        (error) => {
          if (!latest()) return;
          setDraft(id, taskId, { answer: draft.answer, state: 'failed', seq: mine, error });
        },
      );
    },

    flag: (id, taskId, flagged) => {
      patch(id, { flags: { ...exam(id).flags, [taskId]: flagged }, error: null });
      const latest = () => exam(id).flags[taskId] === flagged;
      return onSession(
        id,
        async () => {
          if (!latest()) return undefined;
          const outcome = await entFlag(id, taskId, flagged);
          if (latest()) dropFlag(id, taskId);
          return outcome;
        },
        (key) => {
          if (latest()) dropFlag(id, taskId);
          patch(id, { error: key });
        },
      );
    },

    pause: (id) => {
      get().reportTime();
      return whole(id, () => entPause(id));
    },

    resume: (id) => whole(id, () => entResume(id)),

    finish: async (id, force = false) => {
      if (exam(id).busy) return true;
      patch(id, { busy: true, error: null });
      get().reportTime();
      const unsaved = () => Object.entries(exam(id).drafts).filter(([, d]) => d.state === 'failed');
      // Choices still on their way are ahead of this in the queue: only then is it known which
      // ones failed, and have to be sent again.
      await inOrder(id, () => Promise.resolve());
      await Promise.all(unsaved().map(([taskId]) => get().commit(id, taskId)));
      const blocked = !force && unsaved().length > 0;
      if (!blocked) await onSession(id, () => entSubmit(id));
      patch(id, { busy: false });
      return !blocked;
    },

    expire: (id) => {
      get().reportTime();
      return onSession(id, () => entSession(id));
    },

    loadResult: async (id) => {
      const end = exam(id).end;
      if (!end) return;
      patch(id, { error: null });
      try {
        const read = await entGetAttempt(id, end.attempt);
        if (!read || exam(id).end?.attempt !== end.attempt) return;
        const { attempt, results } = read;
        const ran = attempt.finished - attempt.started - attempt.pauses.total_ms;
        const timeUp = attempt.limit_ms !== null && ran >= attempt.limit_ms;
        const { score, maximum } = results;
        patch(id, { end: { ...end, result: { score, maximum, timeUp } } });
      } catch (error) {
        // Too late to matter: the student has left, or finished another test.
        if (exam(id).end?.attempt === end.attempt) patch(id, { error: entErrorKey(error) });
      }
    },

    leaveEnd: (id) => patch(id, { phase: 'setup', visible: false, end: null, error: null }),

    watch: (id, taskIds) => {
      get().unwatch();
      const { session } = exam(id);
      if (!session || session.paused || taskIds.length === 0) return;
      onScreen = { id, taskIds, since: Date.now() };
      timer = setInterval(() => get().reportTime(), REPORT_MS);
    },

    unwatch: () => {
      get().reportTime();
      stopClock();
    },

    reportTime: () => {
      if (!onScreen) return;
      const { id, taskIds, since } = onScreen;
      const sessionId = exam(id).session?.id;
      if (!sessionId) return;
      const now = Date.now();
      onScreen.since = now;
      if (now - since > ASLEEP_MS) return;
      const times = owed.get(sessionId) ?? new Map<string, number>();
      owed.set(sessionId, times);
      for (const [taskId, ms] of splitTime(taskIds, now - since)) {
        if (ms > 0) times.set(taskId, (times.get(taskId) ?? 0) + ms);
      }
      sendTime(id);
    },
  };
});

function noop() {}
