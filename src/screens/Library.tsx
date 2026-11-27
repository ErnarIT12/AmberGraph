import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, HardDrive, Link, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import { Button } from '@/components/ui/Button';
import { DropZone } from '@/components/ui/DropZone';
import { isDemo } from '@/lib/demo';
import { DEMO_SOURCES } from '@/lib/demoData';
import { useFileDrop } from '@/lib/useFileDrop';
import { useLibraryStore } from '@/store/library';
import { AddLinkField } from './library/AddLinkField';
import { DocumentList, SearchResults } from './library/DocumentList';
import { ImportStatus } from './library/ImportStatus';
import { LibraryGrid, LibraryList } from './library/LibraryItems';
import { NoteReader } from './library/NoteReader';
import { PasteTextDialog } from './library/PasteTextDialog';
import { SearchField } from './library/SearchField';
import { SkippedBanner } from './library/SkippedBanner';
import { ViewToggle, type LibraryView } from './library/ViewToggle';

const SEARCH_DEBOUNCE_MS = 200;

export function Library() {
  const demo = isDemo();
  const note = useLibraryStore((s) => s.note);
  const [text, setText] = useState('');

  useEffect(() => {
    const { load, closeNote, search } = useLibraryStore.getState();
    if (!demo) void load();
    // Leaving the Library closes an open note and clears the search.
    return () => {
      closeNote();
      void search('');
    };
  }, [demo]);

  useEffect(() => {
    if (demo) return;
    const timer = setTimeout(
      () => void useLibraryStore.getState().search(text),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [demo, text]);

  if (note && !demo) return <NoteReader note={note} />;
  return <LibraryHome demo={demo} text={text} onTextChange={setText} />;
}

interface LibraryHomeProps {
  demo: boolean;
  text: string;
  onTextChange: (text: string) => void;
}

function LibraryHome({ demo, text, onTextChange }: LibraryHomeProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<LibraryView>('list');
  const [linking, setLinking] = useState(false);
  const [pasting, setPasting] = useState(false);
  const documents = useLibraryStore((s) => s.documents);
  const skipped = useLibraryStore((s) => s.skipped);
  const searching = useLibraryStore((s) => s.hits !== null);
  const loaded = useLibraryStore((s) => s.loaded);
  const importing = useLibraryStore((s) => s.importing);
  const vaultError = useLibraryStore((s) => s.vaultError);
  const importPaths = useLibraryStore((s) => s.importPaths);
  const pickAndImport = useLibraryStore((s) => s.pickAndImport);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragging = useFileDrop((paths, rejected) => void importPaths(paths, rejected));
  const hasDocuments = documents.length > 0;
  const pick = () => void pickAndImport();

  useEffect(() => {
    if (!hasDocuments) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasDocuments]);

  const importButton = (
    <ToolbarButton
      onClick={pick}
      disabled={importing}
      icon={<Upload size={14} strokeWidth={1.6} aria-hidden="true" />}
    >
      {t('import.action')}
    </ToolbarButton>
  );

  const linkButton = (
    <ToolbarButton
      onClick={() => setLinking((open) => !open)}
      aria-expanded={linking}
      icon={<Link size={14} strokeWidth={1.6} aria-hidden="true" />}
    >
      {t('import.link.open')}
    </ToolbarButton>
  );

  const pasteButton = (
    <ToolbarButton
      onClick={() => setPasting(true)}
      icon={<ClipboardPaste size={14} strokeWidth={1.6} aria-hidden="true" />}
    >
      {t('import.text.open')}
    </ToolbarButton>
  );

  if (demo) {
    return (
      <Page width="wide">
        <ToolbarActions>
          <ViewToggle value={view} onChange={setView} />
          {importButton}
        </ToolbarActions>
        <PageHeader
          title={t('nav.library')}
          subtitle={t('library.summary', { count: DEMO_SOURCES.length })}
        />
        <ImportStatus align="start" className="mb-4 empty:hidden" />
        {view === 'list' ? <LibraryList /> : <LibraryGrid />}
      </Page>
    );
  }

  return (
    <Page width="wide">
      <ToolbarActions>
        {hasDocuments && <SearchField ref={searchRef} value={text} onChange={onTextChange} />}
        {hasDocuments && linkButton}
        {hasDocuments && pasteButton}
        {importButton}
      </ToolbarActions>
      <PageHeader
        title={t('nav.library')}
        subtitle={hasDocuments ? t('library.summary', { count: documents.length }) : undefined}
      />
      {skipped.length > 0 && <SkippedBanner skipped={skipped} />}
      {vaultError && (
        <p className="mb-4 text-callout text-danger">{t(`library.error.${vaultError}`)}</p>
      )}
      {!hasDocuments && loaded && (
        <>
          <DropZone dragging={dragging} onImport={pick} className="min-h-56">
            <AddLinkField />
            <Button
              onClick={(event) => {
                event.stopPropagation();
                setPasting(true);
              }}
              icon={<ClipboardPaste size={14} strokeWidth={1.6} aria-hidden="true" />}
            >
              {t('import.text.open')}
            </Button>
            <ImportStatus />
          </DropZone>
          <p className="mt-4 flex items-center gap-2 text-callout text-fg-muted">
            <HardDrive size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
            {t('library.empty.note')}
          </p>
        </>
      )}
      {hasDocuments && (
        <>
          {dragging && <DropZone dragging onImport={pick} className="mb-6 min-h-32" />}
          {linking && (
            <div className="mb-4">
              <AddLinkField autoFocus />
            </div>
          )}
          <ImportStatus align="start" className="mb-4 empty:hidden" />
          {searching ? <SearchSection /> : <DocumentList documents={documents} />}
        </>
      )}
      {pasting && <PasteTextDialog onClose={() => setPasting(false)} />}
    </Page>
  );
}

function SearchSection() {
  const { t } = useTranslation();
  const hits = useLibraryStore((s) => s.hits) ?? [];
  const query = useLibraryStore((s) => s.query).trim();
  const error = useLibraryStore((s) => s.searchError);
  return (
    <section aria-label={t('library.search.label')}>
      <p role="status" className="mb-2 text-callout text-fg-muted">
        {error
          ? t(`library.error.${error}`)
          : hits.length === 0
            ? t('library.search.empty', { query })
            : t('library.search.results', { count: hits.length })}
      </p>
      <SearchResults hits={hits} />
    </section>
  );
}
