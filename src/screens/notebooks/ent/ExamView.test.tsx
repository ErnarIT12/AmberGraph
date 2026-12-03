import { mockIPC } from '@tauri-apps/api/mocks';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { TooltipProvider } from '@/components/ui/Tooltip';
import type { EntAnswer, EntItemView, EntSessionView } from '@/lib/api/ent';
import type { Notebook } from '@/lib/api/notebooks';
import { useEntStore } from '@/store/ent';
import { resetTauri } from '@/test/tauri';
import { EntView } from './EntView';

const initial = useEntStore.getState();
const four: [string, string, string, string] = ['a', 'b', 'c', 'd'];
const item = (id: string, content: EntItemView['content']): EntItemView => ({
  id,
  topic: '1',
  topic_title: null,
  verified: true,
  content,
  tasks: [{ id, answer: null, flagged: false, elapsed_ms: 0 }],
});
const notebook = { id: 'nb', sources: [], excluded_sources: [] } as unknown as Notebook;

let session: EntSessionView;
const saved = (task: number) => session.items[task].tasks[0].answer;
const at = () => useEntStore.getState().exams.nb.at;

/** Keys pressed one after another before the screen has redrawn. */
const press = (target: Element, ...codes: string[]) =>
  act(async () => {
    for (const code of codes) fireEvent.keyDown(target, { code, key: code });
  });

beforeEach(async () => {
  useEntStore.setState(initial, true);
  session = {
    id: 'session',
    subject: 'mathematics',
    mode: 'subject_drill',
    lang: 'ru',
    started: 0,
    limit_ms: null,
    remaining_ms: null,
    deadline: null,
    paused: false,
    pauses: { count: 0, total_ms: 0 },
    tasks: 2,
    answered: 0,
    items: [
      item('many', { kind: 'multiple', stem: 'm', options: [...four, 'e', 'f'] }),
      item('pairs', { kind: 'matching', stem: 'p', left: ['x', 'y'], right: four }),
    ],
  };
  mockIPC((cmd, args) => {
    const { taskId, answer } = (args ?? {}) as { taskId?: string; answer?: EntAnswer };
    if (cmd === 'ent_answer') {
      session.items.find((i) => i.id === taskId)!.tasks[0].answer = answer!;
    }
    return { state: 'open', session: structuredClone(session) };
  });
  // jsdom lays nothing out: everything counts as on screen.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  await useEntStore.getState().load('nb');
  useEntStore.getState().show('nb');
  render(
    <TooltipProvider>
      <button type="button">outside</button>
      <EntView notebook={notebook} />
    </TooltipProvider>,
  );
});
afterEach(() => {
  cleanup();
  useEntStore.getState().unwatch();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetTauri();
});

describe('exam shortcuts', () => {
  it('keeps both of two digits pressed within one frame', async () => {
    await press(document.body, 'Digit1', 'Digit3');
    await vi.waitFor(() => expect(saved(0)).toEqual({ kind: 'multiple', selected: [0, 2] }));
  });

  it('fills both rows of a matching task from two quick digits', async () => {
    await press(document.body, 'KeyJ', 'Digit2', 'Digit3');
    await vi.waitFor(() => expect(saved(1)).toEqual({ kind: 'matching', selected: [1, 2] }));
  });

  it('listens only while the focus is in the test or on the page', async () => {
    await press(screen.getByRole('button', { name: 'outside' }), 'KeyJ');
    expect(at()).toBe('many');
    await press(screen.getByRole('button', { name: 'Finish' }), 'KeyJ');
    expect(at()).toBe('pairs');
  });
});
