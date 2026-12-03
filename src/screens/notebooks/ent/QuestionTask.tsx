import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { EntContentView } from '@/lib/api/ent';
import { useEntStore } from '@/store/ent';
import { Markdown } from '../Markdown';
import { ChoiceList } from './ChoiceList';
import { choose, shownAnswer, type ExamTask } from './exam';
import { MatchingRows } from './MatchingRows';
import { TaskStatus } from './TaskStatus';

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
  const key = task.view.reveal?.key;
  const pick = (option: number, row?: number) =>
    void useEntStore.getState().answer(id, task.id, choose(answer, option, row));
  const hint = {
    single: 'ent.exam.hintSingle',
    multiple: 'ent.exam.hintMultiple',
    matching: 'ent.exam.hintMatching',
  }[content.kind];

  return (
    <div data-task-body className="flex flex-col gap-3">
      <div id={stem} lang={lang} className="*:max-w-none *:text-reading *:font-semibold">
        <Markdown text={content.stem} sources={[]} />
      </div>
      <p className="text-callout text-fg-muted">{t(hint)}</p>
      {content.kind === 'matching' ? (
        <MatchingRows
          left={content.left}
          right={content.right}
          selected={answer.kind === 'matching' ? answer.selected : [null, null]}
          correct={key?.kind === 'matching' ? key.selected : null}
          lang={lang}
          onPick={pick}
        />
      ) : (
        <ChoiceList
          labelledBy={stem}
          multiple={content.kind === 'multiple'}
          options={content.options}
          selected={
            answer.kind === 'multiple'
              ? answer.selected
              : answer.kind === 'single' && answer.selected !== null
                ? [answer.selected]
                : []
          }
          correct={
            key?.kind === 'multiple'
              ? key.selected
              : key?.kind === 'single' && key.selected !== null
                ? [key.selected]
                : null
          }
          lang={lang}
          onPick={pick}
        />
      )}
      <TaskStatus id={id} task={task} answer={answer} draft={draft} practice={practice} />
    </div>
  );
}
