import { create } from 'zustand';
import { cancelChat } from '@/lib/api/ai';
import { notebookErrorKey } from '@/lib/api/notebooks';
import {
  deleteStudioItem,
  keepFlashcards,
  listStudio,
  loadStudioItem,
  studioGenerate,
  updateStudioProgress,
  type StudioItem,
  type StudioKind,
  type StudioProgress,
  type StudioSummary,
} from '@/lib/api/studio';
import { useConceptsStore } from './concepts';

/** Newest first. */
const byNewest = (a: StudioSummary, b: StudioSummary) => b.created.localeCompare(a.created);

/** Puts an item in the list (replacing an older copy), newest first. */
export function withSummary(items: StudioSummary[], item: StudioSummary): StudioSummary[] {
  const { id, kind, title, created } = item;
  return [{ id, kind, title, created }, ...items.filter((i) => i.id !== id)].sort(byNewest);
}

let requestCount = 0;
const newRequestId = () => `studio-${Date.now().toString(36)}-${++requestCount}`;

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
  generating: { kind: StudioKind; requestId: string } | null;
  /** i18n key of the last failure. */
  error: string | null;
  enter: (notebookId: string) => Promise<void>;
  leave: () => void;
  setNotesOpen: (open: boolean) => void;
  setSheet: (kind: StudioKind | null, topic?: string) => void;
  generate: (kind: StudioKind, topic: string, count: number | null) => Promise<void>;
  stop: () => void;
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

export const useStudioStore = create<StudioState>((set, get) => ({
  notebookId: null,
  items: [],
  item: null,
  notesOpen: false,
  sheet: null,
  sheetTopic: '',
  generating: null,
  error: null,

  enter: async (notebookId) => {
    get().leave();
    const mine = ++seq;
    set({ notebookId });
    try {
      const items = [...((await listStudio(notebookId)) ?? [])].sort(byNewest);
      if (mine === seq) set({ items });
    } catch (error) {
      if (mine === seq) set({ error: notebookErrorKey(error) });
    }
  },

  leave: () => {
    const { generating } = get();
    seq += 1;
    if (generating) void cancelChat(generating.requestId).catch(() => undefined);
    set({
      notebookId: null,
      items: [],
      item: null,
      notesOpen: false,
      sheet: null,
      generating: null,
      error: null,
    });
  },

  setNotesOpen: (notesOpen) => set((s) => ({ notesOpen, item: notesOpen ? null : s.item })),

  setSheet: (sheet, topic = '') => set({ sheet, sheetTopic: topic }),

  generate: async (kind, topic, count) => {
    const { notebookId, generating } = get();
    if (!notebookId || generating) return;
    const mine = seq;
    const requestId = newRequestId();
    set({ generating: { kind, requestId }, sheet: null, error: null });
    try {
      const item = await studioGenerate({
        notebookId,
        kind,
        topic: topic.trim() || null,
        count,
        sourceIds: null,
        requestId,
      });
      if (mine !== seq) return;
      if (item) set((s) => ({ item, notesOpen: false, items: withSummary(s.items, item) }));
      else set({ error: 'notebooks.unavailable' });
    } catch (error) {
      // Stopping is a choice, not a failure.
      if (mine === seq && error !== 'cancelled') set({ error: notebookErrorKey(error) });
    } finally {
      if (mine === seq) set({ generating: null });
    }
  },

  stop: () => {
    const { generating } = get();
    if (generating) void cancelChat(generating.requestId).catch(() => undefined);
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
