import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { entErrorKey, entPreviewTest, type EntAttemptDetail } from '@/lib/api/ent';
import type { Notebook } from '@/lib/api/notebooks';
import { useEntStore } from '@/store/ent';
import { useEntResults, type ResultsState } from '@/store/entResults';
import { practiceRequest } from './results';
import { useLoaded } from './useLoaded';

// `aria-disabled`, not `disabled`: a button that has just been used keeps the focus.
const OFF = 'aria-disabled:opacity-45';

/** Adding the ticked mistakes to review, and practising the missed items again. */
export function ResultsActions({
  notebook,
  view,
  data,
}: {
  notebook: Notebook;
  view: ResultsState;
  data: EntAttemptDetail;
}) {
  const { t } = useTranslation();
  const { id } = notebook;
  const why = useId();
  const add = useId();
  const practise = useId();
  const busy = useEntStore((s) => s.exams[id]?.busy ?? false);
  // Kept here, so that it goes with the results and never shows on the start screen.
  const [startError, setStartError] = useState<string | null>(null);

  const request = practiceRequest(data);
  const asked = request.test.mode === 'items' ? request.test.ids.length : 0;
  // The bank is asked for the notebook's subject, which may no longer be the test's.
  const moved = notebook.ent_subject !== data.attempt.subject;
  // A source taken out or put back changes what the bank can give.
  const preview = useLoaded(
    moved ? null : JSON.stringify([id, request, notebook.sources, notebook.excluded_sources]),
    () => entPreviewTest(id, request),
  );
  const bank = preview.fresh ? preview.data : null;
  const none = bank !== null && bank.items === 0;
  const ready = bank !== null && !none && !busy;
  const notes = [
    moved && t('ent.results.otherSubject'),
    none && t('ent.results.practiseNone'),
    bank && !none && bank.items < asked && t('ent.results.practiseSome', { count: bank.tasks }),
    !moved &&
      data.results.missed.length > asked &&
      t('ent.results.practiseFirst', { total: asked }),
  ].filter(Boolean);

  const chosen = view.ticks.length;
  const addable = chosen > 0 && !view.adding;
  const failure = preview.error !== undefined ? entErrorKey(preview.error) : null;

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          id={add}
          variant="prominent"
          className={OFF}
          aria-disabled={!addable}
          onClick={() => void useEntResults.getState().add(id)}
        >
          {view.adding ? t('ent.results.adding') : t('ent.results.add', { total: chosen })}
        </Button>
        <Button
          id={practise}
          className={OFF}
          aria-disabled={!ready}
          aria-describedby={notes.length > 0 ? why : undefined}
          onClick={() => {
            if (!ready) return;
            setStartError(null);
            void useEntStore.getState().start(id, request, setStartError);
          }}
        >
          {t('ent.results.practise')}
        </Button>
      </div>
      <p role="status" className="text-callout text-fg-muted empty:hidden">
        {view.added !== null && t('ent.results.added', { count: view.added })}
      </p>
      {view.addError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-callout text-danger">
            {t('ent.results.addFailed', { reason: t(view.addError) })}
          </p>
          <Button
            size="sm"
            onClick={() => {
              document.getElementById(add)?.focus();
              void useEntResults.getState().add(id);
            }}
          >
            {t('notebooks.studio.retry')}
          </Button>
        </div>
      )}
      {notes.length > 0 && (
        <p id={why} className="text-callout text-fg-muted">
          {notes.join(' ')}
        </p>
      )}
      {failure && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-callout text-danger">
            {t(failure)}
          </p>
          <Button
            size="sm"
            onClick={() => {
              // This button goes while the bank is asked again.
              document.getElementById(practise)?.focus();
              preview.reload();
            }}
          >
            {t('notebooks.studio.retry')}
          </Button>
        </div>
      )}
      {startError && (
        <p role="alert" className="text-callout text-danger">
          {t(startError)}
        </p>
      )}
    </div>
  );
}
