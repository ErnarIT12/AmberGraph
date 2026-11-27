import { create } from 'zustand';
import { cancelChat } from '@/lib/api/ai';
import {
  createNotebook,
  deleteChat,
  listChats,
  listNotebooks,
  listRecentChats,
  loadChat,
  notebookErrorKey,
  tutorSend,
  updateNotebook,
  type ChatMode,
  type ChatSummary,
  type Notebook,
  type NotebookPatch,
  type RecentChat,
  type Source,
  type Turn,
  type TutorEvent,
} from '@/lib/api/notebooks';
import { isTauri } from '@/lib/tauri';
import { appendNote } from '@/screens/notebooks/noteEntry';
import { noneSelected } from '@/screens/notebooks/selection';
import { useAppStore } from './app';
import { useSessionStore } from './session';

/** The tutor's answer while it streams. */
export interface LiveReply {
  requestId: string;
  text: string;
  sources: Source[];
}

/** Folds one streamed event into the reply being built; `done` and `error` are the store's job. */
export function applyTutorEvent(live: LiveReply, event: TutorEvent): LiveReply {
  if (event.type === 'sources') return { ...live, sources: event.items };
  if (event.type === 'delta') return { ...live, text: live.text + event.text };
  return live;
}

/** Appends the reply as a tutor turn; an empty reply adds nothing. */
function commit(turns: Turn[], live: LiveReply | null): Turn[] {
  if (!live || !live.text.trim()) return turns;
  return [...turns, { role: 'tutor', text: live.text, sources: live.sources }];
}

/** Newest first. */
const byNewest = (a: ChatSummary, b: ChatSummary) => b.created.localeCompare(a.created);

/** Chats the home screen lists. */
const RECENT_LIMIT = 6;

let requestCount = 0;
const newRequestId = () => `tutor-${Date.now().toString(36)}-${++requestCount}`;

interface NotebooksState {
  /** The first load has finished (immediately outside Tauri). */
  loaded: boolean;
  notebooks: Notebook[];
  /** i18n key of the last failure of a notebook command. */
  error: string | null;
  /** A notebook was created outside the desktop app. */
  unavailable: boolean;
  /** The new-notebook sheet is open. */
  creating: boolean;
  /** What the home search field filters notebooks by. */
  query: string;
  /** The newest chats across notebooks, for the home screen. */
  recent: RecentChat[];
  openId: string | null;
  chats: ChatSummary[];
  /** Null is a chat that does not exist yet: the next message creates it. */
  chatId: string | null;
  turns: Turn[];
  chatLoading: boolean;
  live: LiveReply | null;
  /** From the moment a message is sent until the backend has answered the command. */
  sending: boolean;
  /** i18n key of why the last message got no answer. */
  sendError: string | null;
  /** Mode of the open chat; a new chat starts in the last one used. */
  mode: ChatMode;
  setMode: (mode: ChatMode) => void;
  setCreating: (creating: boolean) => void;
  setQuery: (query: string) => void;
  load: () => Promise<void>;
  loadRecent: () => Promise<void>;
  create: (title: string, goal?: string, examDate?: string | null) => Promise<Notebook | null>;
  /** Switches sources on or off at once; reverts and returns an i18n key if it fails. */
  setExcluded: (id: string, excluded: string[]) => Promise<string | null>;
  /** Appends an entry to the notebook's notes, one at a time; resolves with an i18n error key or null. */
  addNote: (id: string, entry: string) => Promise<string | null>;
  /** Resolves with an i18n error key, or null on success. */
  update: (id: string, patch: NotebookPatch) => Promise<string | null>;
  open: (id: string) => Promise<void>;
  /** Opens a notebook with one of its chats showing. */
  openChat: (notebookId: string, chatId: string) => Promise<void>;
  close: () => void;
  newChat: () => void;
  switchChat: (chatId: string) => Promise<void>;
  removeChat: (chatId: string) => Promise<void>;
  send: (message: string) => Promise<void>;
  stop: () => void;
}

// Each send and each chat load takes a number; results of an older one are dropped.
let runSeq = 0;
let loadSeq = 0;
// Per notebook: the newest requested exclusion list, the last one the backend accepted, and the
// queue of patches.
const latest = new Map<string, string[]>();
const confirmed = new Map<string, string[]>();
const noteChains = new Map<string, Promise<string | null>>();
const queued = new Map<string, number>();
const chains = new Map<string, Promise<string | null>>();
// A reply that keeps streaming while its chat is not on screen, keyed by "notebook:chat". The
// backend saves it when it is done; coming back to the chat picks the stream up again.
interface Detached {
  run: number;
  question: string;
  live: LiveReply;
}
const detached = new Map<string, Detached>();
/** The reply on screen: which chat it belongs to and what was asked. */
let current: { key: string | null; question: string } | null = null;

