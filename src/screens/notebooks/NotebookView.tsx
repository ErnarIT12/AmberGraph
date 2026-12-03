import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/cn';
import type { Notebook } from '@/lib/api/notebooks';
import { useEntStore } from '@/store/ent';
import { useSessionStore } from '@/store/session';
import { useStudioStore } from '@/store/studio';
import { ChatPane } from './ChatPane';
import { EntView } from './ent/EntView';
import { NotebookHeader } from './NotebookHeader';
import { NotesView } from './NotesView';
import { SourcesPane } from './SourcesPane';
import { StudioPane } from './StudioPane';
import { ReviewSession } from '../review/ReviewSession';
import { focusToggle, Panel, Rail } from './Panel';
import { ItemView } from './studio/ItemView';

/**
 * One notebook: a thin header, then Sources, Chat and Studio as floating panels. Studio moves
 * behind a Chat | Studio switch when the window is narrow so the chat keeps its room; on wide
 * windows Sources and Studio fold into slim rails.
 */
export function NotebookView({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const notesOpen = useStudioStore((s) => s.notesOpen);
  const reviewOpen = useSessionStore((s) => s.scope !== null);
  const studioItem = useStudioStore((s) => s.item !== null) || notesOpen;
  const entOpen = useEntStore((s) => s.exams[notebook.id]?.visible ?? false);
  // A running test, paused too, takes the whole width: the panels beside it would invite looking
  // things up, and it needs the room. They are only hidden, so they come back as they were.
  const testing = useEntStore((s) => s.exams[notebook.id]?.phase === 'open') && entOpen;
  const itemOpen = studioItem || reviewOpen || entOpen;
  const sheetOpen = useStudioStore((s) => s.sheet !== null);
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [studioOpen, setStudioOpen] = useState(true);
  // On narrow windows Studio shares the main column with the chat; this picks which one shows.
  const [pane, setPane] = useState<'chat' | 'studio'>('chat');
  const studioMain = pane === 'studio';
  // An item that opens (a new one is generated, or one is picked) shows in the chat's place.
  const shown = testing ? 'test' : entOpen ? 'ent' : itemOpen ? 'item' : 'chat';
  const [wasShown, setWasShown] = useState(shown);
  if (shown !== wasShown) {
    setWasShown(shown);
    if (shown !== 'chat') setPane('chat');
  }
  // A generator opened from the chat (Make in Studio) brings Studio forward.
  const [sheetWasOpen, setSheetWasOpen] = useState(sheetOpen);
  if (sheetOpen !== sheetWasOpen) {
    setSheetWasOpen(sheetOpen);
    if (sheetOpen) {
      setPane('studio');
      setStudioOpen(true);
    }
  }
  const notebookId = notebook.id;
  useEffect(() => {
    void useStudioStore.getState().enter(notebookId);
    // The tile has to say whether a test is waiting.
    void useEntStore.getState().load(notebookId);
    return () => useStudioStore.getState().leave();
  }, [notebookId]);
  // A Studio item replaces the session. (Opening or closing a notebook ends it, in the store.)
  useEffect(() => {
    if (studioItem) useSessionStore.getState().close();
  }, [studioItem]);
  return (
    <div className="flex h-full flex-col">
      <NotebookHeader notebook={notebook} />
      <div className="@container flex min-h-0 flex-1 flex-col gap-(--shell-gap) px-(--shell-gap) pb-(--shell-gap)">
        <div className={testing ? 'hidden' : 'flex shrink-0 justify-center @min-[1040px]:hidden'}>
          <SegmentedControl
            label={t('notebooks.panes')}
            value={pane}
            onChange={(value) => {
              setPane(value);
              if (value === 'studio') setStudioOpen(true);
            }}
            options={[
              { value: 'chat', label: t('notebooks.chat.label') },
              { value: 'studio', label: t('notebooks.studio.title') },
            ]}
          />
        </div>
        <div className="flex min-h-0 flex-1 gap-(--shell-gap)">
          <Panel className={testing ? 'hidden' : cn('shrink-0', sourcesOpen ? 'w-75' : 'w-12')}>
            {sourcesOpen ? (
              <SourcesPane
                notebook={notebook}
                onCollapse={() => {
                  setSourcesOpen(false);
                  focusToggle('sources');
                }}
              />
            ) : (
              <Rail
                panel="sources"
                side="left"
                label={t('notebooks.sources.expand')}
                onExpand={() => {
                  setSourcesOpen(true);
                  focusToggle('sources');
                }}
              >
                {t('notebooks.sources.title')}
              </Rail>
            )}
          </Panel>
          <Panel
            className={cn(
              'flex-1',
              !testing && '@min-[1040px]:block',
              !testing && studioMain && 'hidden',
            )}
          >
            {entOpen ? (
              // Over anything that opens by itself meanwhile: a test is never pushed aside.
              <EntView key={notebook.id} notebook={notebook} />
            ) : reviewOpen ? (
              <ReviewSession />
            ) : notesOpen ? (
              <NotesView notebook={notebook} />
            ) : (
              studioItem && <ItemView />
            )}
            {/* Kept mounted behind an open item, so the draft message stays. */}
            <div className={itemOpen ? 'hidden' : 'h-full'}>
              <ChatPane notebook={notebook} />
            </div>
          </Panel>
          <Panel
            className={
              testing
                ? 'hidden'
                : cn(
                    '@min-[1040px]:block @min-[1040px]:flex-none',
                    studioOpen ? '@min-[1040px]:w-80' : '@min-[1040px]:w-12',
                    studioMain ? 'block flex-1' : 'hidden',
                  )
            }
          >
            {studioOpen ? (
              <StudioPane
                notebook={notebook}
                onOpenTest={() => setPane('chat')}
                onCollapse={() => {
                  setStudioOpen(false);
                  focusToggle('studio');
                }}
              />
            ) : (
              <Rail
                panel="studio"
                side="right"
                label={t('notebooks.studio.expand')}
                onExpand={() => {
                  setStudioOpen(true);
                  focusToggle('studio');
                }}
              >
                {t('notebooks.studio.title')}
              </Rail>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
