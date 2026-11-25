import { File, FileText, Type, type LucideProps } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import type { LibraryDocument, SearchHit } from '@/lib/api/library';
import { useLibraryStore } from '@/store/library';
import { Snippet } from './Snippet';

const KIND_ICONS: Record<LibraryDocument['kind'], ComponentType<LucideProps>> = {
  pdf: File,
  md: FileText,
  txt: Type,
};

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
  return (
    <ul>
      {documents.map((doc) => {
        const Icon = KIND_ICONS[doc.kind];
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
            <Badge>{t(`library.kind.${doc.kind}`)}</Badge>
          </Row>
        );
      })}
    </ul>
  );
}

export function SearchResults({ hits }: { hits: SearchHit[] }) {
  const openNote = useLibraryStore((s) => s.openNote);
  return (
    <ul>
      {hits.map((hit) => (
        <Row key={hit.chunk_id} onOpen={() => void openNote(hit.document_id, hit)}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-medium text-fg">{hit.title}</span>
            <span className="line-clamp-2 text-callout text-fg-muted">
              <Snippet text={hit.snippet} />
            </span>
          </span>
        </Row>
      ))}
    </ul>
  );
}
