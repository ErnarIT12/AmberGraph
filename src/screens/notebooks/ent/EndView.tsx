import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { leaveView } from './leaveView';

/** The score of the test that just ended. The full results screen comes later. */
export function EndView({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { end, error } = useEntStore((s) => s.exams[id] ?? NO_EXAM);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = end?.result;
  const read = Boolean(result);
  useEffect(() => {
    if (read) heading.current?.focus();
  }, [read]);
  if (!end) return null;
  const share = result && result.maximum > 0 ? result.score / result.maximum : 0;
  const percent = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(share);
  return (
    <div className="flex flex-col items-start gap-2">
      {result ? (
        <>
          <h3 ref={heading} tabIndex={-1} className="text-title3 text-fg outline-none">
            {t(result.timeUp ? 'ent.end.timeUp' : 'ent.end.title')}
          </h3>
          <p className="text-largetitle tabular-nums text-fg">
            {t('ent.end.score', { score: result.score, count: result.maximum })}
          </p>
          <p className="text-title3 tabular-nums text-fg-muted">{percent}</p>
        </>
      ) : (
        !error && (
          <p role="status" className="text-body text-fg-muted">
            {t('ent.end.reading')}
          </p>
        )
      )}
      {end.unsaved > 0 && (
        <p className="text-callout text-danger">{t('ent.end.unsaved', { count: end.unsaved })}</p>
      )}
      {error && (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-callout text-danger">
            {t(error)}
          </p>
          <Button
            onClick={() => {
              document.getElementById('ent-title')?.focus();
              void useEntStore.getState().loadResult(id);
            }}
          >
            {t('notebooks.studio.retry')}
          </Button>
        </div>
      )}
      <Button
        variant="prominent"
        className="mt-3"
        onClick={() => {
          useEntStore.getState().leaveEnd(id);
          leaveView();
        }}
      >
        {t('ent.end.back')}
      </Button>
    </div>
  );
}
