import { CalendarClock, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import type { Notebook } from '@/lib/api/notebooks';
import { examText } from './exam';

const CARD =
  'focus-ring flex min-h-36 flex-col rounded-card p-4 text-left transition-colors duration-120 ease-out hover:bg-hover active:bg-active';

/** One notebook: title, goal, exam countdown and the number of sources. */
export function NotebookCard({ notebook, onOpen }: { notebook: Notebook; onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <Card>
      <button type="button" onClick={onOpen} className={`${CARD} w-full`}>
        <h2 className="line-clamp-2 text-title3 text-fg">{notebook.title}</h2>
        {notebook.goal && (
          <p className="mt-1 line-clamp-2 text-callout text-fg-muted">{notebook.goal}</p>
        )}
        <span className="mt-auto flex items-center gap-2 pt-4">
          {notebook.exam_date && (
            <span className="flex min-w-0 items-center gap-1.5 text-callout text-fg-muted">
              <CalendarClock size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
              <span className="truncate">
                {t('notebooks.exam.label', { when: examText(t, notebook.exam_date) })}
              </span>
            </span>
          )}
          <Badge className="ml-auto">
            {t('notebooks.sources.count', { count: notebook.sources.length })}
          </Badge>
        </span>
      </button>
    </Card>
  );
}

/** The last card of the grid. */
export function NewNotebookCard({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${CARD} items-center justify-center gap-2 border border-dashed border-border-strong text-callout font-medium text-fg-muted hover:text-fg`}
    >
      <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
      {t('notebooks.new')}
    </button>
  );
}
