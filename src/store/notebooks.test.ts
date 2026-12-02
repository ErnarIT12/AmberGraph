import { mockIPC } from '@tauri-apps/api/mocks';
import type { Channel } from '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Chat, ChatSummary, Notebook, Source, TutorEvent } from '@/lib/api/notebooks';
import { resetTauri } from '@/test/tauri';
import { applyTutorEvent, currentDraft, useNotebooksStore, type LiveReply } from './notebooks';

const initial = useNotebooksStore.getState();

const NOTEBOOK: Notebook = {
  id: 'nb',
  title: 'Calculus',
  goal: '',
  exam_date: null,
  sources: ['calc'],
  excluded_sources: [],
  preferences: ['short sessions', 'examples first'],
  notes: '',
  path: 'Notebooks/Calculus',
  created: '2026-11-01T10:00:00Z',
  updated: '2026-11-02T10:00:00Z',
};
const SOURCE: Source = {
  n: 1,
  document_id: 'calc',
  title: 'Calculus notes',
  quote: 'The derivative measures how fast a function changes.',
  start_utf16: 50,
  end_utf16: 100,
};
const OLD: ChatSummary = {
  id: 'c-old',
  title: 'Limits',
  created: '2026-11-01T10:00',
  mode: 'tutor',
};
const NEW: ChatSummary = {
  id: 'c-new',
  title: 'Derivatives',
  created: '2026-11-20T10:00',
  mode: 'tutor',
};

interface Internals {
  runCallback: (id: number, data: unknown) => void;
}

/** Fakes the Rust side. `send` events are pushed by the test, which also settles the command. */
function fakeBackend(
  chats: Record<string, Chat> = {},
  loadDelays: Record<string, Promise<void>> = {},
  /** What deleting a chat does: returns when it is done, or throws (or rejects) an error code. */
  onDelete: () => unknown = () => null,
) {
  const calls: Array<{ cmd: string; args: Record<string, unknown> | undefined }> = [];
  let emit: (event: TutorEvent) => void = () => undefined;
  let settle: (summary: ChatSummary | Error) => void = () => undefined;
  let notebook = NOTEBOOK;
  const emitters: Array<(event: TutorEvent) => void> = [];
  const settlers: Array<(summary: ChatSummary | Error) => void> = [];
  mockIPC((cmd, rawArgs) => {
    const args = rawArgs as Record<string, unknown> | undefined;
    calls.push({ cmd, args });
    switch (cmd) {
      case 'list_notebooks':
        return [notebook];
      case 'create_notebook':
        return { ...NOTEBOOK, id: 'n2', title: args?.title };
      case 'update_notebook':
        notebook = { ...notebook, id: args?.id as string, ...(args?.patch as object) };
        return notebook;
      case 'list_chats':
        return [OLD, NEW];
      case 'list_recent_chats':
        return [
          { notebook_id: 'nb', notebook_title: 'Calculus', chat: NEW },
          { notebook_id: 'nb', notebook_title: 'Calculus', chat: OLD },
        ];
      case 'load_chat': {
        const id = args?.chatId as string;
        return (loadDelays[id] ?? Promise.resolve()).then(() => chats[id]);
      }
      case 'delete_chat':
        return onDelete();
      case 'cancel_chat':
        return null;
      case 'tutor_send': {
        const channel = args?.onEvent as Channel<TutorEvent>;
        const internals = (window as unknown as { __TAURI_INTERNALS__: Internals })
          .__TAURI_INTERNALS__;
        let own = 0;
        emit = (message) => internals.runCallback(channel.id, { message, index: own++ });
        emitters.push(emit);
        return new Promise((resolve, reject) => {
          settle = (result) => (result instanceof Error ? reject(result.message) : resolve(result));
          settlers.push(settle);
        });
      }
      default:
        return null;
    }
  });
  return {
    calls,
    callsTo: (cmd: string) => calls.filter((c) => c.cmd === cmd),
    emit: (event: TutorEvent) => emit(event),
    settle: (summary: ChatSummary | Error) => settle(summary),
    /** The n-th `tutor_send` of the test. */
    emitAt: (n: number, event: TutorEvent) => emitters[n]?.(event),
    settleAt: (n: number, summary: ChatSummary | Error) => settlers[n]?.(summary),
  };
}

