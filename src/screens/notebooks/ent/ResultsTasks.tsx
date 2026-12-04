import { useTranslation } from 'react-i18next';
import { Group } from '@/components/ui/Group';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { EntReviewStates } from '@/lib/api/ent';
import { useEntResults, type ResultsState } from '@/store/entResults';
import { ResultRow } from './ResultRow';
import type { TaskRow } from './results';

/** The tasks, or only the mistakes, each of which can be opened for review. */
export function ResultsTasks({
  id,
  view,
  review,
  rows,
}: {
  id: string;
  view: ResultsState;
  review: EntReviewStates;
  rows: TaskRow[];
}) {
  const { t } = useTranslation();
  const mistakes = rows.filter((row) => row.missed);
  const clean = mistakes.length === 0;
  const shown = !clean && view.filter === 'mistakes' ? mistakes : rows;
  // The text of a context block is shown once: with the first of its questions that is open.
  const textAt = new Map<string, TaskRow>();
  for (const row of shown)
    if (row.question && view.open.includes(row.id) && !textAt.has(row.item.id))
      textAt.set(row.item.id, row);

  return (
    <section aria-labelledby="ent-results-tasks" className="flex flex-col gap-2">
      <h3 id="ent-results-tasks" className="text-headline text-fg">
        {t('ent.results.review')}
      </h3>
      {clean ? (
        <p className="text-callout text-fg-muted">{t('ent.results.clean')}</p>
      ) : (
        <SegmentedControl
          label={t('ent.results.filter')}
          className="self-start"
          value={view.filter}
          onChange={(filter) => useEntResults.getState().setFilter(id, filter)}
          options={[
            { value: 'mistakes', label: t('ent.results.mistakes', { total: mistakes.length }) },
            { value: 'all', label: t('ent.results.all', { total: rows.length }) },
          ]}
        />
      )}
      <Group>
        {shown.map((row) => {
          const holder = textAt.get(row.item.id);
          return (
            <ResultRow
              key={row.id}
              id={id}
              row={row}
              state={review[row.id]}
              selectable={!clean}
              ticked={view.ticks.includes(row.id)}
              open={view.open.includes(row.id)}
              textAt={holder && holder.id !== row.id ? holder.number : null}
            />
          );
        })}
      </Group>
    </section>
  );
}
