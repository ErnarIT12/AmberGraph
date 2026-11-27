import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ToolbarActions } from '@/components/shell/ToolbarSlot';
import { ToolbarButton } from '@/components/shell/ToolbarButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/cn';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { useStudioStore } from '@/store/studio';
import { ChatPane } from './ChatPane';
import { GoalBar } from './GoalBar';
import { NotesView } from './NotesView';
import { SourcesPane } from './SourcesPane';
import { StudioPane } from './StudioPane';
import { ItemView } from './studio/ItemView';

/**
 * One notebook: title and goal on top, then Sources, Chat and Studio side by side. Studio
 * moves behind a Chat | Studio switch when the window is narrow so the chat keeps its room.
 */
export function NotebookView({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const close = useNotebooksStore((s) => s.close);
  const notesOpen = useStudioStore((s) => s.notesOpen);
  const itemOpen = useStudioStore((s) => s.item !== null) || notesOpen;
  const sheetOpen = useStudioStore((s) => s.sheet !== null);
  // Below 860px Studio shares the main column with the chat; this picks which one shows.
  const [pane, setPane] = useState<'chat' | 'studio'>('chat');
  const studioMain = pane === 'studio';
  // An item that opens (a new one is generated, or one is picked) shows in the chat's place.
  const [wasOpen, setWasOpen] = useState(itemOpen);
  if (itemOpen !== wasOpen) {
    setWasOpen(itemOpen);
    if (itemOpen) setPane('chat');
  }
  // A generator opened from the chat (Make in Studio) brings Studio forward.
  const [sheetWasOpen, setSheetWasOpen] = useState(sheetOpen);
  if (sheetOpen !== sheetWasOpen) {
    setSheetWasOpen(sheetOpen);
    if (sheetOpen) setPane('studio');
  }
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
      <div className="@container flex min-h-0 flex-1 flex-col border-t-[0.5px] border-border-subtle">
        <div className="flex shrink-0 justify-center border-b-[0.5px] border-border-subtle py-2 @min-[860px]:hidden">
          <SegmentedControl
            label={t('notebooks.panes')}
            value={pane}
            onChange={setPane}
            options={[
              { value: 'chat', label: t('notebooks.chat.label') },
              { value: 'studio', label: t('notebooks.studio.title') },
            ]}
          />
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="w-60 shrink-0 border-r-[0.5px] border-border-subtle">
            <SourcesPane notebook={notebook} />
          </div>
          <div className={cn('min-w-0 flex-1 @min-[860px]:block', studioMain && 'hidden')}>
            {notesOpen ? <NotesView notebook={notebook} /> : itemOpen && <ItemView />}
            {/* Kept mounted behind an open item, so the draft message stays. */}
            <div className={itemOpen ? 'hidden' : 'h-full'}>
              <ChatPane notebook={notebook} />
            </div>
          </div>
          <div
            className={cn(
              'min-w-0 border-l-[0.5px] border-border-subtle @min-[860px]:block @min-[860px]:w-65 @min-[860px]:flex-none',
              studioMain ? 'block flex-1' : 'hidden',
            )}
          >
            <StudioPane notebook={notebook} />
          </div>
        </div>
      </div>
    </div>
  );
}
