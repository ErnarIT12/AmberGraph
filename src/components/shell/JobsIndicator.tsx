import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/store/app';
import { useNotebooksStore } from '@/store/notebooks';
import { runningJobs, useStudioJobs, type StudioJob } from '@/store/studioJobs';

/** `m:ss`. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function JobRow({ job, now, onOpen }: { job: StudioJob; now: number; onOpen: () => void }) {
  const { t } = useTranslation();
  const title = useNotebooksStore((s) => s.notebooks.find((n) => n.id === job.notebookId)?.title);
  return (
    <li>
      <button
        type="button"
        aria-label={`${t(`notebooks.studio.creating.${job.kind}`)} ${title ?? ''}. ${t('jobs.open')}`}
        onClick={onOpen}
        className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-control px-2 py-1 text-left hover:bg-hover"
      >
        <Loader2
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 animate-spin text-accent-icon"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-callout text-fg">
            {t(`notebooks.studio.creating.${job.kind}`)}
          </span>
          <span className="block truncate text-footnote text-fg-muted">{title}</span>
        </span>
        <span className="shrink-0 text-footnote tabular-nums text-fg-muted">
          {formatElapsed(now - job.startedAt)}
        </span>
      </button>
    </li>
  );
}

/** "N running" in the top bar while any Studio generation runs; opens the list of them. */
export function JobsIndicator() {
  const { t } = useTranslation();
  const jobs = useStudioJobs((s) => s.jobs);
  const running = runningJobs(jobs);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const root = useRef<HTMLDivElement>(null);
  const shown = open && running.length > 0;

  useEffect(() => {
    if (!shown) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('pointerdown', away);
    };
  }, [shown]);

  return (
    <div
      ref={root}
      aria-live="polite"
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      {running.length > 0 && (
        <button
          type="button"
          aria-expanded={shown}
          aria-label={t('jobs.label')}
          onClick={() => {
            setNow(Date.now());
            setOpen(!open);
          }}
          className="focus-ring glass-chip flex h-8 items-center gap-2 rounded-full px-3 text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
        >
          <Loader2
            size={14}
            strokeWidth={1.6}
            aria-hidden="true"
            className="animate-spin text-accent-icon"
          />
          <span>{t('jobs.running', { count: running.length })}</span>
        </button>
      )}
      {shown && (
        <div className="absolute right-0 top-full z-30 mt-2 w-80 border-[0.5px] border-border bg-elevated shadow-pane max-w-[calc(100vw-32px)] rounded-card p-2">
          <p className="px-2 pb-1 pt-1 text-footnote font-medium text-fg-muted">
            {t('jobs.title')}
          </p>
          <ul>
            {running.map((job) => (
              <JobRow
                key={job.requestId}
                job={job}
                now={now}
                onOpen={() => {
                  setOpen(false);
                  useAppStore.getState().navigate('notebooks');
                  void useNotebooksStore.getState().open(job.notebookId);
                }}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
