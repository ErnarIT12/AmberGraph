import { create } from 'zustand';
import type { ProviderInfo, Selection } from '@/lib/api/ai';
import {
  checkExplanation,
  previewReview,
  recordReview,
  type Intervals,
  type Rating,
} from '@/lib/api/session';
import { isDemo } from '@/lib/demo';
import { isTauri } from '@/lib/tauri';
import {
  buildConnect,
  buildQueue,
  buildSummary,
  initialStep,
  step,
  type ConnectQuestion,
  type QueueItem,
  type Result,
  type StepEvent,
  type StepState,
  type Summary,
  unlockedNew,
} from '@/lib/session';
import { isConnected, useAiStore } from './ai';
import { useAppStore } from './app';
import { useConceptsStore } from './concepts';
import { useLibraryStore } from './library';

/** `check_explanation` takes 1 to 4,000 characters. */
export const MAX_ANSWER = 4000;

export interface SessionModel {
  provider: string;
  model: string;
  local: boolean;
}

/** The default model when it can be used right now; null means the session is a self-check. */
export function modelOf(
  providers: ProviderInfo[],
  selection: Selection | null,
): SessionModel | null {
  if (!selection) return null;
  const provider = providers.find((p) => p.id === selection.provider);
  if (!provider || !isConnected(provider)) return null;
  return { provider: provider.name, model: selection.model, local: provider.kind === 'local' };
}

export const currentModel = () =>
  modelOf(useAiStore.getState().providers, useAiStore.getState().selection);

export type PlainEvent = 'idk' | 'compare' | 'retry' | 'source';

