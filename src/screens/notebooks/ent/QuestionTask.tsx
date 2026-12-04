import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntContentView } from '@/lib/api/ent';
import { useEntStore } from '@/store/ent';
import { Markdown } from '../Markdown';
import { choose, shownAnswer, type ExamTask } from './exam';
import { TaskChoices } from './TaskChoices';
import { TaskStatus } from './TaskStatus';

const HINTS = {
  single: 'ent.exam.hintSingle',
  multiple: 'ent.exam.hintMultiple',
  matching: 'ent.exam.hintMatching',
};

/** A single, multiple-answer or matching task. */
export function QuestionTask({
  id,
  content,
  task,
  lang,
  practice,
}: {
  id: string;
  content: Exclude<EntContentView, { kind: 'context' }>;
  task: ExamTask;
  lang: string | undefined;
  practice: boolean;
}) {
  const { t } = useTranslation();
  const stem = useId();
  const draft = useEntStore((s) => s.exams[id]?.drafts[task.id]);
  const answer = shownAnswer(task, draft);
  const pick = (option: number, row?: number) =>
    void useEntStore.getState().answer(id, task.id, choose(answer, option, row));
  return (
    <div data-task-body className="flex flex-col gap-3">
      <div id={stem} lang={lang} className="*:max-w-none *:text-reading *:font-semibold">
        <Markdown text={content.stem} sources={[]} />
      </div>
      <p className="text-callout text-fg-muted">{t(HINTS[content.kind])}</p>
      <TaskChoices
        labelledBy={stem}
        content={content}
        answer={answer}
        correct={task.view.reveal?.key ?? null}
        lang={lang}
        onPick={pick}
      />
      <TaskStatus
        id={id}
        task={task}
        answer={answer}
        draft={draft}
        practice={practice}
        lang={lang}
      />
    </div>
  );
}
