import { File, FileText, Type, type LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { formatShortDate } from '@/lib/date';
import { DEMO_SOURCES, type DemoKind, type DemoSource } from '@/lib/demoData';

const KIND_ICONS: Record<DemoKind, ComponentType<LucideProps>> = {
  pdf: File,
  md: FileText,
  txt: Type,
};

function addedOn(source: DemoSource, locale: string): string {
  const date = new Date();
  date.setDate(date.getDate() - source.addedDaysAgo);
  return formatShortDate(date, locale);
}

function KindIcon({ kind, size }: { kind: DemoKind; size: number }) {
  const Icon = KIND_ICONS[kind];
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}

/** Finder-style list: hairline rows, the name column starts on the page gutter. */
export function LibraryList() {
  const { t, i18n } = useTranslation();
  const head =
    'h-8 border-b-[0.5px] border-border-subtle text-left text-callout font-medium text-fg-muted';
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col />
        <col className="w-36" />
        <col className="w-24" />
        <col className="w-24" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className={head}>
            {t('library.col.name')}
          </th>
          <th scope="col" className={head}>
            {t('library.col.kind')}
          </th>
          <th scope="col" className={head}>
            {t('library.col.added')}
          </th>
          <th scope="col" className={`${head} text-right`}>
            {t('library.col.concepts')}
          </th>
        </tr>
      </thead>
      <tbody>
        {DEMO_SOURCES.map((source) => (
          <tr key={source.id} className="h-11 border-b-[0.5px] border-border-subtle">
            <td>
              <span className="flex items-center gap-2.5">
                <span className="text-fg-muted">
                  <KindIcon kind={source.kind} size={16} />
                </span>
                <span className="truncate text-body text-fg">{t(`demo.source.${source.id}`)}</span>
              </span>
            </td>
            <td className="truncate text-callout text-fg-muted">
              {t(`library.kind.${source.kind}`)}
            </td>
            <td className="text-callout tabular-nums text-fg-muted">
              {addedOn(source, i18n.language)}
            </td>
            <td className="text-right text-callout tabular-nums text-fg-muted">
              {source.concepts}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LibraryGrid() {
  const { t, i18n } = useTranslation();
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
      {DEMO_SOURCES.map((source) => (
        <li key={source.id}>
          <Card className="flex h-full flex-col gap-3 p-4">
            <span className="flex size-10 items-center justify-center rounded-control bg-control text-fg-muted">
              <KindIcon kind={source.kind} size={20} />
            </span>
            <span className="line-clamp-2 text-headline text-fg">
              {t(`demo.source.${source.id}`)}
            </span>
            <span className="mt-auto text-callout text-fg-muted">
              {t(`library.kind.${source.kind}`)} · {addedOn(source, i18n.language)}
            </span>
          </Card>
        </li>
      ))}
    </ul>
  );
}
