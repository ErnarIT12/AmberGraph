import { BookOpenText, CalendarDays, Layers, ListChecks, Network } from 'lucide-react';
import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const TILES = [
  ['quiz', ListChecks],
  ['flashcards', Layers],
  ['mindmap', Network],
  ['plan', CalendarDays],
  ['theory', BookOpenText],
] as const satisfies ReadonlyArray<readonly [string, ComponentType<LucideProps>]>;

/** Placeholder for the generators that come next: disabled tiles only. */
export function StudioPane() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="studio-title"
      className="flex h-full flex-col gap-3 overflow-y-auto p-4"
    >
      <h2 id="studio-title" className="text-headline text-fg">
        {t('notebooks.studio.title')}
      </h2>
      <ul className="flex flex-col gap-2">
        {TILES.map(([id, Icon]) => (
          <li key={id}>
            <button
              type="button"
              disabled
              className="flex min-h-12 w-full items-center gap-3 rounded-control border-[0.5px] border-border-subtle px-3 py-2 text-left opacity-70"
            >
              <Icon
                size={16}
                strokeWidth={1.6}
                aria-hidden="true"
                className="shrink-0 text-fg-muted"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-body text-fg">{t(`notebooks.studio.${id}`)}</span>
                <span className="block text-footnote text-fg-muted">
                  {t('notebooks.studio.soon')}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
