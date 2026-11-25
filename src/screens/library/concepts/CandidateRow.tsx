import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import { rewriteRequires, type ReviewItem } from '@/store/concepts';
import { InlineEdit } from './InlineEdit';
import { scrollBehavior } from './scroll';

interface CandidateRowProps {
  item: ReviewItem;
  selected: boolean;
  /** Old title to new title for renamed candidates, so `Needs` shows current names. */
  renames: Map<string, string>;
  onSelect: () => void;
  onToggle: () => void;
  onEdit: (patch: Partial<Pick<ReviewItem, 'title' | 'definition'>>) => void;
}

/** One suggested concept: checkbox, editable title and definition, and what it builds on. */
export function CandidateRow({
  item,
  selected,
  renames,
  onSelect,
  onToggle,
  onEdit,
}: CandidateRowProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLLIElement>(null);
  const { candidate } = item;
  const requires = rewriteRequires(candidate.requires, renames);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior() });
  }, [selected]);

  return (
    <li
      ref={ref}
      data-key={candidate.key}
      aria-current={selected || undefined}
      className={cn('relative animate-pop-in', selected && 'bg-active')}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="absolute inset-y-2 left-1.5 w-0.5 rounded-full bg-accent"
        />
      )}
      <div
        onClick={onSelect}
        className="mx-4 flex min-h-11 items-start gap-3 border-b-[0.5px] border-border-subtle py-3"
      >
        <input
          type="checkbox"
          checked={item.checked}
          onChange={onToggle}
          aria-label={t('concepts.row.select', { title: item.title })}
          className="focus-ring mt-0.5 size-4 shrink-0 accent-accent"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <InlineEdit
            value={item.title}
            label={t('concepts.row.titleLabel')}
            hint={t('concepts.row.edit')}
            className="text-body font-semibold text-fg"
            onCommit={(title) => onEdit({ title })}
          />
          <InlineEdit
            multiline
            value={item.definition}
            label={t('concepts.row.definitionLabel')}
            hint={t('concepts.row.edit')}
            className="line-clamp-3 text-callout text-fg-muted"
            onCommit={(definition) => onEdit({ definition })}
          />
          {(requires.length > 0 || candidate.existing || candidate.duplicate) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote text-fg-muted">
              {requires.length > 0 && (
                <span>{t('concepts.row.needs', { list: requires.join(', ') })}</span>
              )}
              {candidate.existing && !candidate.duplicate && (
                <Badge>{t('concepts.row.inGraph')}</Badge>
              )}
              {candidate.duplicate && <span>{t('concepts.row.duplicate')}</span>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
