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
  /** Composer text not sent yet, per notebook and chat; read it with `currentDraft`. */
  drafts: Record<string, string>;
  /** Sets the composer text of the chat on screen. */
  setDraft: (text: string) => void;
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
  /** Sends `message`, or else the composer text; a message that is not saved goes back there. */
  send: (message?: string) => Promise<void>;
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
// Every reply still streaming. One whose chat is not on screen keeps running into its record; the
// backend saves it when it is done, and coming back to the chat picks the stream up again. A reply
// in a brand-new chat has no chat id until it is saved, so it belongs to its notebook's draft chat.
interface RunRecord {
  notebookId: string;
  chatId: string | null;
  question: Turn;
  live: LiveReply;
}
const runs = new Map<number, RunRecord>();
/** The run whose events reach the screen; `runSeq` itself only ever grows. */
let activeRun: number | null = null;

const draftKey = (notebook: string | null, chat: string | null) => `${notebook}/${chat ?? ''}`;
/** What is typed but not sent in the chat on screen. */
export const currentDraft = (s: NotebooksState) => s.drafts[draftKey(s.openId, s.chatId)] ?? '';

/** The drafts with the one under `from`, if any, moved to `to`. */
function moveDraft(drafts: Record<string, string>, from: string, to: string) {
  const { [from]: text, ...rest } = drafts;
  return text ? { ...rest, [to]: text } : rest;
}

function runOf(notebookId: string, chatId: string | null): [number, RunRecord] | undefined {
  for (const entry of runs) {
    if (entry[1].notebookId === notebookId && entry[1].chatId === chatId) return entry;
  }
  return undefined;
}

