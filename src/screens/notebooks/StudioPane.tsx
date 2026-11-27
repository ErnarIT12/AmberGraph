import { Loader2, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Notebook } from '@/lib/api/notebooks';
import { STUDIO_KINDS } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { useStudioStore } from '@/store/studio';
import { noneSelected } from './selection';
import { GenerateSheet } from './studio/GenerateSheet';
import { ItemList } from './studio/ItemList';
import { KIND_ICONS } from './studio/kinds';

const TILE =
  'flex min-h-12 w-full items-center gap-3 rounded-control border-[0.5px] border-border-subtle px-3 py-2 text-left';

/** Five generators as tiles, then what was made in this notebook. */
export function StudioPane({ notebook }: { notebook: Notebook }) {
  const { t } = useTranslation();
  const generating = useStudioStore((s) => s.generating);
  const sheet = useStudioStore((s) => s.sheet);
  const sheetTopic = useStudioStore((s) => s.sheetTopic);
  const error = useStudioStore((s) => s.error);
  const blocked = noneSelected(notebook);
  return (
    <section
      aria-labelledby="studio-title"
      className="flex h-full flex-col gap-4 overflow-y-auto p-4"
    >
      <h2 id="studio-title" className="text-headline text-fg">
        {t('notebooks.studio.title')}
      </h2>
      {blocked && (
        <p className="text-callout text-fg-muted">{t('notebooks.studio.selectSources')}</p>
      )}
      <ul className="flex flex-col gap-2">
        <li>
          <button
            type="button"
            onClick={() => useStudioStore.getState().setNotesOpen(true)}
            className={cn(
              TILE,
              'focus-ring transition-colors duration-120 ease-out hover:bg-hover active:bg-active',
            )}
          >
            <StickyNote
              size={16}
              strokeWidth={1.6}
              aria-hidden="true"
              className="shrink-0 text-accent-icon"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-body text-fg">{t('notebooks.notes.title')}</span>
              <span className="block text-footnote text-fg-muted">{t('notebooks.notes.desc')}</span>
            </span>
          </button>
        </li>
        {STUDIO_KINDS.map((kind) => {
          const Icon = KIND_ICONS[kind];
          const name = t(`notebooks.studio.${kind}`);
          if (generating?.kind === kind) {
            return (
              <li key={kind}>
                <div className={cn(TILE, 'bg-hover')}>
                  <Loader2
                    size={16}
                    strokeWidth={1.6}
                    aria-hidden="true"
                    className="shrink-0 animate-spin text-accent-icon"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body text-fg">{name}</span>
                    <span role="status" className="block text-footnote text-fg-muted">
                      {t('notebooks.studio.generating')}
                    </span>
                  </span>
                  <Button size="sm" onClick={() => useStudioStore.getState().stop()}>
                    {t('notebooks.studio.stop')}
                  </Button>
                </div>
              </li>
            );
          }
          return (
            <li key={kind}>
              <button
                type="button"
                disabled={generating !== null || blocked}
                onClick={() => useStudioStore.getState().setSheet(kind)}
                className={cn(
                  TILE,
                  'focus-ring transition-colors duration-120 ease-out hover:bg-hover active:bg-active disabled:opacity-45',
                )}
              >
                <Icon
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="shrink-0 text-accent-icon"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-body text-fg">{name}</span>
                  <span className="block text-footnote text-fg-muted">
                    {t(`notebooks.studio.desc.${kind}`)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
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
