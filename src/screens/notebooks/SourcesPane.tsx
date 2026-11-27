import { ClipboardPaste, File, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { Notebook } from '@/lib/api/notebooks';
import { isDemo } from '@/lib/demo';
import { useLibraryStore } from '@/store/library';
import { useNotebooksStore } from '@/store/notebooks';
import { KIND_ICONS } from '../library/kindIcons';
import { PasteTextDialog } from '../library/PasteTextDialog';
import { AddSourcesSheet } from './AddSourcesSheet';
import { CollapseButton } from './Panel';
import { SearchStatus } from './SearchStatus';
import { selectedSources, toggleAll, toggleExcluded } from './selection';

/** The notebook's sources: open one in the Library, or take it out of the notebook. */
export function SourcesPane({
  notebook,
  onCollapse,
}: {
  notebook: Notebook;
  onCollapse: () => void;
}) {
  const { t } = useTranslation();
  const documents = useLibraryStore((s) => s.documents);
  const update = useNotebooksStore((s) => s.update);
  const [adding, setAdding] = useState(false);
  const [pasting, setPasting] = useState(false);
  // Library documents that existed when the paste sheet opened: what is new afterwards joins.
  const knownDocs = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const selected = selectedSources(notebook);

  const setExcluded = async (excluded: string[]) =>
    setError(await useNotebooksStore.getState().setExcluded(notebook.id, excluded));

  useEffect(() => {
    if (!isDemo()) void useLibraryStore.getState().load();
  }, []);

  return (
    <section aria-labelledby="sources-title" className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="flex items-center justify-between">
          <h2 id="sources-title" className="text-headline text-fg">
            {t('notebooks.sources.title')}
          </h2>
          <CollapseButton
            panel="sources"
            side="left"
            label={t('notebooks.sources.collapse')}
            onClick={onCollapse}
          />
        </div>
        {notebook.sources.length > 0 && (
          <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-2">
            <p className="whitespace-nowrap text-footnote text-fg-muted">
              {t('notebooks.sources.selected', {
                selected: selected.length,
                total: notebook.sources.length,
              })}
            </p>
            <Button variant="plain" size="sm" onClick={() => void setExcluded(toggleAll(notebook))}>
              {t(
                selected.length === 0
                  ? 'notebooks.sources.selectAll'
                  : 'notebooks.sources.clearAll',
              )}
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-callout text-danger">
            {t(error)}
          </p>
        )}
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
                  <label className="flex size-9 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      aria-label={title}
                      checked={!notebook.excluded_sources.includes(id)}
                      onChange={() => void setExcluded(toggleExcluded(notebook, id))}
                      className="focus-ring size-4 accent-accent"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!doc}
                    onClick={() => void useLibraryStore.getState().openNote(id)}
                    className="focus-ring flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-control px-1 text-left"
                  >
                    <Icon
                      size={16}
                      strokeWidth={1.6}
                      aria-hidden="true"
                      className="shrink-0 text-fg-muted"
                    />
                    <span title={title} className="min-w-0 flex-1 truncate text-body text-fg">
                      {title}
                    </span>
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
      </div>
      <div className="flex flex-col gap-3 border-t-[0.5px] border-border-subtle p-4">
        <Button
          icon={<Plus size={14} strokeWidth={1.8} aria-hidden="true" />}
          onClick={() => setAdding(true)}
        >
          {t('notebooks.sources.add')}
        </Button>
        <Button
          icon={<ClipboardPaste size={14} strokeWidth={1.6} aria-hidden="true" />}
          onClick={() => {
            knownDocs.current = new Set(documents.map((d) => d.id));
            setPasting(true);
          }}
        >
          {t('import.text.open')}
        </Button>
        <SearchStatus sourcesKey={notebook.sources.join(',')} />
      </div>
      {adding && <AddSourcesSheet notebook={notebook} onClose={() => setAdding(false)} />}
      {pasting && (
        <PasteTextDialog
          onClose={() => {
            setPasting(false);
            const fresh = useLibraryStore
              .getState()
              .documents.filter((d) => !knownDocs.current.has(d.id))
              .map((d) => d.id);
            if (fresh.length > 0) {
              void useNotebooksStore
                .getState()
                .update(notebook.id, { sources: [...notebook.sources, ...fresh] })
                .then(setError);
            }
          }}
        />
      )}
    </section>
  );
}
