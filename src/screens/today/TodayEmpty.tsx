import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DropZone } from '@/components/ui/DropZone';
import { Card } from '@/components/ui/Card';
import { useFileDrop } from '@/lib/useFileDrop';
import { useAppStore } from '@/store/app';
import { useLibraryStore } from '@/store/library';
import { ImportStatus } from '../library/ImportStatus';

/** First run: one onboarding card, no stats. */
export function TodayEmpty() {
  const { t } = useTranslation();
  const openSettings = useAppStore((s) => s.openSettings);
  const navigate = useAppStore((s) => s.navigate);
  const importPaths = useLibraryStore((s) => s.importPaths);
  const pickAndImport = useLibraryStore((s) => s.pickAndImport);
  const dragging = useFileDrop((paths, rejected) => void importPaths(paths, rejected));
  return (
    <Card>
      <div className="p-6">
        <h2 className="text-title3 text-fg">{t('today.empty.title')}</h2>
        <p className="mt-1 text-body text-fg-muted">{t('today.empty.body')}</p>
        <DropZone className="mt-5" dragging={dragging} onImport={() => void pickAndImport()}>
          <ImportStatus onOpenLibrary={() => navigate('library')} />
        </DropZone>
      </div>
      <button
        type="button"
        onClick={() => openSettings('ai')}
        className="focus-ring flex h-(--row-h) w-full items-center gap-2 rounded-b-card border-t-[0.5px] border-border-subtle px-6 text-left text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg focus-visible:-outline-offset-3!"
      >
        <span className="flex-1">{t('today.empty.model')}</span>
        <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" className="text-fg-faint" />
      </button>
    </Card>
  );
}
