import { Loader2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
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
  const failed = job.status === 'failed';
  const task = failed
    ? t(`notebooks.studio.failedKind.${job.kind}`)
    : t(`notebooks.studio.creating.${job.kind}`);
  return (
    <li>
      <button
        type="button"
        aria-label={t('jobs.openRow', { task, notebook: title ?? '' })}
        onClick={onOpen}
        className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-control px-2 py-1 text-left hover:bg-hover"
      >
        {failed ? (
          <TriangleAlert
            size={16}
            strokeWidth={1.6}
            aria-hidden="true"
            className="shrink-0 text-danger"
          />
        ) : (
          <Loader2
            size={16}
            strokeWidth={1.6}
            aria-hidden="true"
            className="shrink-0 animate-spin text-accent-icon"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-callout text-fg">{task}</span>
          <span className="block truncate text-footnote text-fg-muted">{title}</span>
        </span>
        {!failed && (
          <span aria-hidden="true" className="shrink-0 text-footnote tabular-nums text-fg-muted">
            {formatElapsed(now - job.startedAt)}
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * "N running" in the top bar while a Studio generation runs, "N failed" (until dismissed in the
 * notebook) after one fails; opens the list of them.
 */
export function JobsIndicator() {
  const { t } = useTranslation();
  const jobs = useStudioJobs((s) => s.jobs);
  const running = runningJobs(jobs);
  const failed = Object.values(jobs).filter((j) => j.status === 'failed');
  const all = [...running, ...failed];
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const root = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  // Nothing left to list: the popover must not come back open with the next job.
  if (open && all.length === 0) setOpen(false);
  const shown = open && all.length > 0;
  const text =
    running.length > 0
      ? t('jobs.running', { count: running.length })
      : failed.length > 0
        ? t('jobs.failed', { count: failed.length })
        : '';

  const close = () => {
    if (root.current?.contains(document.activeElement)) pill.current?.focus();
    setOpen(false);
  };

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
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      {/* Always mounted, so a change of the count is announced. */}
      <span aria-live="polite" className="sr-only">
        {text}
      </span>
      {all.length > 0 && (
        <button
          ref={pill}
          type="button"
          aria-expanded={shown}
          aria-label={t('jobs.title')}
          onClick={() => {
            setNow(Date.now());
            if (open) close();
            else setOpen(true);
          }}
          className={cn(
            'focus-ring glass-chip flex h-8 items-center gap-2 rounded-full px-3 text-callout transition-colors duration-120 ease-out hover:bg-hover',
            running.length === 0 ? 'text-danger' : 'text-fg-muted hover:text-fg',
          )}
        >
          {running.length > 0 ? (
            <Loader2
              size={14}
              strokeWidth={1.6}
              aria-hidden="true"
              className="animate-spin text-accent-icon"
            />
          ) : (
            <TriangleAlert size={14} strokeWidth={1.6} aria-hidden="true" />
          )}
          <span aria-hidden="true">{text}</span>
        </button>
      )}
      {shown && (
        <div
          role="group"
          aria-label={t('jobs.title')}
          className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-32px)] rounded-card border-[0.5px] border-border bg-elevated p-2 shadow-pane"
        >
          <p className="px-2 pb-1 pt-1 text-footnote font-medium text-fg-muted">
            {t('jobs.title')}
          </p>
          <ul>
            {all.map((job) => (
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
