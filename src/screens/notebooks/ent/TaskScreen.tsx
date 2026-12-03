import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import type { EntItemView, EntSessionView } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { ContextTask } from './ContextTask';
import type { ExamTask } from './exam';
import { FlagButton } from './FlagButton';
import { QuestionTask } from './QuestionTask';

/** One screen of the test: a task, or a whole context block. */
export function TaskScreen({
  id,
  session,
  item,
  tasks,
  total,
  current,
}: {
  id: string;
  session: EntSessionView;
  item: EntItemView;
  /** The tasks of `item`, in order. */
  tasks: ExamTask[];
  total: number;
  current: string;
}) {
  const { t } = useTranslation();
  const [first] = tasks;
  const last = tasks[tasks.length - 1];
  const block = item.content.kind === 'context';
  const lang = session.lang ?? undefined;
  const practice = session.mode === 'topic_practice';
  return (
    <div
      className={cn('mx-auto w-full px-4 pb-6 pt-4', block ? 'max-w-[1120px]' : 'max-w-[760px]')}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3
          data-screen-heading
          tabIndex={-1}
          className="min-w-0 flex-1 text-callout tabular-nums text-fg-muted outline-none"
        >
          {block
            ? t('ent.exam.tasks', { first: first.number, last: last.number, total })
            : t('ent.exam.task', { number: first.number, total })}
        </h3>
        {!item.verified && <Badge variant="accent">{t('ent.exam.unverified')}</Badge>}
        {!block && <FlagButton id={id} task={first} />}
      </div>
      {!item.verified && (
        <p className="mb-3 text-footnote text-fg-muted">{t('ent.exam.unverifiedHint')}</p>
      )}
      {item.content.kind === 'context' ? (
        <ContextTask
          id={id}
          content={item.content}
          tasks={tasks}
          current={current}
          lang={lang}
          practice={practice}
        />
      ) : (
        <QuestionTask id={id} content={item.content} task={first} lang={lang} practice={practice} />
      )}
    </div>
  );
}
