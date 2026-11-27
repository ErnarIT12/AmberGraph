import { create } from 'zustand';
import { notebookErrorKey } from '@/lib/api/notebooks';
import {
  deleteStudioItem,
  keepFlashcards,
  listStudio,
  loadStudioItem,
  updateStudioProgress,
  type StudioItem,
  type StudioKind,
  type StudioProgress,
  type StudioSummary,
} from '@/lib/api/studio';
import { useConceptsStore } from './concepts';
import { useStudioJobs, type StudioJob } from './studioJobs';

/** Newest first. */
const byNewest = (a: StudioSummary, b: StudioSummary) => b.created.localeCompare(a.created);

/** Puts an item in the list (replacing an older copy), newest first. */
export function withSummary(items: StudioSummary[], item: StudioSummary): StudioSummary[] {
  const { id, kind, title, created } = item;
  return [{ id, kind, title, created }, ...items.filter((i) => i.id !== id)].sort(byNewest);
}

interface StudioState {
  /** The notebook the studio is showing. */
  notebookId: string | null;
  items: StudioSummary[];
  /** The item open in place of the chat. */
  item: StudioItem | null;
  /** The notebook's notes are open in place of the chat. */
  notesOpen: boolean;
  /** The kind whose settings sheet is open. */
  sheet: StudioKind | null;
  /** Topic the open sheet starts with. */
  sheetTopic: string;
  /** i18n key of the last failure. */
  error: string | null;
  enter: (notebookId: string) => Promise<void>;
  leave: () => void;
  setNotesOpen: (open: boolean) => void;
  setSheet: (kind: StudioKind | null, topic?: string) => void;
  generate: (kind: StudioKind, topic: string, count: number | null) => Promise<void>;
  open: (itemId: string) => Promise<void>;
  close: () => void;
  remove: (itemId: string) => Promise<void>;
  /** Adds keys to the open item's progress and saves it. */
  saveProgress: (progress: StudioProgress) => Promise<void>;
  /** Turns cards into concepts for the Review sessions; resolves with the number added. */
  keep: (indexes: number[]) => Promise<number>;
}

// Each run takes a number; what an older one brings back is dropped.
let seq = 0;

/** A finished job lands in the list of its notebook when that is the one on screen. */
function land(job: StudioJob) {
  if (!job.summary || useStudioStore.getState().notebookId !== job.notebookId) return;
  const { summary } = job;
  useStudioStore.setState((s) => ({ items: withSummary(s.items, summary) }));
}

export const useStudioStore = create<StudioState>((set, get) => ({
  notebookId: null,
  items: [],
  item: null,
  notesOpen: false,
  sheet: null,
  sheetTopic: '',
  error: null,

  enter: async (notebookId) => {
    get().leave();
    const mine = ++seq;
    set({ notebookId });
    try {
      const listed = [...((await listStudio(notebookId)) ?? [])];
      // Items that landed while the list was loading are already in `items`: keep them.
      if (mine === seq)
        set((s) => ({
          items: s.items.reduce((all, i) => withSummary(all, i), listed.sort(byNewest)),
        }));
    } catch (error) {
      if (mine === seq) set({ error: notebookErrorKey(error) });
    }
  },

  leave: () => {
    // Generations keep running: their jobs belong to no screen.
    seq += 1;
    set({
      notebookId: null,
      items: [],
      item: null,
      notesOpen: false,
      sheet: null,
      error: null,
    });
  },

  setNotesOpen: (notesOpen) => set((s) => ({ notesOpen, item: notesOpen ? null : s.item })),

  setSheet: (sheet, topic = '') => set({ sheet, sheetTopic: topic }),

  generate: async (kind, topic, count) => {
    const { notebookId } = get();
    if (!notebookId) return;
    const mine = seq;
    set({ sheet: null, error: null });
    const job = await useStudioJobs.getState().start(notebookId, kind, topic, count);
    // Show the result only to someone still looking at where it was asked for.
    const { item, notesOpen } = get();
    if (job?.itemId && mine === seq && !item && !notesOpen) await get().open(job.itemId);
  },

  open: async (itemId) => {
    const { notebookId } = get();
    if (!notebookId) return;
    const mine = seq;
    try {
      const item = await loadStudioItem(notebookId, itemId);
      if (mine === seq && item) set({ item, notesOpen: false, error: null });
    } catch (error) {
      if (mine === seq) set({ error: notebookErrorKey(error) });
    }
  },

  close: () => set({ item: null }),

  remove: async (itemId) => {
    const { notebookId } = get();
    if (!notebookId) return;
    try {
      await deleteStudioItem(notebookId, itemId);
    } catch (error) {
      set({ error: notebookErrorKey(error) });
      return;
    }
    set((s) => ({
      items: s.items.filter((i) => i.id !== itemId),
      item: s.item?.id === itemId ? null : s.item,
    }));
  },

  saveProgress: async (progress) => {
    const { notebookId, item } = get();
    if (!notebookId || !item) return;
    // The command replaces the whole object, and `kept` is the core's: keep what is there.
    const merged = { ...item.progress, ...progress };
    // The shape depends on the kind of the open item, which the caller knows.
    set({ item: { ...item, progress: merged } as StudioItem });
    try {
      await updateStudioProgress(notebookId, item.id, merged);
    } catch (error) {
      set({ error: notebookErrorKey(error) });
    }
  },

  keep: async (indexes) => {
    const { notebookId, item } = get();
    if (!notebookId || !item || indexes.length === 0) return 0;
    try {
      const concepts = await keepFlashcards(notebookId, item.id, indexes);
      void useConceptsStore.getState().loadConcepts();
      // The core records `kept` in the progress; read it back.
      const fresh = await loadStudioItem(notebookId, item.id);
      if (fresh && get().item?.id === fresh.id) set({ item: fresh });
      return concepts?.length ?? 0;
    } catch (error) {
      set({ error: notebookErrorKey(error) });
      return 0;
    }
  },
}));

useStudioJobs.subscribe((state, prev) => {
  for (const job of Object.values(state.jobs)) {
    if (job.status === 'done' && prev.jobs[job.requestId]?.status !== 'done') land(job);
  }
});
