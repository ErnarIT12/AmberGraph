import { Flag, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { EntItemType } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import type { Draft } from '@/store/ent';
import { isDone, type ExamTask } from './exam';

interface StripProps {
  tasks: ExamTask[];
  current: string;
  drafts: Record<string, Draft>;
  flags: Record<string, boolean>;
  onPick: (taskId: string) => void;
}

/**
 * Every task by number, grouped by type: the answer map. Answered has a bar under the number,
 * flagged a flag, current a thick border, unsaved a warning sign: never colour alone.
 */
export function TaskStrip({ tasks, current, drafts, flags, onPick }: StripProps) {
  const { t } = useTranslation();
  const kinds = [...new Set<EntItemType>(tasks.map((task) => task.kind))];
  return (
    <nav
      aria-label={t('ent.exam.strip')}
      className="flex flex-wrap gap-x-5 gap-y-2 border-b-[0.5px] border-border-subtle px-4 py-3"
    >
      {kinds.map((kind) => (
        <div key={kind} role="group" aria-label={t(`ent.type.${kind}`)} className="min-w-0">
          <p aria-hidden="true" className="mb-1 text-footnote text-fg-muted">
            {t(`ent.type.${kind}`)}
          </p>
          <ul className="flex flex-wrap gap-1">
            {tasks
              .filter((task) => task.kind === kind)
              .map((task) => {
                const draft = drafts[task.id];
                const done = isDone(task, draft);
                const flagged = flags[task.id] ?? task.view.flagged;
                const unsaved = draft?.state === 'failed';
                const here = task.id === current;
                const label = [
                  t('ent.exam.number', { number: task.number }),
                  t(done ? 'ent.exam.answered' : 'ent.exam.unanswered'),
                  flagged && t('ent.exam.flagged'),
                  unsaved && t('ent.exam.notSaved'),
                ]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      aria-label={label}
                      aria-current={here ? 'step' : undefined}
                      data-answered={done}
                      onClick={() => onPick(task.id)}
                      className={cn(
                        'focus-ring relative flex h-7 min-w-7 items-center justify-center rounded-thumb px-1 text-footnote tabular-nums text-fg hover:bg-hover',
                        done && 'font-semibold',
                        here
                          ? 'border-2 border-accent-ring bg-accent-soft font-semibold'
                          : done
                            ? 'border border-transparent bg-control'
                            : 'border border-border-strong',
                      )}
                    >
                      {task.number}
                      {done && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-1.5 bottom-0.5 h-0.5 rounded-full bg-fg"
                        />
                      )}
                      {flagged && (
                        <Flag
                          size={10}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="absolute -right-1 -top-1 fill-danger text-danger"
                        />
                      )}
                      {unsaved && (
                        <TriangleAlert
                          size={10}
                          strokeWidth={2.4}
                          aria-hidden="true"
                          className="absolute -left-1 -top-1 text-danger"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
