import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntContentView } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { useEntStore } from '@/store/ent';
import { Markdown } from '../Markdown';
import { ChoiceList } from './ChoiceList';
import { choose, chosenOptions, shownAnswer, type ExamTask } from './exam';
import { FlagButton } from './FlagButton';
import { TaskStatus } from './TaskStatus';

type Block = Extract<EntContentView, { kind: 'context' }>;

function Question({
  id,
  question,
  task,
  current,
  lang,
  practice,
}: {
  id: string;
  question: Block['questions'][number];
  task: ExamTask;
  current: boolean;
  lang: string | undefined;
  practice: boolean;
}) {
  const stem = useId();
  const draft = useEntStore((s) => s.exams[id]?.drafts[task.id]);
  const answer = shownAnswer(task, draft);
  const key = task.view.reveal?.key;
  return (
    // Working in a question makes it the current one, so F and the digits go to it.
    <li
      data-task-body
      onFocus={() => useEntStore.getState().goTo(id, task.id)}
      onPointerDown={() => useEntStore.getState().goTo(id, task.id)}
      className={cn(
        'flex flex-col gap-2 border-l-2 pl-3',
        current ? 'border-accent-ring' : 'border-transparent',
      )}
    >
      <div className="flex items-start gap-2">
        <div
          id={stem}
          data-task-focus={task.id}
          tabIndex={-1}
          className="focus-ring flex min-w-0 flex-1 gap-1.5 rounded-thumb text-reading font-semibold text-fg"
        >
          <span className="shrink-0 tabular-nums">{task.number}.</span>
          <div lang={lang} className="min-w-0 *:max-w-none *:text-reading">
            <Markdown text={question.stem} sources={[]} />
          </div>
        </div>
        <FlagButton id={id} task={task} compact />
      </div>
      <ChoiceList
        labelledBy={stem}
        multiple={false}
        options={question.options}
        selected={chosenOptions(answer)}
        correct={key ? chosenOptions(key) : null}
        lang={lang}
        onPick={(option) => void useEntStore.getState().answer(id, task.id, choose(answer, option))}
      />
      <TaskStatus
        id={id}
        task={task}
        answer={answer}
        draft={draft}
        practice={practice}
        lang={lang}
      />
    </li>
  );
}

/** The text or table the questions of a context block are about. */
export function Stimulus({
  text,
  lang,
  className,
}: {
  text: string;
  lang: string | undefined;
  className?: string;
}) {
  return (
    <div
      lang={lang}
      className={cn(
        'min-w-0 rounded-card border-[0.5px] border-border-subtle bg-app px-4 py-3',
        className,
      )}
    >
      <Markdown text={text} sources={[]} reading />
    </div>
  );
}

/** A text or table with its questions: beside it where there is room, below it where not. */
export function ContextTask({
  id,
  content,
  tasks,
  current,
  lang,
  practice,
}: {
  id: string;
  content: Block;
  tasks: ExamTask[];
  current: string;
  lang: string | undefined;
  practice: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="@container">
      <p className="mb-3 text-callout text-fg-muted">
        {t('ent.exam.hintContext', { count: content.questions.length })}
      </p>
      <div className="flex flex-col gap-5 @min-[720px]:flex-row @min-[720px]:items-start">
        <Stimulus
          text={content.stimulus}
          lang={lang}
          className="@min-[720px]:sticky @min-[720px]:top-3 @min-[720px]:max-h-[70vh] @min-[720px]:flex-1 @min-[720px]:overflow-y-auto"
        />
        <ol className="flex min-w-0 flex-col gap-6 @min-[720px]:flex-1">
          {content.questions.map((question) => {
            const task = tasks.find((other) => other.id === question.id);
            return (
              task && (
                <Question
                  key={question.id}
                  id={id}
                  question={question}
                  task={task}
                  current={current === task.id}
                  lang={lang}
                  practice={practice}
                />
              )
            );
          })}
        </ol>
      </div>
    </div>
  );
}
