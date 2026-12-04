import { Check, CircleDot, CircleSlash, Clock, ShieldAlert, X } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { EntReviewStates } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { useEntResults } from '@/store/entResults';
import { InlineMarkdown } from '../Markdown';
import { formatClock } from './exam';
import { badgesOf, stemLine, type TaskBadge, type TaskRow } from './results';
import { TaskReview } from './TaskReview';

const BADGES: Record<TaskBadge, { icon: typeof Check; label: string }> = {
  skipped: { icon: CircleSlash, label: 'ent.results.skipped' },
  slow: { icon: Clock, label: 'ent.results.slow' },
  partly: { icon: CircleDot, label: 'ent.results.partly' },
  unverified: { icon: ShieldAlert, label: 'ent.exam.unverified' },
};

function Mark({ row }: { row: TaskRow }) {
  const { t } = useTranslation();
  const [Icon, colour, label] = !row.missed
    ? [Check, 'text-success', 'ent.results.right']
    : row.points === 0
      ? [X, 'text-danger', 'ent.results.wrong']
      : // The badge beside it says "Partly right".
        [CircleDot, 'text-accent-text', null];
  return (
    <span className={cn('flex shrink-0', colour)}>
      <Icon size={16} strokeWidth={2} aria-hidden="true" />
      {label && <span className="sr-only">{t(label)}</span>}
    </span>
  );
}

/** Why a mistake has no checkbox, or what to do before ticking it. */
function reviewNote(row: TaskRow, state: EntReviewStates[string] | undefined): string | null {
  if (state === 'in_review') return 'ent.results.inReview';
  if (state === 'no_source') return 'ent.results.noSource';
  return state === 'can_add' && !row.item.verified ? 'ent.results.checkFirst' : null;
}

/** One task of the list, with its review below it while open. */
export function ResultRow({
  id,
  row,
  state,
  selectable,
  ticked,
  open,
  textAt,
}: {
  id: string;
  row: TaskRow;
  state: EntReviewStates[string] | undefined;
  /** The list has mistakes, so rows keep a column for their checkbox. */
  selectable: boolean;
  ticked: boolean;
  open: boolean;
  /** The task whose review holds the text of this context question, if this one's does not. */
  textAt: number | null;
}) {
  const { t } = useTranslation();
  const panel = useId();
  const note = reviewNote(row, state);
  const { number } = row;
  const line = stemLine(row.stem);
  return (
    <li data-task={number} className="border-border-subtle not-first:border-t-[0.5px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
        {selectable && (
          <span className="flex w-4 shrink-0 justify-center">
            {state === 'can_add' && (
              <input
                type="checkbox"
                aria-label={t('ent.results.tick', { number })}
                aria-describedby={note ? `${panel}-note` : undefined}
                checked={ticked}
                onChange={() => useEntResults.getState().toggleTick(id, row.id)}
                className="focus-ring size-4 accent-accent"
              />
            )}
          </span>
        )}
        <Mark row={row} />
        <div className="flex min-w-40 flex-1 flex-col items-start gap-1">
          {/* As wide as its column, so that a long formula is cut and not the row stretched. */}
          <p className="line-clamp-2 w-full min-w-0 break-words text-body text-fg">
            <span className="tabular-nums">{number}.</span>{' '}
            <span lang={row.item.lang}>
              {line.code ? (
                <code className="font-mono text-callout">{line.text}</code>
              ) : (
                <InlineMarkdown text={line.text} />
              )}
            </span>
          </p>
          <div className="flex flex-wrap gap-1 empty:hidden">
            {badgesOf(row).map((badge) => {
              const { icon: Icon, label } = BADGES[badge];
              return (
                <Badge
                  key={badge}
                  variant={badge === 'unverified' ? 'accent' : 'neutral'}
                  title={badge === 'slow' ? t('ent.results.slowHint') : undefined}
                >
                  <Icon size={12} strokeWidth={1.8} aria-hidden="true" />
                  {t(label)}
                </Badge>
              );
            })}
          </div>
          {note && (
            <p id={`${panel}-note`} className="text-footnote text-fg-muted">
              {t(note)}
            </p>
          )}
        </div>
        <p className="ml-auto shrink-0 text-right text-callout tabular-nums text-fg-muted">
          {t('ent.exam.points', { points: row.points, count: row.maximum })}
          {' · '}
          {formatClock(Math.floor(row.elapsed_ms / 1000) * 1000)}
        </p>
        <Button
          size="sm"
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          aria-label={t(open ? 'ent.results.closeTask' : 'ent.results.openTask', { number })}
          onClick={() => useEntResults.getState().toggleOpen(id, row.id)}
        >
          {t(open ? 'ent.results.close' : 'ent.results.open')}
        </Button>
      </div>
      {open && <TaskReview panel={panel} id={id} row={row} textAt={textAt} />}
    </li>
  );
}
