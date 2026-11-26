import { Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { importName } from '@/lib/path';
import { useLibraryStore } from '@/store/library';

interface ImportStatusProps {
  /** Adds an "Open Library" link after a successful import. */
  onOpenLibrary?: () => void;
  /** Where the summary sits: centred in a drop zone, or on the page's left edge. */
  align?: 'center' | 'start';
  className?: string;
}

/** Screen-reader friendly status for the import: busy, unavailable, error, or the last summary. */
export function ImportStatus({ onOpenLibrary, align = 'center', className }: ImportStatusProps) {
  const { t } = useTranslation();
  const importing = useLibraryStore((s) => s.importing);
  const unavailable = useLibraryStore((s) => s.unavailable);
  const error = useLibraryStore((s) => s.importError);
  const summary = useLibraryStore((s) => s.lastImport);
  const rejected = useLibraryStore((s) => s.rejected);
  const dismiss = useLibraryStore((s) => s.dismissImport);

  let content = null;
  if (importing) {
    content = <p>{t('import.importing')}</p>;
  } else if (unavailable) {
    content = (
      <p className="flex items-center gap-1.5">
        <Info size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
        {t('import.browser')}
      </p>
    );
  } else if (error) {
    content = <p className="text-danger">{t(`library.error.${error}`)}</p>;
  } else if (summary) {
    const parts = [
      summary.imported > 0 && t('import.summary.imported', { count: summary.imported }),
      summary.existing > 0 && t('import.summary.existing', { count: summary.existing }),
      summary.failed.length > 0 && t('import.summary.failed', { count: summary.failed.length }),
    ].filter(Boolean);
    const opened = summary.imported + summary.existing > 0;
    content = (
      <div
        className={cn('flex flex-col gap-1', align === 'center' ? 'items-center' : 'items-start')}
      >
        <div className="flex items-center gap-1">
          <p>{parts.join(' · ')}</p>
          {opened && onOpenLibrary && (
            <Button variant="plain" size="sm" onClick={onOpenLibrary}>
              {t('import.openLibrary')}
            </Button>
          )}
          <IconButton
            label={t('common.close')}
            icon={<X size={14} strokeWidth={1.6} aria-hidden="true" />}
            onClick={dismiss}
          />
        </div>
        {summary.failed.length > 0 && (
          <details className="max-w-full text-left">
            <summary className="focus-ring cursor-default rounded-thumb text-callout text-fg-muted">
              {t('import.details')}
            </summary>
            <ul className="mt-1 space-y-1">
              {summary.failed.map((failure) => (
                <li key={failure.path} className="break-words">
                  <span title={failure.path}>
                    {t('import.failure', {
                      name: importName(failure.path),
                      reason: t(`library.error.${failure.error}`),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    );
  }

  return (
    <div role="status" className={cn('min-h-5 text-callout text-fg-muted', className)}>
      {content}
      {rejected > 0 && !importing && <p>{t('import.rejected', { count: rejected })}</p>}
    </div>
  );
}
