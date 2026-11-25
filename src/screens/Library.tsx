import { useState } from 'react';
import { HardDrive, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import { DropZone, ImportNote, useImportNote } from '@/components/ui/DropZone';
import { isDemo } from '@/lib/demo';
import { DEMO_SOURCES } from '@/lib/demoData';
import { LibraryGrid, LibraryList } from './library/LibraryItems';
import { ViewToggle, type LibraryView } from './library/ViewToggle';

export function Library() {
  const { t } = useTranslation();
  const demo = isDemo();
  const [view, setView] = useState<LibraryView>('list');
  const { noted, trigger } = useImportNote();

  return (
    <Page width="wide">
      <ToolbarActions>
        {demo && <ViewToggle value={view} onChange={setView} />}
        <ToolbarButton
          onClick={trigger}
          icon={<Upload size={14} strokeWidth={1.6} aria-hidden="true" />}
        >
          {t('import.action')}
        </ToolbarButton>
      </ToolbarActions>
      <PageHeader
        title={t('nav.library')}
        subtitle={demo ? t('library.summary', { count: DEMO_SOURCES.length }) : undefined}
      />
      {demo ? (
        <>
          {noted && (
            <div className="mb-4">
              <ImportNote show />
            </div>
          )}
          {view === 'list' ? <LibraryList /> : <LibraryGrid />}
        </>
      ) : (
        <>
          <DropZone noted={noted} onImport={trigger} className="min-h-56" />
          <p className="mt-4 flex items-center gap-2 text-callout text-fg-muted">
            <HardDrive size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
            {t('library.empty.note')}
          </p>
        </>
      )}
    </Page>
  );
}
