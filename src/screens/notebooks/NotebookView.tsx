import { ChevronLeft } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { useStudioStore } from '@/store/studio';
import { ChatPane } from './ChatPane';
import { GoalBar } from './GoalBar';
import { SourcesPane } from './SourcesPane';
import { StudioPane } from './StudioPane';
import { ItemView } from './studio/ItemView';

/**
 * One notebook: title and goal on top, then Sources, Chat and Studio side by side. Studio
 * steps aside when the window is narrow so the chat keeps its room.
 */
export function NotebookView({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const close = useNotebooksStore((s) => s.close);
  const itemOpen = useStudioStore((s) => s.item !== null);
  const notebookId = notebook.id;
  useEffect(() => {
    void useStudioStore.getState().enter(notebookId);
    return () => useStudioStore.getState().leave();
  }, [notebookId]);
  return (
    <div className="flex h-full flex-col pt-(--toolbar-h)">
      <ToolbarActions>
        <ToolbarButton
          onClick={close}
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
        >
          {t('notebooks.back')}
        </ToolbarButton>
      </ToolbarActions>
      <header className="shrink-0 px-(--gutter) pb-2 pt-2">
        <h1 className="truncate text-title2 text-fg">{notebook.title}</h1>
      </header>
      <GoalBar notebook={notebook} />
      <div className="@container min-h-0 flex-1 border-t-[0.5px] border-border-subtle">
        <div className="flex h-full">
          <div className="w-60 shrink-0 border-r-[0.5px] border-border-subtle">
            <SourcesPane notebook={notebook} />
          </div>
          <div className="min-w-0 flex-1">
            {itemOpen && <ItemView />}
            {/* Kept mounted behind an open item, so the draft message stays. */}
            <div className={itemOpen ? 'hidden' : 'h-full'}>
              <ChatPane notebook={notebook} />
            </div>
          </div>
          <div className="hidden w-65 shrink-0 border-l-[0.5px] border-border-subtle @min-[860px]:block">
            <StudioPane notebook={notebook} />
          </div>
        </div>
      </div>
    </div>
  );
}
