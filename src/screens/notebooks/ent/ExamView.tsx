import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntSessionView } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { choose, listTasks, neighbour, optionCount, shownAnswer, type ExamTask } from './exam';
import { ExamFooter } from './ExamFooter';
import { ExamHeader } from './ExamHeader';
import { FinishDialog } from './FinishDialog';
import { PausedView } from './PausedView';
import { TaskScreen } from './TaskScreen';
import { TaskStrip } from './TaskStrip';
import { ToolDrawer } from './tools/ToolDrawer';
import type { Tool } from './tools/tools';
import { useExamKeys } from './useExamKeys';
import { useTimeOnScreen } from './useTimeOnScreen';

/** The matching row a digit goes to: the focused one, else the first without a choice. */
function matchingRow(selected: (number | null)[]): number {
  const focused = document.activeElement?.closest<HTMLElement>('[data-row]')?.dataset.row;
  return focused === undefined ? Math.max(0, selected.indexOf(null)) : Number(focused);
}

/** The running test: header, task strip, one screen of the test, and the way around it. */
export function ExamView({ id, session }: { id: string; session: EntSessionView }) {
  const { t } = useTranslation();
  const { at, drafts, flags, error } = useEntStore((s) => s.exams[id] ?? NO_EXAM);
  const tasks = listTasks(session.items);
  const current: ExamTask | undefined = tasks.find((task) => task.id === at) ?? tasks[0];
  const item = current && session.items[current.item];
  const onScreen = item ? tasks.filter((task) => task.item === current.item) : [];
  const [tool, setTool] = useState<Tool | null>(null);
  const [finishing, setFinishing] = useState(false);
  // What takes focus next: the whole screen, or one question of a context block.
  const [focus, setFocus] = useState<{ to: 'screen' | 'task'; turn: number }>({
    to: 'screen',
    turn: 0,
  });
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useTimeOnScreen(
    id,
    onScreen.map((task) => task.id),
    root,
  );

  useEffect(() => {
    if (session.paused) return;
    const task = useEntStore.getState().exams[id]?.at;
    const question =
      focus.to === 'task'
        ? root.current?.querySelector<HTMLElement>(`[data-task-focus="${task}"]`)
        : null;
    if (!question && scroller.current) scroller.current.scrollTop = 0;
    (question ?? root.current?.querySelector<HTMLElement>('[data-screen-heading]'))?.focus();
  }, [id, focus, session.paused]);

  const go = (taskId: string | null, to: 'screen' | 'task' = 'screen') => {
    if (!taskId) return;
    useEntStore.getState().goTo(id, taskId);
    setFocus((f) => ({ to, turn: f.turn + 1 }));
  };

  const closeTool = () => {
    root.current?.parentElement
      ?.querySelector<HTMLElement>(`[data-tool-toggle="${tool}"]`)
      ?.focus();
    setTool(null);
  };

  useExamKeys(root, {
    escape: tool ? closeTool : null,
    shortcut: (shortcut) => {
      // From the store, not from this render: keys can come faster than the screen redraws.
      const store = useEntStore.getState();
      const now = store.exams[id];
      if (!now?.session || now.session.paused) return;
      const all = listTasks(now.session.items);
      const task = all.find((other) => other.id === now.at) ?? all[0];
      if (!task) return;
      if (shortcut.type === 'step') go(neighbour(all, task.id, shortcut.delta));
      else if (shortcut.type === 'flag') {
        void store.flag(id, task.id, !(now.flags[task.id] ?? task.view.flagged));
      } else if (!task.view.reveal && shortcut.index < optionCount(task.kind)) {
        const answer = shownAnswer(task, now.drafts[task.id]);
        const row = answer.kind === 'matching' ? matchingRow(answer.selected) : 0;
        void store.answer(id, task.id, choose(answer, shortcut.index, row));
      }
    },
  });

  return (
    <>
      <ExamHeader
        id={id}
        session={session}
        tool={tool}
        onTool={(next) => setTool(next === tool ? null : next)}
        onFinish={() => setFinishing(true)}
      />
      <div ref={root} className="flex min-h-0 flex-1 flex-col">
        {error && (
          <p role="alert" className="shrink-0 px-4 py-2 text-callout text-danger">
            {t(error)}
          </p>
        )}
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            tool === 'calculator' && '@min-[520px]:flex-row',
          )}
        >
          <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {session.paused ? (
              <PausedView id={id} />
            ) : (
              current &&
              item && (
                <>
                  <TaskStrip
                    tasks={tasks}
                    current={current.id}
                    drafts={drafts}
                    flags={flags}
                    onPick={(taskId) => go(taskId, 'task')}
                  />
                  <TaskScreen
                    key={item.id}
                    id={id}
                    session={session}
                    item={item}
                    tasks={onScreen}
                    total={tasks.length}
                    current={current.id}
                  />
                </>
              )
            )}
          </div>
          {tool && !session.paused && <ToolDrawer tool={tool} onClose={closeTool} />}
        </div>
        {!session.paused && current && (
          <ExamFooter
            previous={neighbour(tasks, current.id, -1)}
            next={neighbour(tasks, current.id, 1)}
            onGo={go}
          />
        )}
      </div>
      <FinishDialog id={id} session={session} open={finishing} onOpenChange={setFinishing} />
    </>
  );
}
