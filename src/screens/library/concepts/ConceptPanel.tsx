import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { conceptErrorKey } from '@/lib/api/concepts';
import { renames, selectedCount, useConceptsStore } from '@/store/concepts';
import { CandidateRow } from './CandidateRow';

/** Progress of the part being read. A 4px track with an accent fill. */
function Progress({ part, parts, label }: { part: number; parts: number; label: string }) {
  const done = parts > 0 ? Math.max(part - 1, 0) / parts : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={parts}
      aria-valuenow={Math.max(part - 1, 0)}
      className="h-1 overflow-hidden rounded-full bg-control"
    >
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-300 ease-spring"
        style={{ width: `${done * 100}%` }}
      />
    </div>
  );
}

/**
 * Review of the suggested concepts, next to the source: progress while a run is going, then the
 * list with a footer to add the checked ones. 360px, solid, with its own scroll.
 */
export function ConceptPanel() {
  const { t } = useTranslation();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const extraction = useConceptsStore((s) => s.extraction);
  const { stop, toggle, edit, select, save, discard, dismiss, start } = useConceptsStore.getState();
  const { status, items, parts, part, skipped, failedParts, selectedKey, error, finished } =
    extraction;

  const running = status === 'running';
  const busy = running || status === 'saving';
  const selected = selectedCount(items);
  const renamed = renames(items);
  const empty = status === 'review' && items.length === 0 && !error;

  // Opening the panel moves focus into it, so keyboard and screen-reader users land on it.
  useEffect(() => headingRef.current?.focus(), []);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.target !== event.currentTarget || items.length === 0) return;
    const at = items.findIndex((item) => item.candidate.key === selectedKey);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : at + step;
      const target = items[Math.min(Math.max(next, 0), items.length - 1)];
      select(target.candidate.key, 'row');
      event.preventDefault();
    } else if (event.key === ' ' && selectedKey) {
      toggle(selectedKey);
      event.preventDefault();
    }
  };

  const progress =
    part > 0 ? t('concepts.panel.progress', { part, parts }) : t('concepts.panel.starting');

  return (
    <aside
      aria-labelledby={headingId}
      className="flex h-full w-90 shrink-0 flex-col border-l-[0.5px] border-border-subtle bg-panel"
    >
      <header className="px-4 pb-3 pt-(--toolbar-h)">
        <div className="flex items-baseline gap-2">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-headline text-fg outline-none"
          >
            {t('concepts.panel.title')}
          </h2>
          {items.length > 0 && <span className="text-callout text-fg-muted">{items.length}</span>}
        </div>
        <div aria-live="polite" className="empty:hidden">
          {running && (
            <div className="mt-2 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 text-callout text-fg-muted">{progress}</p>
                <Button size="sm" onClick={() => void stop()}>
                  {t('concepts.panel.stop')}
                </Button>
              </div>
              <Progress part={part} parts={parts} label={progress} />
            </div>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t-[0.5px] border-border-subtle">
        {error && (
          <div
            role="alert"
            className="m-4 flex flex-col items-start gap-2 text-callout text-danger"
          >
            <p>{t(conceptErrorKey(error))}</p>
            {status === 'error' && (
              <Button size="sm" className="text-fg" onClick={() => void start()}>
                {t('concepts.panel.retry')}
              </Button>
            )}
          </div>
        )}
        {empty && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="text-body text-fg-muted">{t('concepts.panel.empty')}</p>
            {/* A finished run with nothing in it has no use as a draft; any other draft stays. */}
            <Button onClick={() => void (finished ? discard() : dismiss())}>
              {t('common.close')}
            </Button>
          </div>
        )}
        {items.length > 0 && (
          <ul
            tabIndex={0}
            aria-label={t('concepts.panel.list')}
            onKeyDown={onKeyDown}
            className="focus-ring"
          >
            {items.map((item) => (
              <CandidateRow
                key={item.candidate.key}
                item={item}
                selected={item.candidate.key === selectedKey}
                renames={renamed}
                onSelect={() => select(item.candidate.key, 'row')}
                onToggle={() => toggle(item.candidate.key)}
                onEdit={(patch) => edit(item.candidate.key, patch)}
              />
            ))}
          </ul>
        )}
      </div>

      {!empty && (
        <footer className="flex flex-col gap-2 border-t-[0.5px] border-border-subtle px-4 py-3">
          <div className="flex flex-col gap-0.5 text-footnote text-fg-muted">
            {items.length > 0 && (
              <p>{t('concepts.footer.selected', { selected, total: items.length })}</p>
            )}
            {skipped > 0 && <p>{t('concepts.footer.skipped', { count: skipped })}</p>}
            {failedParts.length > 0 && (
              <p>
                {t('concepts.footer.failedParts', {
                  count: failedParts.length,
                  list: failedParts
                    .map((index) => index + 1)
                    .sort((a, b) => a - b)
                    .join(', '),
                })}
              </p>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button disabled={busy} onClick={() => void discard()}>
              {t('concepts.footer.discard')}
            </Button>
            <Button
              variant="prominent"
              disabled={busy || selected === 0}
              onClick={() => void save()}
            >
              {t('concepts.footer.add', { count: selected })}
            </Button>
          </div>
        </footer>
      )}
    </aside>
  );
}
