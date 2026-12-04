import { useTranslation } from 'react-i18next';
import { Tooltip } from '@/components/ui/Tooltip';
import type { Source } from '@/lib/api/notebooks';
import { titleWithPages } from '@/lib/noteText';
import { useLibraryStore } from '@/store/library';

/** A small superscript button for one cited passage; it opens the passage in the Library. */
export function CitationChip({ source }: { source: Source }) {
  const { t } = useTranslation();
  const openNote = useLibraryStore((s) => s.openNote);
  const title = titleWithPages(t, source.title, source);
  return (
    <Tooltip
      content={
        <span className="block min-w-0 max-w-72 break-words py-0.5">
          <span className="block font-medium">{title}</span>
          <span className="line-clamp-4 text-fg-muted">{source.quote}</span>
        </span>
      }
    >
      <button
        type="button"
        data-cite={source.n}
        aria-label={t('notebooks.cite.label', { n: source.n, title })}
        onClick={() => void openNote(source.document_id, source)}
        className="focus-ring mx-px inline-flex h-4 min-w-4 -translate-y-1 items-center justify-center rounded-thumb bg-accent-soft px-1 align-baseline text-caption font-semibold tabular-nums text-accent-text transition-colors duration-120 ease-out hover:bg-active"
      >
        {source.n}
      </button>
    </Tooltip>
  );
}