export const useNotebooksStore = create<NotebooksState>((set, get) => {
  /** Leaves the running reply behind: it keeps streaming into its record. */
  function abandonReply() {
    activeRun = null;
    set({ live: null, sending: false, sendError: null });
  }

  /** Coming back to a chat whose reply is still streaming: show it again. */
  function reattach(notebookId: string, chatId: string | null, turns: Turn[]): boolean {
    const found = runOf(notebookId, chatId);
    if (!found) return false;
    const [run, rec] = found;
    activeRun = run;
    set({
      turns: [...turns, rec.question],
      live: rec.live,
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
        reattach(notebookId, chatId, chat?.turns ?? []);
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
    drafts: {},
    setDraft: (text) =>
      set((s) => ({ drafts: { ...s.drafts, [draftKey(s.openId, s.chatId)]: text } })),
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
        if (reattach(id, null, [])) set({ chatLoading: false });
        else if (chats[0]) await loadInto(id, chats[0].id, seq);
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
      const { openId } = get();
      abandonReply();
      loadSeq += 1;
      set({ chatId: null, turns: [], chatLoading: false });
      // A first reply still on its way is this notebook's new chat: show it, not an empty one.
      if (openId) reattach(openId, null, []);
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
      const cancel = (rec: RunRecord) => void cancelChat(rec.live.requestId).catch(() => undefined);
      const running = runOf(openId, chatId);
      if (running) cancel(running[1]);
      try {
        await deleteChat(openId, chatId);
      } catch (error) {
        // The error is for the notebook it happened in, not for one opened since.
        if (get().openId === openId) set({ sendError: notebookErrorKey(error) });
        return;
      }
      // A reply is forgotten only once its chat is gone: had the delete failed, it would end like
      // any other. One that started in the meantime goes too.
      const late = runOf(openId, chatId);
      if (late) {
        if (late[0] !== running?.[0]) cancel(late[1]);
        runs.delete(late[0]);
      }
      set((s) => {
        const drafts = { ...s.drafts };
        delete drafts[draftKey(openId, chatId)];
        return { drafts };
      });
      if (get().openId !== openId) return;
      set((s) => ({ chats: s.chats.filter((c) => c.id !== chatId) }));
      if (get().chatId === chatId) get().newChat();
    },

    send: async (message) => {
      const original = message ?? currentDraft(get());
      const text = original.trim();
      const { openId, chatId, sending, mode } = get();
      if (!text || !openId || sending) return;
      // Its reply is still on the way (the chat was only just opened again). That holds for a
      // new chat too, whose reply is not on screen yet.
      if (runOf(openId, chatId)) return;
      const nb = get().notebooks.find((n) => n.id === openId);
      if (nb && noneSelected(nb)) {
        set({ sendError: 'notebooks.chat.selectSources' });
        return;
      }
      const run = ++runSeq;
      activeRun = run;
      const requestId = newRequestId();
      const key = draftKey(openId, chatId);
      const rec: RunRecord = {
        notebookId: openId,
        chatId,
        question: { role: 'user', text, sources: [] },
        live: { requestId, text: '', sources: [] },
      };
      runs.set(run, rec);
      set((s) => ({
        turns: [...s.turns, rec.question],
        ...(message === undefined ? { drafts: { ...s.drafts, [key]: '' } } : {}),
        live: rec.live,
        sending: true,
        sendError: null,
      }));
      /** A saved reply becomes a turn. Recover unsaved input even if its chat is off screen. */
      const conclude = (unsaved: boolean, errorKey?: string) => {
        if (!runs.delete(run)) return;
        if (unsaved) {
          set((s) => ({
            drafts: { ...s.drafts, [key]: [original, s.drafts[key]].filter(Boolean).join('\n') },
          }));
        }
        if (activeRun !== run) return;
        set((s) => ({
          turns: unsaved
            ? s.turns.filter((turn) => turn !== rec.question)
            : commit(s.turns, s.live),
          live: null,
          ...(errorKey ? { sendError: errorKey } : {}),
        }));
      };
      const onEvent = (event: TutorEvent) => {
        if (!runs.has(run)) return;
        if (event.type === 'done')
          conclude(event.stop_reason === 'cancelled' && !rec.live.text.trim());
        else if (event.type === 'error') conclude(true, notebookErrorKey(event.error));
        else {
          rec.live = applyTutorEvent(rec.live, event);
          if (activeRun === run) set({ live: rec.live });
        }
      };
      /** A reply that ended while its chat was away: show what the backend saved. */
      const settleAway = async (summary: ChatSummary | null) => {
        // A new chat saved while away has its id now, and what was typed for it goes along.
        if (chatId === null && summary) {
          set((s) => ({ drafts: moveDraft(s.drafts, key, draftKey(openId, summary.id)) }));
        }
        void get().loadRecent();
        if (get().openId !== openId) return;
        const chats = [...((await listChats(openId)) ?? [])].sort(byNewest);
        if (get().openId !== openId) return;
        set({ chats });
        const viewing = get().chatId;
        // Looking at that chat (or the empty draft it came from) with nothing else running.
        if (activeRun === null && (viewing === chatId || (chatId === null && viewing === null))) {
          const id = chatId ?? summary?.id;
          if (id) await loadInto(openId, id, ++loadSeq);
        }
      };
      try {
        const summary = await tutorSend(
          { notebookId: openId, chatId, message: text, sourceIds: null, mode, requestId },
          onEvent,
        );
        conclude(!summary);
        if (activeRun !== run) return await settleAway(summary).catch(() => undefined);
        if (summary) {
          set((s) => ({
            // The first exchange gives this chat, and what is typed for it next, an id.
            ...(chatId === null
              ? { drafts: moveDraft(s.drafts, key, draftKey(openId, summary.id)) }
              : {}),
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
        conclude(true, error === 'cancelled' ? undefined : notebookErrorKey(error));
        // Stopping before the first word is a choice, not a failure.
        if (activeRun !== run) await settleAway(null).catch(() => undefined);
      } finally {
        if (activeRun === run) {
          activeRun = null;
          set({ sending: false });
        }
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
