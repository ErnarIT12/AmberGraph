import { CalendarClock, MessageCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { StudioItem } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { formatToday } from '@/lib/date';
import { useNotebooksStore } from '@/store/notebooks';
import { useStudioStore } from '@/store/studio';
import { dayState, taskKey, tasksDone, toggleTask } from './plan';

type PlanItem = Extract<StudioItem, { kind: 'plan' }>;

/** The plan as a list of days with ticks; today is highlighted and late days are marked. */
export function PlanView({ item }: { item: PlanItem }) {
  const { t, i18n } = useTranslation();
  const sending = useNotebooksStore((s) => s.sending);
  const done = item.progress?.done ?? [];
  const today = useRef<HTMLLIElement>(null);
  const now = new Date();

  useEffect(() => {
    today.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const ask = (focus: string, tasks: string[]) => {
    useStudioStore.getState().close();
    void useNotebooksStore
      .getState()
      .send(t('notebooks.item.plan.askText', { focus, tasks: tasks.join('; ') }));
  };

  return (
    <ol
      aria-label={t('notebooks.item.plan.label')}
      className="mx-auto flex max-w-[68ch] flex-col gap-3 px-6 py-6"
    >
      {item.data.days.map((day, index) => {
        const state = dayState(day, index, done, now);
        const ticked = tasksDone(day, index, done);
        const date = formatToday(new Date(`${day.date}T00:00`), i18n.language);
        return (
          <li
            key={index}
            ref={state === 'today' ? today : undefined}
            aria-current={state === 'today' ? 'date' : undefined}
            className={cn(
              'rounded-card border-[0.5px] p-4',
              state === 'today' ? 'border-accent bg-accent-soft' : 'border-border-subtle',
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-callout text-fg-muted">{date}</p>
              {state === 'today' && (
                <Badge variant="accent">{t('notebooks.item.plan.today')}</Badge>
              )}
              {state === 'overdue' && (
                <Badge>
                  <CalendarClock size={12} strokeWidth={1.8} aria-hidden="true" />
                  {t('notebooks.item.plan.overdue')}
                </Badge>
              )}
              {day.tasks.length > 0 && (
                <span className="ml-auto text-footnote tabular-nums text-fg-muted">
                  {t('notebooks.item.plan.progress', { done: ticked, total: day.tasks.length })}
                </span>
              )}
            </div>
            <h3 className="mt-1 text-headline text-fg">{day.focus}</h3>
            {day.tasks.length > 0 && (
              <ul className="mt-2 flex flex-col">
                {day.tasks.map((task, i) => {
                  const key = taskKey(index, i);
                  return (
                    <li key={key}>
                      <label className="focus-ring-within -mx-2 flex min-h-9 cursor-pointer items-start gap-3 rounded-control px-2 py-2 text-body text-fg hover:bg-hover">
                        <input
                          type="checkbox"
                          checked={done.includes(key)}
                          onChange={() =>
                            void useStudioStore
                              .getState()
                              .saveProgress({ done: toggleTask(done, key) })
                          }
                          className="mt-0.5 size-4 shrink-0 accent-accent"
                        />
                        <span className="min-w-0 flex-1">{task}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {state === 'today' && (
              <Button
                size="sm"
                className="mt-3"
                disabled={sending}
                icon={<MessageCircle size={14} strokeWidth={1.8} aria-hidden="true" />}
                onClick={() => ask(day.focus, day.tasks)}
              >
                {t('notebooks.item.plan.ask')}
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
