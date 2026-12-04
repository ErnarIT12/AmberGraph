import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import type { LibraryDocument, SearchHit } from '@/lib/api/library';
import { pagesLabel } from '@/lib/noteText';
import { conceptCounts, useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { KIND_ICONS } from './kindIcons';
import { Snippet } from './Snippet';

/** One Finder-style row. Its content stays on the page gutter; the hover fill reaches past it. */
function Row({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <li className="border-b-[0.5px] border-border-subtle">
      <button
        type="button"
        onClick={onOpen}
        className="focus-ring -mx-3 flex min-h-14 w-[calc(100%+1.5rem)] items-center gap-3 rounded-control px-3 py-2 text-left transition-colors duration-120 ease-out hover:bg-hover active:bg-active"
      >
        {children}
      </button>
    </li>
  );
}

export function DocumentList({ documents }: { documents: LibraryDocument[] }) {
  const { t } = useTranslation();
  const openNote = useLibraryStore((s) => s.openNote);
  const concepts = useConceptsStore((s) => s.concepts);
  const counts = useMemo(() => conceptCounts(concepts), [concepts]);

  useEffect(() => {
    void useConceptsStore.getState().loadConcepts();
  }, []);

  return (
    <ul>
      {documents.map((doc) => {
        const Icon = KIND_ICONS[doc.kind];
        const count = counts.get(doc.id) ?? 0;
        return (
          <Row key={doc.id} onOpen={() => void openNote(doc.id)}>
            <Icon
              size={16}
              strokeWidth={1.6}
              aria-hidden="true"
              className="shrink-0 text-fg-muted"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body text-fg">{doc.title}</span>
              <span className="block truncate text-callout text-fg-muted">{doc.path}</span>
            </span>
            {count > 0 && (
              <span className="shrink-0 whitespace-nowrap text-footnote text-fg-muted">
                {t('concepts.count', { count })}
              </span>
            )}
            <Badge>{t(`library.kind.${doc.kind}`)}</Badge>
          </Row>
        );
      })}
    </ul>
  );
}

export function SearchResults({ hits }: { hits: SearchHit[] }) {
  const { t } = useTranslation();
  const openNote = useLibraryStore((s) => s.openNote);
  return (
    <ul>
      {hits.map((hit) => {
        const pages = pagesLabel(t, hit);
        return (
          <Row key={hit.chunk_id} onOpen={() => void openNote(hit.document_id, hit)}>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-body font-medium text-fg">{hit.title}</span>
                {pages && <span className="shrink-0 text-footnote text-fg-muted">{pages}</span>}
              </span>
              <span className="line-clamp-2 text-callout text-fg-muted">
                <Snippet text={hit.snippet} />
              </span>
            </span>
          </Row>
        );
      })}
    </ul>
  );
}
