import { Loader2, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useStudioJobs, type StudioJob } from '@/store/studioJobs';

function Row({ job }: { job: StudioJob }) {
  const { t } = useTranslation();
  const jobs = useStudioJobs.getState();
  if (job.status === 'failed') {
    return (
      <li className="-mx-2 flex min-h-9 items-center gap-2 rounded-control px-2 py-1">
        <TriangleAlert
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 text-danger"
        />
        <span role="alert" className="min-w-0 flex-1">
          <span className="block truncate text-callout text-fg">
            {t('notebooks.studio.failed', { kind: t(`notebooks.studio.${job.kind}`) })}
          </span>
          <span className="block text-footnote text-danger">
            {t(job.error ?? 'notebooks.error.unknown')}
          </span>
        </span>
        <Button size="sm" onClick={() => void jobs.retry(job.requestId)}>
          {t('notebooks.studio.retry')}
        </Button>
        <Button size="sm" variant="plain" onClick={() => jobs.dismiss(job.requestId)}>
          {t('notebooks.studio.dismiss')}
        </Button>
      </li>
    );
  }
  return (
    <li className="-mx-2 flex min-h-9 items-center gap-2 rounded-control bg-hover px-2 py-1">
      <Loader2
        size={16}
        strokeWidth={1.6}
        aria-hidden="true"
        className="shrink-0 animate-spin text-accent-icon"
      />
      <span role="status" className="min-w-0 flex-1 truncate text-callout text-fg">
        {t(`notebooks.studio.creating.${job.kind}`)}
      </span>
      <Button size="sm" onClick={() => jobs.cancel(job.requestId)}>
        {t('notebooks.studio.stop')}
      </Button>
    </li>
  );
}

/** Running and failed generations of one notebook, for the top of "Made in this notebook". */
export function JobRows({ jobs }: { jobs: StudioJob[] }) {
  return jobs.map((job) => <Row key={job.requestId} job={job} />);
}
