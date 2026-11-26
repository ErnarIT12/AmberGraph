import { File, FileText, Type, X } from 'lucide-react';
import { useEffect, type ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/IconButton';
import type { LibraryDocument } from '@/lib/api/library';
import type { Notebook } from '@/lib/api/notebooks';
import { isDemo } from '@/lib/demo';
import { useLibraryStore } from '@/store/library';
import { useNotebooksStore } from '@/store/notebooks';

const KIND_ICONS: Record<LibraryDocument['kind'], ComponentType<LucideProps>> = {
  pdf: File,
  md: FileText,
  txt: Type,
};

/** The notebook's sources: open one in the Library, or take it out of the notebook. */
export function SourcesPane({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const documents = useLibraryStore((s) => s.documents);
  const update = useNotebooksStore((s) => s.update);

  useEffect(() => {
    if (!isDemo()) void useLibraryStore.getState().load();
  }, []);

  return (
    <section
      aria-labelledby="sources-title"
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-4"
    >
      <h2 id="sources-title" className="text-headline text-fg">
        {t('notebooks.sources.title')}
      </h2>
      {notebook.sources.length === 0 ? (
        <p className="text-callout text-fg-muted">{t('notebooks.sources.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {notebook.sources.map((id) => {
            const doc = documents.find((d) => d.id === id);
            const title = doc?.title ?? t('notebooks.sources.missing');
            const Icon = doc ? KIND_ICONS[doc.kind] : File;
            return (
              <li
                key={id}
                className="group -mx-2 flex items-center gap-1 rounded-control hover:bg-hover"
              >
                <button
                  type="button"
                  disabled={!doc}
                  onClick={() => void useLibraryStore.getState().openNote(id)}
                  className="focus-ring flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-control px-2 text-left"
                >
                  <Icon
                    size={16}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className="shrink-0 text-fg-muted"
                  />
                  <span className="min-w-0 flex-1 truncate text-body text-fg">{title}</span>
                  {doc && <Badge>{t(`notebooks.sources.kind.${doc.kind}`)}</Badge>}
                </button>
                <IconButton
                  label={t('notebooks.sources.remove', { title })}
                  icon={<X size={14} strokeWidth={1.8} aria-hidden="true" />}
                  className="mr-1 size-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={() =>
                    void update(notebook.id, {
                      sources: notebook.sources.filter((source) => source !== id),
                    })
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
