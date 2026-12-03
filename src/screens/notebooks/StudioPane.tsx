import { Brain, GraduationCap, StickyNote } from 'lucide-react';
import { useEffect, type ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Notebook } from '@/lib/api/notebooks';
import { STUDIO_KINDS } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { isDemo } from '@/lib/demo';
import { buildQueue, inSources } from '@/lib/session';
import { useNow } from '@/screens/graph/useNow';
import { useConceptsStore } from '@/store/concepts';
import { useEntStore } from '@/store/ent';
import { useSessionStore } from '@/store/session';
import { useStudioStore } from '@/store/studio';
import { CollapseButton } from './Panel';
import { noneSelected, selectedSources } from './selection';
import { GenerateSheet } from './studio/GenerateSheet';
import { ItemList } from './studio/ItemList';
import { KIND_ICONS } from './studio/kinds';

const TILE =
  'focus-ring flex min-h-18 flex-col items-start justify-between gap-2 rounded-control border-[0.5px] border-border-subtle bg-btn p-3 text-left text-body text-fg transition-colors duration-120 ease-out hover:bg-btn-hover active:bg-btn-active disabled:opacity-45';

function Tile({
  icon: Icon,
  title,
  hint,
  disabled,
  onClick,
  ent,
}: {
  icon: ComponentType<LucideProps>;
  title: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
  /** The ENT test's tile: across the grid, and where focus returns when its view closes. */
  ent?: boolean;
}) {
  return (
    <li className={cn(ent && 'col-span-2')}>
      <button
        type="button"
        data-ent-tile={ent || undefined}
        title={hint}
        disabled={disabled}
        onClick={onClick}
        className={cn(TILE, 'w-full')}
      >
        <Icon size={18} strokeWidth={1.6} aria-hidden="true" className="text-accent-icon" />
        <span className="text-callout font-medium">{title}</span>
      </button>
    </li>
  );
}

/** "Review (N)": N concepts of this notebook's active sources are due; opens the session. */
function ReviewTile({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const concepts = useConceptsStore((s) => s.concepts);
  const memory = useConceptsStore((s) => s.memory);
  const now = useNow() / 1000;
  useEffect(() => {
    if (!isDemo()) void useSessionStore.getState().refresh();
  }, []);
  const scoped = inSources(concepts, selectedSources(notebook));
  const queue = buildQueue(scoped, memory, now);
  // The label counts what the session would hold: due first, else the new ones.
  const title =
    queue.due === 0 && queue.fresh > 0
      ? t('notebooks.studio.reviewNew', { count: queue.fresh })
      : t('notebooks.studio.review', { count: queue.due });
  return (
    <Tile
      icon={Brain}
      title={title}
      hint={t('notebooks.studio.desc.review')}
      disabled={queue.items.length === 0}
      onClick={() => {
        useEntStore.getState().hide(notebook.id);
        // A session already open for this notebook is on screen: resume it, never restart it.
        if (useSessionStore.getState().scope === null) {
          useSessionStore.getState().open(scoped.map((c) => c.id));
        }
      }}
    />
  );
}

/** The ENT test, in place of the chat like an item. While a session is open it goes on. */
function EntTile({ notebook, onOpen }: { notebook: Notebook; onOpen?: () => void }) {
  const { t } = useTranslation();
  const running = useEntStore((s) => s.exams[notebook.id]?.phase === 'open');
  return (
    <Tile
      ent
      icon={GraduationCap}
      title={t(running ? 'ent.tile.continue' : 'ent.tile.title')}
      hint={t('ent.tile.hint')}
      onClick={() => {
        useStudioStore.getState().setNotesOpen(false);
        useStudioStore.getState().close();
        useSessionStore.getState().close();
        useEntStore.getState().show(notebook.id);
        onOpen?.();
      }}
    />
  );
}

/** The ENT test, generators, notes and the review session as a grid, then what was made here. */
export function StudioPane({
  notebook,
  onCollapse,
  onOpenTest,
}: {
  notebook: Notebook;
  onCollapse: () => void;
  onOpenTest?: () => void;
}) {
  const { t } = useTranslation();
  const sheet = useStudioStore((s) => s.sheet);
  const sheetTopic = useStudioStore((s) => s.sheetTopic);
  const error = useStudioStore((s) => s.error);
  const blocked = noneSelected(notebook);
  return (
    <section
      aria-labelledby="studio-title"
      className="flex h-full flex-col gap-4 overflow-y-auto p-4"
    >
      <div className="flex items-center justify-between">
        <h2 id="studio-title" className="text-headline text-fg">
          {t('notebooks.studio.title')}
        </h2>
        <CollapseButton
          panel="studio"
          side="right"
          label={t('notebooks.studio.collapse')}
          onClick={onCollapse}
          className="hidden @min-[1040px]:inline-flex"
        />
      </div>
      {blocked && (
        <p className="text-callout text-fg-muted">{t('notebooks.studio.selectSources')}</p>
      )}
      <ul className="grid grid-cols-2 gap-2">
        <EntTile notebook={notebook} onOpen={onOpenTest} />
        {STUDIO_KINDS.map((kind) => {
          const name = t(`notebooks.studio.${kind}`);
          return (
            <Tile
              key={kind}
              icon={KIND_ICONS[kind]}
              title={name}
              hint={t(`notebooks.studio.desc.${kind}`)}
              disabled={blocked}
              onClick={() => useStudioStore.getState().setSheet(kind)}
            />
          );
        })}
        <Tile
          icon={StickyNote}
          title={t('notebooks.notes.title')}
          hint={t('notebooks.notes.desc')}
          onClick={() => {
            useEntStore.getState().hide(notebook.id);
            useStudioStore.getState().setNotesOpen(true);
          }}
        />
        <ReviewTile notebook={notebook} />
      </ul>
      {error && (
        <p role="alert" className="text-callout text-danger">
          {t(error)}
        </p>
      )}
      <ItemList />
      {sheet && <GenerateSheet kind={sheet} notebook={notebook} initialTopic={sheetTopic} />}
    </section>
  );
}
