import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SkippedNote } from '@/lib/api/library';

/** "N files were skipped" with a disclosure listing each path and the reason. */
export function SkippedBanner({ skipped }: { skipped: SkippedNote[] }) {
  const { t } = useTranslation();
  return (
    <details className="group mb-6 rounded-card border-[0.5px] border-border-subtle bg-grouped">
      <summary className="focus-ring flex min-h-(--row-h) cursor-default list-none items-center gap-2.5 rounded-card px-4 text-body text-fg [&::-webkit-details-marker]:hidden">
        <TriangleAlert
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 text-fg-muted"
        />
        <span className="flex-1">{t('library.skipped', { count: skipped.length })}</span>
        <ChevronRight
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 text-fg-faint transition-transform duration-120 ease-out group-open:rotate-90"
        />
      </summary>
      <ul className="border-t-[0.5px] border-border-subtle px-4 py-2">
        {skipped.map((note) => (
          <li key={note.path} className="py-1.5 text-callout">
            <p className="break-all text-fg">{note.path}</p>
            <p className="text-fg-muted">{t(`library.error.${note.error}`)}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