export const useNotebooksStore = create<NotebooksState>((set, get) => {
  /** Leaves the running reply behind: it keeps streaming into a buffer and the backend saves it. */
  function abandonReply() {
    const { live } = get();
    if (live && current?.key) {
      detached.set(current.key, { run: runSeq, question: current.question, live });
    }
    runSeq += 1;
    set({ live: null, sending: false, sendError: null });
  }

  /** Coming back to a chat whose reply is still streaming: show it again. */
  function reattach(key: string, turns: Turn[]): boolean {
    const back = detached.get(key);
    if (!back) return false;
    detached.delete(key);
    runSeq = back.run;
    current = { key, question: back.question };
    set({
      turns: [...turns, { role: 'user', text: back.question, sources: [] }],
      live: back.live,
      sending: true,
    });
    return true;
  }

  const replace = (notebook: Notebook) =>
    set((s) => ({ notebooks: s.notebooks.map((n) => (n.id === notebook.id ? notebook : n)) }));

  async function loadInto(notebookId: string, chatId: string, seq: number) {
    set({ chatId, turns: [], chatLoading: true });
    try {
      const chat = await loadChat(notebookId, chatId);
      if (seq === loadSeq) {
        set({ turns: chat?.turns ?? [], chatLoading: false, ...(chat ? { mode: chat.mode } : {}) });
        reattach(`${notebookId}:${chatId}`, chat?.turns ?? []);
      }
    } catch (error) {
      if (seq === loadSeq) set({ chatLoading: false, sendError: notebookErrorKey(error) });
    }
  }

  return {
    loaded: false,
    notebooks: [],
    error: null,
    unavailable: false,
    creating: false,
    query: '',
    recent: [],
    openId: null,
    chats: [],
    chatId: null,
    turns: [],
    chatLoading: false,
    live: null,
    sending: false,
    sendError: null,
    mode: 'tutor',

    setMode: (mode) => set({ mode }),

    setCreating: (creating) => set({ creating, unavailable: false }),

    setQuery: (query) => set({ query }),

    load: async () => {
      try {
        set({ notebooks: (await listNotebooks()) ?? [], error: null });
      } catch (error) {
        set({ error: notebookErrorKey(error) });
      } finally {
        set({ loaded: true });
      }
    },

    loadRecent: async () => {
      try {
        set({ recent: (await listRecentChats(RECENT_LIMIT)) ?? [] });
      } catch {
        set({ recent: [] });
      }
    },

    create: async (title, goal = '', examDate = null) => {
      if (!isTauri()) {
        set({ unavailable: true });
        return null;
      }
      try {
        let notebook = await createNotebook(title.trim());
        if (notebook && (goal.trim() || examDate)) {
          notebook =
            (await updateNotebook(notebook.id, { goal: goal.trim(), exam_date: examDate })) ??
            notebook;
        }
        if (notebook) set((s) => ({ notebooks: [...s.notebooks, notebook], error: null }));
        return notebook;
      } catch (error) {
        set({ error: notebookErrorKey(error) });
        return null;
      }
    },

    update: async (id, patch) => {
      try {
        const notebook = await updateNotebook(id, patch);
        if (notebook) replace(notebook);
        return null;
      } catch (error) {
        return notebookErrorKey(error);
      }
    },

    setExcluded: async (id, excluded) => {
      const current = get().notebooks.find((n) => n.id === id);
      if (!current) return null;
      if (!queued.get(id)) confirmed.set(id, current.excluded_sources);
      queued.set(id, (queued.get(id) ?? 0) + 1);
      latest.set(id, excluded);
      replace({ ...current, excluded_sources: excluded });
      // One patch at a time per notebook, so a slow one never lands after a newer one.
      const run = (chains.get(id) ?? Promise.resolve()).then(async () => {
        const error =
          latest.get(id) === excluded
            ? await get().update(id, { excluded_sources: excluded })
            : null;
        queued.set(id, (queued.get(id) ?? 1) - 1);
        if (!error) confirmed.set(id, excluded);
        else if (latest.get(id) === excluded) {
          const now = get().notebooks.find((n) => n.id === id);
          if (now) replace({ ...now, excluded_sources: confirmed.get(id) ?? [] });
        }
        return error;
      });
      chains.set(id, run);
      return run;
    },

    addNote: (id, entry) => {
      const run = (noteChains.get(id) ?? Promise.resolve()).then(async () => {
        const notes = get().notebooks.find((n) => n.id === id)?.notes ?? '';
        const next = appendNote(notes, entry);
        if (next === null) return 'notebooks.actions.tooLong';
        return get().update(id, { notes: next });
      });
      noteChains.set(id, run);
      return run;
    },

    open: async (id) => {
      abandonReply();
      useSessionStore.getState().close();
      const seq = ++loadSeq;
      set({ openId: id, chats: [], chatId: null, turns: [], chatLoading: true });
      try {
        const chats = [...((await listChats(id)) ?? [])].sort(byNewest);
        if (seq !== loadSeq) return;
        set({ chats });
        if (chats[0]) await loadInto(id, chats[0].id, seq);
        else set({ chatLoading: false });
      } catch (error) {
        if (seq === loadSeq) set({ chatLoading: false, sendError: notebookErrorKey(error) });
      }
    },

    openChat: async (notebookId, chatId) => {
      await get().open(notebookId);
      if (get().openId === notebookId) await get().switchChat(chatId);
    },

    close: () => {
      abandonReply();
      useSessionStore.getState().close();
      loadSeq += 1;
      set({ openId: null, chats: [], chatId: null, turns: [], chatLoading: false });
    },

    newChat: () => {
      abandonReply();
      loadSeq += 1;
      set({ chatId: null, turns: [], chatLoading: false });
    },

    switchChat: async (chatId) => {
      const { openId } = get();
      if (!openId || chatId === get().chatId) return;
      abandonReply();
      await loadInto(openId, chatId, ++loadSeq);
    },

    removeChat: async (chatId) => {
      const { openId } = get();
      if (!openId) return;
      if (get().chatId === chatId) get().stop();
      try {
        await deleteChat(openId, chatId);
      } catch (error) {
        set({ sendError: notebookErrorKey(error) });
        return;
      }
      set((s) => ({ chats: s.chats.filter((c) => c.id !== chatId) }));
      if (get().chatId === chatId) get().newChat();
    },

    send: async (message) => {
      const text = message.trim();
      const { openId, chatId, sending, mode } = get();
      if (!text || !openId || sending) return;
      const nb = get().notebooks.find((n) => n.id === openId);
      if (nb && noneSelected(nb)) {
        set({ sendError: 'notebooks.chat.selectSources' });
        return;
      }
      const run = ++runSeq;
      const requestId = newRequestId();
      const key = chatId ? `${openId}:${chatId}` : null;
      current = { key, question: text };
      set((s) => ({
        turns: [...s.turns, { role: 'user', text, sources: [] }],
        live: { requestId, text: '', sources: [] },
        sending: true,
        sendError: null,
      }));
      const finish = () => set((s) => ({ turns: commit(s.turns, s.live), live: null }));
      // A reply that was left behind: keep its text, and tidy up when it ends.
      const background = (event: TutorEvent) => {
        const back = key ? detached.get(key) : undefined;
        if (back?.run !== run) return;
        if (event.type === 'sources' || event.type === 'delta') {
          back.live = applyTutorEvent(back.live, event);
        }
      };
      const settled = () => {
        if (key) detached.delete(key);
        void get().loadRecent();
        // Someone came back to this chat just as it ended: show what was saved.
        if (key && key === `${get().openId}:${get().chatId}`) {
          void loadInto(openId, get().chatId ?? '', ++loadSeq);
        }
      };
      const onEvent = (event: TutorEvent) => {
        if (run !== runSeq) return background(event);
        if (event.type === 'done') finish();
        else if (event.type === 'error') {
          finish();
          set({ sendError: notebookErrorKey(event.error) });
        } else set((s) => (s.live ? { live: applyTutorEvent(s.live, event) } : {}));
      };
      try {
        const summary = await tutorSend(
          { notebookId: openId, chatId, message: text, sourceIds: null, mode, requestId },
          onEvent,
        );
        if (run !== runSeq) return settled();
        finish();
        if (summary) {
          set((s) => ({
            chatId: summary.id,
            chats: [summary, ...s.chats.filter((c) => c.id !== summary.id)].sort(byNewest),
          }));
        }
        // The tutor may have learned a preference from this exchange.
        void listNotebooks()
          .then((all) => {
            const fresh = all?.find((n) => n.id === openId);
            if (fresh) replace(fresh);
          })
          .catch(() => undefined);
      } catch (error) {
        if (run !== runSeq) return settled();
        finish();
        // Stopping before the first word is a choice, not a failure.
        if (error !== 'cancelled') set({ sendError: notebookErrorKey(error) });
      } finally {
        if (run === runSeq) set({ sending: false });
      }
    },

    stop: () => {
      const { live } = get();
      if (live) void cancelChat(live.requestId).catch(() => undefined);
    },
  };
});

// Choosing Notebooks again (sidebar, palette) while inside one returns to the notebook list.
useAppStore.subscribe((state, previous) => {
  if (
    state.navCount !== previous.navCount &&
    state.route === 'notebooks' &&
    previous.route === 'notebooks'
  ) {
    useNotebooksStore.getState().close();
  }
});