const chat = (id: string, text: string): Chat => ({
  id,
  title: id,
  created: '2026-11-01T10:00',
  mode: 'tutor',
  turns: [{ role: 'user', text, sources: [] }],
});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => useNotebooksStore.setState(initial, true));
afterEach(resetTauri);

describe('applyTutorEvent', () => {
  const live: LiveReply = { requestId: 'r', text: 'The ', sources: [] };

  it('appends deltas and replaces sources', () => {
    const grown = applyTutorEvent(live, { type: 'delta', text: 'slope' });
    expect(grown.text).toBe('The slope');
    expect(applyTutorEvent(grown, { type: 'sources', items: [SOURCE] }).sources).toEqual([SOURCE]);
  });

  it('leaves the reply alone for done and error', () => {
    expect(applyTutorEvent(live, { type: 'done', stop_reason: 'end_turn' })).toBe(live);
    expect(applyTutorEvent(live, { type: 'error', error: 'offline' })).toBe(live);
  });
});

describe('notebooks store', () => {
  it('sends the chosen mode, and a loaded chat brings its own', async () => {
    const backend = fakeBackend({ 'c-new': { ...chat('c-new', 'Hi'), mode: 'reference' } });
    await useNotebooksStore.getState().open('nb');
    expect(useNotebooksStore.getState().mode).toBe('reference');
    useNotebooksStore.getState().newChat();
    expect(useNotebooksStore.getState().mode).toBe('reference');
    useNotebooksStore.getState().setMode('tutor');
    const sending = useNotebooksStore.getState().send('Why?');
    await tick();
    expect(backend.callsTo('tutor_send')[0]?.args).toMatchObject({
      mode: 'tutor',
      sourceIds: null,
    });
    backend.settle(NEW);
    await sending;
  });

  it('serialises quick source toggles so the newest list always wins', async () => {
    const sent: string[][] = [];
    const releases: Array<() => void> = [];
    mockIPC((cmd, rawArgs) => {
      const args = rawArgs as Record<string, unknown> | undefined;
      if (cmd === 'list_notebooks') return [NOTEBOOK];
      if (cmd !== 'update_notebook') return null;
      const patch = args?.patch as { excluded_sources: string[] };
      sent.push(patch.excluded_sources);
      return new Promise((resolve) =>
        releases.push(() => resolve({ ...NOTEBOOK, excluded_sources: patch.excluded_sources })),
      );
    });
    const store = useNotebooksStore.getState();
    await store.load();
    const first = store.setExcluded('nb', ['calc']);
    await tick();
    const second = store.setExcluded('nb', []);
    await tick();
    // The second waits for the first.
    expect(sent).toEqual([['calc']]);
    releases[0]?.();
    await first;
    await tick();
    expect(sent).toEqual([['calc'], []]);
    releases[1]?.();
    await second;
    expect(useNotebooksStore.getState().notebooks[0]?.excluded_sources).toEqual([]);
  });

  it('refuses to send when every source is switched off', async () => {
    const backend = fakeBackend();
    useNotebooksStore.setState({
      notebooks: [{ ...NOTEBOOK, excluded_sources: ['calc'] }],
      openId: 'nb',
    });
    await useNotebooksStore.getState().send('Hi');
    expect(backend.callsTo('tutor_send')).toHaveLength(0);
    expect(useNotebooksStore.getState().sendError).toBe('notebooks.chat.selectSources');
  });

  it('patches excluded sources through update', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().load();
    expect(
      await useNotebooksStore.getState().update('nb', { excluded_sources: ['calc'] }),
    ).toBeNull();
    expect(backend.callsTo('update_notebook')[0]?.args).toEqual({
      id: 'nb',
      patch: { excluded_sources: ['calc'] },
    });
    expect(useNotebooksStore.getState().notebooks[0]?.excluded_sources).toEqual(['calc']);
  });

  it('open lists the chats and shows the newest one', async () => {
    const backend = fakeBackend({ 'c-new': chat('c-new', 'What is a derivative?') });
    await useNotebooksStore.getState().open('nb');
    const s = useNotebooksStore.getState();
    expect(s.chats.map((c) => c.id)).toEqual(['c-new', 'c-old']);
    expect(s.chatId).toBe('c-new');
    expect(s.turns[0]?.text).toBe('What is a derivative?');
    expect(backend.callsTo('load_chat')[0]?.args).toEqual({ notebookId: 'nb', chatId: 'c-new' });
  });

  it('loads the six newest chats for the home screen', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().loadRecent();
    expect(backend.callsTo('list_recent_chats')[0]?.args).toEqual({ limit: 6 });
    expect(useNotebooksStore.getState().recent.map((r) => r.chat.id)).toEqual(['c-new', 'c-old']);
  });

  it('openChat opens the notebook with the chosen chat, not the newest', async () => {
    const backend = fakeBackend({ 'c-old': chat('c-old', 'What is a limit?') });
    await useNotebooksStore.getState().openChat('nb', 'c-old');
    const s = useNotebooksStore.getState();
    expect(s.openId).toBe('nb');
    expect(s.chatId).toBe('c-old');
    expect(s.turns[0]?.text).toBe('What is a limit?');
    expect(backend.callsTo('load_chat').at(-1)?.args).toEqual({
      notebookId: 'nb',
      chatId: 'c-old',
    });
  });

  it('streams a reply, commits it on done and learns the new chat id', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().open('nb');
    useNotebooksStore.getState().newChat();
    const sending = useNotebooksStore.getState().send('  Explain derivatives  ');
    await tick();

    let s = useNotebooksStore.getState();
    expect(s.sending).toBe(true);
    expect(s.turns).toEqual([{ role: 'user', text: 'Explain derivatives', sources: [] }]);
    const sent = backend.callsTo('tutor_send')[0]?.args;
    expect(sent).toMatchObject({
      notebookId: 'nb',
      chatId: null,
      message: 'Explain derivatives',
      sourceIds: null,
      mode: 'tutor',
    });

    backend.emit({ type: 'sources', items: [SOURCE] });
    backend.emit({ type: 'delta', text: 'It is the slope ' });
    backend.emit({ type: 'delta', text: 'of the tangent [1].' });
    useNotebooksStore.getState().setDraft('And integrals?');
    s = useNotebooksStore.getState();
    expect(s.live?.text).toBe('It is the slope of the tangent [1].');
    expect(s.live?.sources).toEqual([SOURCE]);

    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    s = useNotebooksStore.getState();
    expect(s.live).toBeNull();
    expect(s.sending).toBe(true);
    expect(s.turns[1]).toEqual({
      role: 'tutor',
      text: 'It is the slope of the tangent [1].',
      sources: [SOURCE],
    });

    backend.settle({
      id: 'c-3',
      title: 'Explain derivatives',
      created: '2026-11-26T09:00',
      mode: 'tutor',
    });
    await sending;
    s = useNotebooksStore.getState();
    expect(s.sending).toBe(false);
    expect(s.chatId).toBe('c-3');
    expect(s.chats[0]?.id).toBe('c-3');
    // The next message, typed while the first was answered, is still in the box.
    expect(currentDraft(s)).toBe('And integrals?');
    expect(backend.callsTo('list_notebooks').length).toBeGreaterThan(0);
  });

  it('ignores a second message while one is on its way', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().open('nb');
    const first = useNotebooksStore.getState().send('one');
    await tick();
    await useNotebooksStore.getState().send('two');
    expect(backend.callsTo('tutor_send')).toHaveLength(1);
    backend.settle(NEW);
    await first;
  });

  it('stop cancels the request and keeps what was said so far', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().open('nb');
    const sending = useNotebooksStore.getState().send('Go on');
    await tick();
    backend.emit({ type: 'delta', text: 'Half an ans' });
    const requestId = useNotebooksStore.getState().live?.requestId;

    useNotebooksStore.getState().stop();
    expect(backend.callsTo('cancel_chat')[0]?.args).toEqual({ requestId });
    backend.emit({ type: 'done', stop_reason: 'cancelled' });
    backend.settle(NEW);
    await sending;

    const s = useNotebooksStore.getState();
    expect(s.turns.at(-1)).toMatchObject({ role: 'tutor', text: 'Half an ans' });
    expect(s.sending).toBe(false);
  });

  it('an error after a delta rolls back the unsaved exchange and names the failure', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().open('nb');
    const sending = useNotebooksStore.getState().send('Hi');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    backend.emit({ type: 'error', error: 'offline' });
    backend.settle(new Error('offline'));
    await sending;
    const s = useNotebooksStore.getState();
    expect(s.sendError).toBe('settings.ai.error.offline');
    expect(s.turns).toEqual([]);
    expect(currentDraft(s)).toBe('Hi');
    expect(s.live).toBeNull();
  });

  it('stopping before the first word restores the exact draft and earlier turns quietly', async () => {
    const history = chat(NEW.id, 'Hi');
    const backend = fakeBackend({ [NEW.id]: history });
    await useNotebooksStore.getState().open('nb');
    useNotebooksStore.getState().setDraft('  Hi\n');
    const sending = useNotebooksStore.getState().send();
    await tick();
    expect(currentDraft(useNotebooksStore.getState())).toBe('');
    useNotebooksStore.getState().stop();
    backend.emit({ type: 'done', stop_reason: 'cancelled' });
    backend.settle(new Error('cancelled'));
    await sending;
    const s = useNotebooksStore.getState();
    expect(s.sendError).toBeNull();
    expect(s.turns).toEqual(history.turns);
    expect(currentDraft(s)).toBe('  Hi\n');
    expect(s.sending).toBe(false);
  });

  it('a command refused up front shows its error and no tutor turn', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().open('nb');
    const sending = useNotebooksStore.getState().send('Hi');
    await tick();
    backend.settle(new Error('no_model'));
    await sending;
    const s = useNotebooksStore.getState();
    expect(s.sendError).toBe('settings.ai.error.no_model');
    expect(s.turns).toEqual([]);
    expect(currentDraft(s)).toBe('Hi');
    expect(s.sending).toBe(false);
  });

  it('recovers a failed send in its own chat alongside edits made during the request', async () => {
    const backend = fakeBackend();
    const store = useNotebooksStore.getState;
    await store().open('nb');
    store().setDraft('First question');
    const sending = store().send();
    await tick();
    store().setDraft('Follow-up');
    await store().switchChat(OLD.id);
    store().setDraft('Another chat');
    backend.settle(new Error('offline'));
    await sending;
    expect(currentDraft(store())).toBe('Another chat');
    await store().switchChat(NEW.id);
    expect(currentDraft(store())).toBe('First question\nFollow-up');
    expect(store().turns).toEqual([]);
  });

  it('switching chats while streaming leaves the reply running, and coming back shows it', async () => {
    const backend = fakeBackend({
      'c-old': chat('c-old', 'Limits?'),
      [NEW.id]: chat(NEW.id, 'x'),
    });
    await useNotebooksStore.getState().open('nb');
    const sending = useNotebooksStore.getState().send('Hi');
    await tick();
    backend.emit({ type: 'delta', text: 'Partial' });

    await useNotebooksStore.getState().switchChat('c-old');
    expect(backend.callsTo('cancel_chat')).toHaveLength(0);
    backend.emit({ type: 'delta', text: ' more' });
    let s = useNotebooksStore.getState();
    expect(s.chatId).toBe('c-old');
    expect(s.live).toBeNull();
    expect(s.sending).toBe(false);
    expect(s.turns).toEqual(chat('c-old', 'Limits?').turns);

    await useNotebooksStore.getState().switchChat(NEW.id);
    s = useNotebooksStore.getState();
    expect(s.live?.text).toBe('Partial more');
    expect(s.sending).toBe(true);
    expect(s.turns.at(-1)).toMatchObject({ role: 'user', text: 'Hi' });

    backend.emit({ type: 'delta', text: ' end' });
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await sending;
    s = useNotebooksStore.getState();
    expect(s.turns.at(-1)).toMatchObject({ role: 'tutor', text: 'Partial more end' });
    expect(s.sending).toBe(false);
  });

  it('a reply that ends while its chat is away is simply saved by the backend', async () => {
    const backend = fakeBackend({ 'c-old': chat('c-old', 'Limits?') });
    await useNotebooksStore.getState().open('nb');
    const sending = useNotebooksStore.getState().send('Hi');
    await tick();
    backend.emit({ type: 'delta', text: 'Partial' });
    await useNotebooksStore.getState().switchChat('c-old');
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await sending;
    expect(backend.callsTo('list_recent_chats').length).toBeGreaterThan(0);
    expect(useNotebooksStore.getState().turns).toEqual(chat('c-old', 'Limits?').turns);
  });

  it('replies left behind never touch each other, nor the chat on screen', async () => {
    const backend = fakeBackend({
      'c-old': chat('c-old', 'Limits?'),
      'c-new': chat('c-new', 'x'),
    });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    const a = store.getState().send('A');
    await tick();
    backend.emitAt(0, { type: 'delta', text: 'a1' });
    await store.getState().switchChat('c-old');
    const b = store.getState().send('B');
    await tick();
    backend.emitAt(1, { type: 'delta', text: 'b1' });
    store.getState().newChat();

    await store.getState().switchChat('c-new');
    expect(store.getState().live?.text).toBe('a1');
    store.getState().newChat();
    backend.emitAt(1, { type: 'delta', text: 'b2' });
    backend.emitAt(0, { type: 'delta', text: 'a2' });
    expect(store.getState().live).toBeNull();
    expect(store.getState().turns).toEqual([]);

    await store.getState().switchChat('c-old');
    expect(store.getState().live?.text).toBe('b1b2');
    await store.getState().switchChat('c-new');
    expect(store.getState().live?.text).toBe('a1a2');

    backend.emitAt(0, { type: 'done', stop_reason: 'end_turn' });
    backend.settleAt(0, NEW);
    backend.settleAt(1, OLD);
    await Promise.all([a, b]);
  });

  it('a reply in a brand-new chat is picked up again when the notebook is reopened', async () => {
    const backend = fakeBackend();
    const store = useNotebooksStore;
    await store.getState().open('nb');
    store.getState().newChat();
    const sending = store.getState().send('Q');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    store.getState().close();
    await store.getState().open('nb');
    let s = store.getState();
    expect(s.chatId).toBeNull();
    expect(s.sending).toBe(true);
    expect(s.live?.text).toBe('Part');
    // Sending again into a chat that is still answering is not possible; Stop is.
    await store.getState().send('again');
    expect(backend.callsTo('tutor_send')).toHaveLength(1);

    backend.emit({ type: 'delta', text: 'ial' });
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await sending;
    s = store.getState();
    expect(s.turns.filter((t) => t.role === 'tutor').map((t) => t.text)).toEqual(['Partial']);
    expect(s.chatId).toBe(NEW.id);
    expect(s.sending).toBe(false);
  });

  it('a new chat that ends while away appears in the list and shows its saved answer', async () => {
    const backend = fakeBackend({
      'c-old': chat('c-old', 'Limits?'),
      [NEW.id]: chat(NEW.id, 'saved'),
    });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    store.getState().newChat();
    const sending = store.getState().send('Q');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    store.getState().setDraft('Next');
    await store.getState().switchChat('c-old');
    // The reply ends while another chat is on screen; then the empty chat is chosen.
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    store.getState().newChat();
    const lists = backend.callsTo('list_chats').length;
    backend.settle(NEW);
    await sending;
    await tick();
    expect(backend.callsTo('list_chats').length).toBeGreaterThan(lists);
    expect(store.getState().chatId).toBe(NEW.id);
    expect(store.getState().turns).toEqual(chat(NEW.id, 'saved').turns);
    expect(currentDraft(store.getState())).toBe('Next');
  });

  it('a new chat saved while another is on screen takes its next draft along', async () => {
    const backend = fakeBackend({ 'c-old': chat('c-old', 'Limits?') });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    store.getState().newChat();
    const sending = store.getState().send('First');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    store.getState().setDraft('Next');
    await store.getState().switchChat('c-old');
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await sending;
    await tick();
    expect(store.getState().chatId).toBe('c-old');
    await store.getState().switchChat(NEW.id);
    expect(currentDraft(store.getState())).toBe('Next');
  });

  it('New chat brings back the first reply that is still on its way', async () => {
    const backend = fakeBackend({ 'c-old': chat('c-old', 'Limits?') });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    store.getState().newChat();
    const first = store.getState().send('First');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    await store.getState().switchChat('c-old');
    store.getState().newChat();
    const s = store.getState();
    expect(s.chatId).toBeNull();
    expect(s.sending).toBe(true);
    expect(s.live?.text).toBe('Part');
    expect(s.turns).toEqual([{ role: 'user', text: 'First', sources: [] }]);
    // No second reply starts beside it.
    await store.getState().send('Second');
    expect(backend.callsTo('tutor_send')).toHaveLength(1);
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await first;
    expect(store.getState().chatId).toBe(NEW.id);
  });

  it('starts no second reply in a new chat that is still answering, even before it shows again', async () => {
    const backend = fakeBackend();
    const store = useNotebooksStore;
    await store.getState().open('nb');
    store.getState().newChat();
    const first = store.getState().send('First');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    store.getState().close();
    // The chat list is still on its way, so the first reply is not on screen yet.
    const reopening = store.getState().open('nb');
    void store.getState().send('Second');
    await tick();
    expect(backend.callsTo('tutor_send')).toHaveLength(1);
    await reopening;
    backend.emit({ type: 'done', stop_reason: 'end_turn' });
    backend.settle(NEW);
    await first;
  });

  it('cancels a message sent while its chat is being deleted', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<null>((resolve) => (release = () => resolve(null)));
    const backend = fakeBackend({ [NEW.id]: chat(NEW.id, 'x') }, {}, () => gate);
    const store = useNotebooksStore;
    await store.getState().open('nb');
    const removing = store.getState().removeChat(NEW.id);
    const sending = store.getState().send('Late');
    await tick();
    const requestId = store.getState().live?.requestId;
    release();
    await removing;
    expect(backend.callsTo('cancel_chat').map((c) => c.args)).toEqual([{ requestId }]);
    const s = store.getState();
    expect([s.chatId, s.live, s.sending, s.turns]).toEqual([null, null, false, []]);
    backend.settle(new Error('cancelled'));
    await sending;
    expect(store.getState().turns).toEqual([]);
  });

  it('keeps the error of a failed delete to the notebook it happened in', async () => {
    let fail: () => void = () => undefined;
    const gate = new Promise<null>((_, reject) => (fail = () => reject('permission_denied')));
    fakeBackend({}, {}, () => gate);
    const store = useNotebooksStore;
    await store.getState().open('nb');
    const removing = store.getState().removeChat(OLD.id);
    await store.getState().open('nb2');
    fail();
    await removing;
    expect(store.getState().openId).toBe('nb2');
    expect(store.getState().sendError).toBeNull();
  });

  it('leaves the notebook on screen alone when a delete in another one finishes', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<null>((resolve) => (release = () => resolve(null)));
    // The fake lists the same chats for every notebook, and opens the newest.
    fakeBackend({ [NEW.id]: chat(NEW.id, 'x') }, {}, () => gate);
    const store = useNotebooksStore;
    await store.getState().open('nb');
    const removing = store.getState().removeChat(NEW.id);
    await store.getState().open('nb2');
    release();
    await removing;
    const s = store.getState();
    expect([s.openId, s.chatId]).toEqual(['nb2', NEW.id]);
    expect(s.chats.map((c) => c.id)).toEqual([NEW.id, OLD.id]);
  });

  it('a delete that fails during a reply ends it and hands back the unsent message', async () => {
    const history = chat(NEW.id, 'x');
    const backend = fakeBackend({ [NEW.id]: history }, {}, () => {
      throw 'permission_denied';
    });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    const sending = store.getState().send('Hi');
    await tick();
    const removing = store.getState().removeChat(NEW.id);
    backend.emit({ type: 'done', stop_reason: 'cancelled' });
    backend.settle(new Error('cancelled'));
    await Promise.all([removing, sending]);
    const s = store.getState();
    expect(backend.callsTo('cancel_chat')).toHaveLength(1);
    expect(s.sendError).toBe('library.error.permission_denied');
    expect(s.turns).toEqual(history.turns);
    expect(s.live).toBeNull();
    expect(currentDraft(s)).toBe('Hi');
  });

  it('deleting a chat cancels its reply that is still streaming away', async () => {
    const backend = fakeBackend({ 'c-old': chat('c-old', 'Limits?') });
    const store = useNotebooksStore;
    await store.getState().open('nb');
    await store.getState().switchChat('c-old');
    const sending = store.getState().send('Hi');
    await tick();
    backend.emit({ type: 'delta', text: 'Part' });
    store.getState().newChat();
    await store.getState().removeChat('c-old');
    expect(backend.callsTo('cancel_chat')).toHaveLength(1);
    backend.settle(new Error('cancelled'));
    await sending;
  });

  it('the last chat chosen wins when loads finish out of order', async () => {
    let releaseOld: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (releaseOld = resolve));
    fakeBackend(
      { 'c-old': chat('c-old', 'old'), 'c-new': chat('c-new', 'new') },
      { 'c-old': slow },
    );
    await useNotebooksStore.getState().open('nb');
    const first = useNotebooksStore.getState().switchChat('c-old');
    await useNotebooksStore.getState().switchChat('c-new');
    releaseOld();
    await first;
    const s = useNotebooksStore.getState();
    expect(s.chatId).toBe('c-new');
    expect(s.turns[0]?.text).toBe('new');
  });

  it('opening another notebook while the first still loads keeps the second', async () => {
    let releaseFirst: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (releaseFirst = resolve));
    fakeBackend({ 'c-new': chat('c-new', 'one') }, { 'c-new': slow });
    const first = useNotebooksStore.getState().open('nb');
    useNotebooksStore.getState().close();
    releaseFirst();
    await first;
    const s = useNotebooksStore.getState();
    expect(s.openId).toBeNull();
    expect(s.turns).toEqual([]);
  });

  it('newChat starts empty and removeChat of the open chat does too', async () => {
    const backend = fakeBackend({ 'c-new': chat('c-new', 'x') });
    await useNotebooksStore.getState().open('nb');
    await useNotebooksStore.getState().removeChat('c-new');
    const s = useNotebooksStore.getState();
    expect(backend.callsTo('delete_chat')[0]?.args).toEqual({ notebookId: 'nb', chatId: 'c-new' });
    expect(s.chats.map((c) => c.id)).toEqual(['c-old']);
    expect(s.chatId).toBeNull();
    expect(s.turns).toEqual([]);
  });

  it('removing a preference patches the notebook and replaces it in the list', async () => {
    const backend = fakeBackend();
    await useNotebooksStore.getState().load();
    const error = await useNotebooksStore
      .getState()
      .update('nb', { preferences: ['examples first'] });
    expect(error).toBeNull();
    expect(backend.callsTo('update_notebook')[0]?.args).toEqual({
      id: 'nb',
      patch: { preferences: ['examples first'] },
    });
    expect(useNotebooksStore.getState().notebooks[0]?.preferences).toEqual(['examples first']);
  });

  it('create adds the notebook, then sets the goal and exam date in one update', async () => {
    const backend = fakeBackend();
    const created = await useNotebooksStore.getState().create(' Physics ', 'Pass it', '2026-12-15');
    expect(created?.goal).toBe('Pass it');
    expect(backend.callsTo('create_notebook')[0]?.args).toEqual({ title: 'Physics' });
    expect(backend.callsTo('update_notebook')[0]?.args).toEqual({
      id: 'n2',
      patch: { goal: 'Pass it', exam_date: '2026-12-15' },
    });
    expect(useNotebooksStore.getState().notebooks.map((n) => n.id)).toEqual(['n2']);
  });

  it('create outside the desktop app reports it instead of failing', async () => {
    expect(await useNotebooksStore.getState().create('x')).toBeNull();
    expect(useNotebooksStore.getState().unavailable).toBe(true);
  });
});
