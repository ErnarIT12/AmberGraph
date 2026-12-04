/**
 * The results screen of a notebook. It unmounts when a citation opens the reader, so what the
 * student set lives here until they leave the results.
 */
import { create } from 'zustand';
import { entAddToReview, entErrorKey, entGetAttempt, type EntAttemptDetail } from '@/lib/api/ent';
import { startTicks } from '@/screens/notebooks/ent/results';
import { useSessionStore } from './session';

/** A button of a task's review, by its place among them: where focus returns. */
export interface FocusSpot {
  task: string;
  index: number;
}

export interface ResultsState {
  /** The number the attempt is read by. */
  attempt: number;
  /** Null until it has been read. */
  data: EntAttemptDetail | null;
  filter: 'mistakes' | 'all';
  /** Tasks whose review is open. */
  open: string[];
  /** Mistakes chosen to be added to review. */
  ticks: string[];
  scroll: number;
  focus: FocusSpot | null;
  adding: boolean;
  /** How many the last addition added. */
  added: number | null;
  /** i18n keys of why the last addition or read failed. */
  addError: string | null;
  error: string | null;
}

const fresh = (attempt: number): ResultsState => ({
  attempt,
  data: null,
  filter: 'mistakes',
  open: [],
  ticks: [],
  scroll: 0,
  focus: null,
  adding: false,
  added: null,
  addError: null,
  error: null,
});

interface EntResultsStore {
  /** By notebook id. */
  views: Record<string, ResultsState>;
  /** Opens an attempt afresh; the one already open stays as it is. */
  open: (id: string, attempt: number) => void;
  /** Reads the open attempt, or reads it again for the review states as they are now. */
  read: (id: string) => Promise<void>;
  close: (id: string) => void;
  setFilter: (id: string, filter: ResultsState['filter']) => void;
  toggleOpen: (id: string, taskId: string) => void;
  toggleTick: (id: string, taskId: string) => void;
  remember: (id: string, place: Partial<Pick<ResultsState, 'scroll' | 'focus'>>) => void;
  /** Adds the ticked mistakes to review. */
  add: (id: string) => Promise<void>;
}

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((other) => other !== id) : [...list, id];

// The newest read of each notebook: what an older one brings is dropped.
const reads = new Map<string, number>();
let seq = 0;

export const useEntResults = create<EntResultsStore>((set, get) => {
  const patch = (id: string, change: Partial<ResultsState>) =>
    set((s) => (s.views[id] ? { views: { ...s.views, [id]: { ...s.views[id], ...change } } } : s));

  return {
    views: {},

    open: (id, attempt) => {
      if (get().views[id]?.attempt === attempt) return;
      reads.set(id, ++seq);
      set((s) => ({ views: { ...s.views, [id]: fresh(attempt) } }));
    },

    read: async (id) => {
      const view = get().views[id];
      if (!view) return;
      const mine = ++seq;
      reads.set(id, mine);
      patch(id, { error: null });
      try {
        const data = await entGetAttempt(id, view.attempt);
        const now = get().views[id];
        if (!data || !now || reads.get(id) !== mine) return;
        // A first read ticks; a later one only takes away what can no longer be added.
        const ticks = now.data
          ? now.ticks.filter((task) => data.review[task] === 'can_add')
          : startTicks(data);
        patch(id, { data, ticks });
      } catch (error) {
        if (reads.get(id) === mine) patch(id, { error: entErrorKey(error) });
      }
    },

    close: (id) => {
      if (!get().views[id]) return;
      reads.set(id, ++seq);
      set((s) => {
        const views = { ...s.views };
        delete views[id];
        return { views };
      });
    },

    setFilter: (id, filter) => patch(id, { filter }),

    toggleOpen: (id, taskId) => {
      const view = get().views[id];
      if (view) patch(id, { open: toggled(view.open, taskId) });
    },

    toggleTick: (id, taskId) => {
      const view = get().views[id];
      if (view) patch(id, { ticks: toggled(view.ticks, taskId), added: null, addError: null });
    },

    remember: (id, place) => patch(id, place),

    add: async (id) => {
      const view = get().views[id];
      if (!view?.data || view.adding || view.ticks.length === 0) return;
      const { attempt, ticks } = view;
      patch(id, { adding: true, added: null, addError: null });
      // Still the same results, waiting for this addition.
      const waiting = () => {
        const now = get().views[id];
        return now?.attempt === attempt && now.adding && now.data ? now : null;
      };
      try {
        const review = await entAddToReview(id, attempt, ticks);
        const now = waiting();
        if (!review || !now?.data) return patch(id, { adding: false });
        // A read that began before this would bring the old states back.
        reads.set(id, ++seq);
        patch(id, {
          adding: false,
          data: { ...now.data, review },
          ticks: now.ticks.filter((task) => review[task] === 'can_add'),
          added: ticks.filter((task) => review[task] === 'in_review').length,
        });
        // The notebook's Review tile counts the new cards.
        void useSessionStore.getState().refresh();
      } catch (error) {
        if (waiting()) patch(id, { adding: false, addError: entErrorKey(error) });
      }
    },
  };
});
