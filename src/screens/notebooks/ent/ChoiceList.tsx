import { Check, X } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { InlineMarkdown } from '../Markdown';
import { LETTERS } from './exam';

/**
 * Lettered options as real radios or checkboxes. With `correct` (a closed practice task) the
 * key and a wrong choice are marked with a sign and words.
 */
export function ChoiceList({
  labelledBy,
  multiple,
  options,
  selected,
  correct,
  lang,
  onPick,
}: {
  labelledBy: string;
  multiple: boolean;
  options: readonly string[];
  selected: readonly number[];
  correct: readonly number[] | null;
  lang: string | undefined;
  onPick: (option: number) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  const closed = correct !== null;
  return (
    <fieldset
      aria-labelledby={labelledBy}
      disabled={closed}
      className="flex min-w-0 flex-col gap-2"
    >
      {options.map((option, i) => {
        const chosen = selected.includes(i);
        const right = correct?.includes(i) ?? false;
        const miss = closed && chosen && !right;
        return (
          <label
            key={i}
            className={cn(
              'focus-ring-within flex min-h-12 items-center gap-3 rounded-card border-[0.5px] px-4 py-2.5 text-reading text-fg transition-colors duration-120 ease-out',
              !closed && 'cursor-pointer',
              !closed && (chosen ? 'bg-accent-soft' : 'hover:bg-hover'),
              right
                ? 'border-success'
                : miss
                  ? 'border-danger'
                  : !closed && chosen
                    ? 'border-accent'
                    : 'border-border',
            )}
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={name}
              className="size-4 shrink-0 outline-none"
              checked={chosen}
              onChange={() => onPick(i)}
            />
            <span
              aria-hidden="true"
              className="w-4 shrink-0 text-callout font-semibold text-fg-muted"
            >
              {LETTERS[i]}
            </span>
            <span lang={lang} className="min-w-0 flex-1 break-words">
              <InlineMarkdown text={option} />
            </span>
            {right && (
              <span className="inline-flex items-center gap-1 text-right text-footnote text-success">
                <Check size={14} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                {t('ent.exam.rightAnswer')}
              </span>
            )}
            {miss && (
              <span className="inline-flex items-center gap-1 text-right text-footnote text-danger">
                <X size={14} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                {t('ent.exam.yourAnswer')}
              </span>
            )}
          </label>
        );
      })}
    </fieldset>
  );
}
