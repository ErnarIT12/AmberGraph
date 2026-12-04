import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { EntAnswer } from '@/lib/api/ent';
import { useEntStore, type Draft } from '@/store/ent';
import { blankAnswer, isBlank, type ExamTask } from './exam';
import { Reveal } from './Reveal';

/** The button is about to go: focus returns to the choices it acted on. */
function toChoices(button: Element) {
  const task = button.closest('[data-task-body]');
  (task?.querySelector<HTMLElement>('input:checked') ?? task?.querySelector('input'))?.focus();
}

/** Under a task's choices: a failed save, Check or Clear, and in practice the key. */
export function TaskStatus({
  id,
  task,
  answer,
  draft,
  practice,
  lang,
}: {
  lang: string | undefined;
  id: string;
  task: ExamTask;
  answer: EntAnswer;
  draft: Draft | undefined;
  practice: boolean;
}) {
  const { t } = useTranslation();
  const store = useEntStore.getState();
  if (task.view.reveal) return <Reveal task={task} reveal={task.view.reveal} lang={lang} />;
  const failed = draft?.state === 'failed';
  // A radio cannot be unticked: this takes the choice back.
  const clearable = answer.kind !== 'multiple' && !isBlank(answer);
  if (!failed && !practice && !clearable) return null;
  return (
    <div className="flex flex-col items-start gap-2">
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-callout text-danger">
          <TriangleAlert size={14} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
          <span>
            {t('ent.exam.saveFailed', { reason: t(draft.error ?? 'notebooks.error.unknown') })}
          </span>
          <Button
            size="sm"
            onClick={(event) => {
              toChoices(event.currentTarget);
              void store.commit(id, task.id);
            }}
          >
            {t('notebooks.studio.retry')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {practice && !failed && (
          <Button
            variant="prominent"
            disabled={!draft || draft.state === 'saving'}
            onClick={() => void store.commit(id, task.id)}
          >
            {t(draft?.state === 'saving' ? 'ent.exam.checking' : 'ent.exam.check')}
          </Button>
        )}
        {clearable && (
          <Button
            size="sm"
            variant="plain"
            onClick={(event) => {
              toChoices(event.currentTarget);
              void store.answer(id, task.id, blankAnswer(task.kind));
            }}
          >
            {t('ent.exam.clear')}
          </Button>
        )}
      </div>
    </div>
  );
}