interface SessionState {
  /** The first load of concepts and memory has finished (immediately outside Tauri). */
  loaded: boolean;
  status: 'idle' | 'running' | 'summary';
  starting: boolean;
  items: QueueItem[];
  index: number;
  step: StepState;
  connect: ConnectQuestion | null;
  answer: string;
  intervals: Intervals | null;
  /** One id per concept, so a retried rating cannot count twice. */
  reviewId: string | null;
  /** A rating is being saved. */
  rating: boolean;
  /** The rating whose save failed: only it can be tried again (the review id is reused). */
  failedRating: Rating | null;
  results: Result[];
  /** Ids of the concepts unlocked when the session began. */
  before: string[];
  summary: Summary | null;
  refresh: () => Promise<void>;
  /** Builds the queue from fresh memory and begins. Resolves false when nothing is waiting. */
  start: () => Promise<boolean>;
  setAnswer: (answer: string) => void;
  send: (event: PlainEvent) => void;
  next: () => void;
  /** After "I don't know": leave without the say-it attempt. */
  skip: () => void;
  submit: () => Promise<void>;
  rate: (rating: Rating) => Promise<void>;
  /** Leaves the session: the summary when something was rated, else back to the start. */
  end: () => void;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Bumped whenever the concept changes or the session ends: answers of old requests are dropped. */
let token = 0;
let refreshing: Promise<void> | null = null;

export const useSessionStore = create<SessionState>((set, get) => {
  const concept = (index: number) => {
    const id = get().items[index]?.id;
    return useConceptsStore.getState().concepts.find((c) => c.id === id);
  };

  const begin = (index: number): Partial<SessionState> => {
    token += 1;
    const { concepts } = useConceptsStore.getState();
    const current = concept(index);
    return {
      index,
      step: initialStep(!currentModel()),
      connect: current ? buildConnect(current, concepts) : null,
      answer: '',
      intervals: null,
      reviewId: null,
      rating: false,
      failedRating: null,
    };
  };

  const loadIntervals = async () => {
    const mine = token;
    const id = get().items[get().index]?.id;
    if (!id) return;
    try {
      const intervals = await previewReview(id);
      if (mine === token) set({ intervals });
    } catch {
      /* the buttons work without the times */
    }
  };

  const apply = (next: StepState) => {
    const entering = next.phase === 'retain' && get().step.phase !== 'retain';
    set({ step: next, ...(entering ? { reviewId: crypto.randomUUID() } : {}) });
    if (entering) void loadIntervals();
  };

  const finish = () => {
    token += 1;
    const { concepts, memory } = useConceptsStore.getState();
    const { results, before } = get();
    set({
      status: 'summary',
      summary: buildSummary({ results, concepts, memory, before, now: nowSeconds() }),
    });
  };

  return {
    loaded: !isTauri(),
    status: 'idle',
    starting: false,
    items: [],
    index: 0,
    step: initialStep(true),
    connect: null,
    answer: '',
    intervals: null,
    reviewId: null,
    rating: false,
    failedRating: null,
    results: [],
    before: [],
    summary: null,

    // The sidebar and Today both ask at app start: they share one load.
    refresh: () => {
      refreshing ??= (async () => {
        try {
          await useConceptsStore.getState().loadConcepts();
          await useConceptsStore.getState().loadMemory();
          set({ loaded: true });
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    },

    start: async () => {
      if (get().starting || get().status === 'running') return false;
      set({ starting: true });
      try {
        const ai = useAiStore.getState();
        if (!ai.loaded) await ai.load();
        if (!useLibraryStore.getState().loaded) void useLibraryStore.getState().load();
        await get().refresh();
        const { concepts, memory } = useConceptsStore.getState();
        const queue = buildQueue(concepts, memory, nowSeconds());
        if (queue.items.length === 0) return false;
        set({ items: queue.items, results: [], summary: null, status: 'running' });
        set(begin(0));
        set({ before: unlockedNew(concepts, memory).map((c) => c.id) });
        return true;
      } finally {
        set({ starting: false });
      }
    },

    setAnswer: (answer) => set({ answer }),

    send: (event) => {
      const s = get();
      if (s.status !== 'running') return;
      if (event === 'idk') set({ answer: '' });
      apply(step(s.step, { type: event }));
    },

    next: () => {
      const s = get();
      if (s.status === 'running') apply(step(s.step, { type: 'continue', connect: !!s.connect }));
    },

    skip: () => {
      const s = get();
      if (s.status === 'running') apply(step(s.step, { type: 'skip', connect: !!s.connect }));
    },

    submit: async () => {
      const s = get();
      const answer = s.answer.trim();
      if (s.status !== 'running' || !answer || answer.length > MAX_ANSWER) return;
      const started = step(s.step, { type: 'submit' });
      if (started === s.step) return;
      set({ step: started });
      const mine = token;
      const id = s.items[s.index].id;
      let outcome: StepEvent;
      try {
        const check = await checkExplanation(id, answer, s.step.idk ? [] : s.step.hints);
        outcome = check ? { type: 'checked', check } : { type: 'failed' };
      } catch {
        outcome = { type: 'failed' };
      }
      if (mine === token) apply(step(get().step, outcome));
    },

    rate: async (rating) => {
      const s = get();
      if (s.status !== 'running' || s.step.phase !== 'retain' || s.rating || !s.reviewId) return;
      if (s.failedRating && s.failedRating !== rating) return;
      set({ rating: true, failedRating: null });
      const mine = token;
      const { id, kind } = s.items[s.index];
      try {
        await recordReview(id, s.reviewId, rating);
      } catch {
        if (mine === token) set({ rating: false, failedRating: rating });
        return;
      }
      if (mine !== token) return;
      const results = [...s.results, { id, kind, rating }];
      set({ results });
      // Fresh memory moves the sidebar badge, and the summary reads it.
      await useConceptsStore.getState().loadMemory();
      if (mine !== token) return;
      if (s.index + 1 < s.items.length) set(begin(s.index + 1));
      else finish();
    },

    end: () => {
      // A rating being saved finishes first, so the summary counts it.
      if (get().status !== 'running' || get().rating) return;
      if (get().results.length > 0) finish();
      else {
        token += 1;
        set({ status: 'idle' });
      }
    },
  };
});

/** Sidebar badge: how many concepts are due, from the same queue the session uses. */
function syncBadge() {
  if (isDemo()) return;
  const { concepts, memory } = useConceptsStore.getState();
  useAppStore.setState({ dueCount: buildQueue(concepts, memory, nowSeconds()).due });
}

useConceptsStore.subscribe((state, previous) => {
  if (state.concepts !== previous.concepts || state.memory !== previous.memory) syncBadge();
});

// A finished session's summary is not kept once the user leaves Review.
useAppStore.subscribe((state, previous) => {
  if (state.route !== previous.route && previous.route === 'review') {
    if (useSessionStore.getState().status === 'summary')
      useSessionStore.setState({ status: 'idle' });
  }
});
