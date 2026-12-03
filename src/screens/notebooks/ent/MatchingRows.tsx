import { Check, X } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { InlineMarkdown } from '../Markdown';
import { LETTERS } from './exam';

/** The shared lettered answers, then a radio group of letters for each item on the left. */
export function MatchingRows({
  left,
  right,
  selected,
  correct,
  lang,
  onPick,
}: {
  left: readonly string[];
  right: readonly string[];
  selected: readonly (number | null)[];
  correct: readonly (number | null)[] | null;
  lang: string | undefined;
  onPick: (option: number, row: number) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const closed = correct !== null;
  return (
    <div className="@container flex flex-col gap-2">
      <ul
        aria-label={t('ent.exam.choices')}
        className="mb-1 grid gap-x-6 gap-y-1.5 text-reading text-fg @min-[480px]:grid-cols-2"
      >
        {right.map((answer, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="w-4 shrink-0 text-callout font-semibold text-fg-muted">
              {LETTERS[i]}
            </span>
            <span id={`${id}-answer-${i}`} lang={lang} className="min-w-0 break-words">
              <InlineMarkdown text={answer} />
            </span>
          </li>
        ))}
      </ul>
      {left.map((entry, row) => {
        const key = correct?.[row];
        const hit = closed && selected[row] === key;
        return (
          <fieldset key={row} data-row={row} aria-labelledby={`${id}-row-${row}`} disabled={closed}>
            <div className="flex flex-wrap items-center gap-3 rounded-card border-[0.5px] border-border px-4 py-3">
              <p
                id={`${id}-row-${row}`}
                className="min-w-40 flex-1 break-words text-reading text-fg"
              >
                {row + 1}.{' '}
                <span lang={lang}>
                  <InlineMarkdown text={entry} />
                </span>
              </p>
              <div className="flex shrink-0 gap-0.5 rounded-control bg-control p-0.5">
                {right.map((_, i) => (
                  <label key={i} className={cn('relative', !closed && 'cursor-pointer')}>
                    <input
                      type="radio"
                      name={`${id}-${row}`}
                      aria-label={LETTERS[i]}
                      aria-describedby={`${id}-answer-${i}`}
                      className="peer sr-only"
                      checked={selected[row] === i}
                      onChange={() => onPick(i, row)}
                    />
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-10 items-center justify-center rounded-thumb text-callout text-fg peer-checked:bg-accent peer-checked:font-bold peer-checked:text-accent-fg peer-checked:underline peer-focus-visible:outline-3 peer-focus-visible:outline-accent-ring"
                    >
                      {LETTERS[i]}
                    </span>
                  </label>
                ))}
              </div>
              {closed && typeof key === 'number' && (
                <p
                  className={cn(
                    'flex w-full items-center gap-1 text-footnote',
                    hit ? 'text-success' : 'text-danger',
                  )}
                >
                  {hit ? (
                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <X size={14} strokeWidth={2} aria-hidden="true" />
                  )}
                  {t('ent.exam.rowKey', { letter: LETTERS[key] })}
                </p>
              )}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
