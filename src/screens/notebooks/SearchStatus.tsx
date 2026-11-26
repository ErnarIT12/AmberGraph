import { Check } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { isTauri } from '@/lib/tauri';
import { useSearchModelStore } from './searchModel';

function Bar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-1 overflow-hidden rounded-full bg-control"
    >
      <div
        className="h-full bg-accent transition-[width] duration-120 ease-out"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/**
 * A quiet line at the foot of Sources: whether search by meaning works, with the download
 * and indexing progress. `refresh` also runs when the notebook's sources change, so new
 * passages get indexed.
 */
export function SearchStatus({ sourcesKey }: { sourcesKey: string }) {
  const { t, i18n } = useTranslation();
  const { phase, done, total, bytes, error } = useSearchModelStore();
  const number = new Intl.NumberFormat(i18n.language);

  useEffect(() => {
    void useSearchModelStore.getState().refresh();
  }, [sourcesKey]);

  if (!isTauri() || phase === 'unknown') return null;
  const { download, index } = useSearchModelStore.getState();
  const size = number.format(Math.round(bytes / 1_000_000));
  const percent = total > 0 ? Math.floor((done / total) * 100) : 0;

  return (
    <div className="flex flex-col gap-1.5 text-footnote text-fg-muted">
      <p role="status" className="sr-only">
        {t(`notebooks.search.${phase}`)}
      </p>
      <div className="flex flex-col gap-1.5">
        {phase === 'downloading' && (
          <>
            <p aria-hidden="true">{t('notebooks.search.downloadingPercent', { percent })}</p>
            <Bar done={done} total={total} label={t('notebooks.search.downloading')} />
          </>
        )}
        {phase === 'indexing' && (
          <>
            <p aria-hidden="true" className="tabular-nums">
              {t('notebooks.search.indexingCount', {
                done: number.format(done),
                total: number.format(total),
              })}
            </p>
            <Bar done={done} total={total} label={t('notebooks.search.indexing')} />
          </>
        )}
        {phase === 'on' && (
          <p aria-hidden="true" className="flex items-center gap-1">
            <Check size={12} strokeWidth={2} className="shrink-0 text-success" />
            {t('notebooks.search.on')}
          </p>
        )}
        {(phase === 'off' || phase === 'partial') && (
          <p aria-hidden="true">{t(`notebooks.search.${phase}`)}</p>
        )}
      </div>
      {phase === 'off' && (
        <Button size="sm" onClick={() => void download()} className="self-start">
          {t('notebooks.search.download', { size })}
        </Button>
      )}
      {phase === 'partial' && (
        <Button size="sm" onClick={() => void index()} className="self-start">
          {t('notebooks.search.continue')}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {t(error)}
        </p>
      )}
    </div>
  );
}
