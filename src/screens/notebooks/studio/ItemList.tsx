import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { formatShortDate } from '@/lib/date';
import { useEntStore } from '@/store/ent';
import { useStudioStore } from '@/store/studio';
import { useStudioJobs } from '@/store/studioJobs';
import { JobRows } from './JobRows';
import { KIND_ICONS } from './kinds';

/** What was made in this notebook: open an item, or delete it. */
export function ItemList() {
  const { t, i18n } = useTranslation();
  const items = useStudioStore((s) => s.items);
  const openId = useStudioStore((s) => s.item?.id);
  const notebookId = useStudioStore((s) => s.notebookId);
  const allJobs = useStudioJobs((s) => s.jobs);
  // Running and failed ones of this notebook, oldest first; finished ones are in `items`.
  const jobs = Object.values(allJobs)
    .filter((j) => j.notebookId === notebookId && j.status !== 'done')
    .sort((a, b) => a.startedAt - b.startedAt);
  if (items.length === 0 && jobs.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-callout font-medium text-fg-muted">{t('notebooks.studio.made')}</h3>
      <ul className="flex flex-col gap-0.5">
        <JobRows jobs={jobs} />
        {items.map((item) => {
          const Icon = KIND_ICONS[item.kind];
          return (
            <li
              key={item.id}
              className="group -mx-2 flex items-center gap-1 rounded-control hover:bg-hover"
            >
              <button
                type="button"
                data-item-id={item.id}
                aria-current={openId === item.id ? 'true' : undefined}
                onClick={() => {
                  // A picked item replaces the ENT view; one that opens by itself waits behind it.
                  if (notebookId) useEntStore.getState().hide(notebookId);
                  void useStudioStore.getState().open(item.id);
                }}
                className="focus-ring flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-1 text-left"
              >
                <Icon
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className="shrink-0 text-fg-muted"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout text-fg">{item.title}</span>
                  <span className="block truncate text-footnote text-fg-muted">
                    {t('notebooks.studio.meta', {
                      kind: t(`notebooks.studio.${item.kind}`),
                      date: formatShortDate(new Date(item.created), i18n.language),
                    })}
                  </span>
                </span>
              </button>
              <IconButton
                label={t('notebooks.studio.delete', { title: item.title })}
                icon={<Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />}
                className="mr-1 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                onClick={() => void useStudioStore.getState().remove(item.id)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
