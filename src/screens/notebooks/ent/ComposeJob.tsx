import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useEntJobs, type EntJob } from '@/store/entJobs';
import { focusStartActions } from './focusNext';

/** A composing job: its progress by batch, or what became of it. */
export function ComposeJob({ id, job, onAgain }: { id: string; job: EntJob; onAgain: () => void }) {
  const { t } = useTranslation();
  const jobs = useEntJobs.getState();
  const running = job.status === 'running';
  return (
    <Card className="flex shrink-0 flex-col gap-2 p-4">
      <div role="status" className="flex flex-col gap-1 text-callout text-fg">
        {running && (
          <>
            <p className="flex items-center gap-2 text-headline">
              <Loader2
                size={16}
                strokeWidth={1.6}
                aria-hidden="true"
                className="animate-spin text-accent-icon"
              />
              {t(job.stopping ? 'ent.compose.stopping' : 'ent.compose.running')}
            </p>
            <p className="tabular-nums text-fg-muted">
              {job.batches > 0
                ? t('ent.compose.batch', { done: job.batch, total: job.batches })
                : t('ent.compose.preparing')}
            </p>
            <p>{t('ent.compose.ready', { count: job.accepted })}</p>
          </>
        )}
        {job.status === 'done' && (
          <p className="text-headline">
            {t(job.cancelled ? 'ent.compose.cancelled' : 'ent.compose.done', {
              count: job.accepted,
            })}
          </p>
        )}
        {job.dropped > 0 && (
          <p className="text-fg-muted">{t('ent.compose.dropped', { count: job.dropped })}</p>
        )}
      </div>
      {job.status === 'failed' && (
        <p role="alert" className="text-callout text-danger">
          {t('ent.compose.failed', { reason: t(job.error ?? 'notebooks.error.unknown') })}
        </p>
      )}
      {running && job.batches > 0 && (
        <div
          role="progressbar"
          aria-label={t('ent.compose.running')}
          aria-valuemin={0}
          aria-valuemax={job.batches}
          aria-valuenow={job.batch}
          className="h-1 overflow-hidden rounded-full bg-control"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-280 ease-spring"
            style={{ width: `${(job.batch / job.batches) * 100}%` }}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {running ? (
          <Button data-ent-action="cancel" disabled={job.stopping} onClick={() => jobs.cancel(id)}>
            {t('ent.compose.cancel')}
          </Button>
        ) : (
          <>
            {job.status === 'failed' && (
              <Button
                onClick={() => {
                  jobs.dismiss(id);
                  onAgain();
                }}
              >
                {t('notebooks.studio.retry')}
              </Button>
            )}
            <Button
              variant="plain"
              onClick={() => {
                jobs.dismiss(id);
                focusStartActions();
              }}
            >
              {t('notebooks.studio.dismiss')}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}
