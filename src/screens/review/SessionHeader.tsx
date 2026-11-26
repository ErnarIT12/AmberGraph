import { Check, Circle, CircleDot } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { STEPS, stepOf, type Phase } from '@/lib/session';

/** "Concept 3 of 12", a thin progress bar and the four steps; the current one is marked by shape and text. */
export function SessionHeader({
  index,
  total,
  phase,
  endDisabled,
  onEnd,
}: {
  index: number;
  total: number;
  phase: Phase;
  /** A rating is being saved. */
  endDisabled: boolean;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  const label = t('review.progress', { current: index + 1, total });
  const current = STEPS.indexOf(stepOf(phase));
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={index}
          aria-label={label}
          className="h-1 flex-1 overflow-hidden rounded-full bg-control"
        >
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${(index / total) * 100}%` }}
          />
        </div>
        <span className="text-callout tabular-nums text-fg-muted">{label}</span>
        <Button size="sm" variant="plain" disabled={endDisabled} onClick={onEnd}>
          {t('review.end')}
        </Button>
      </div>
      <ol aria-label={t('review.stepsLabel')} className="flex items-center gap-5 text-callout">
        {STEPS.map((name, i) => {
          const Icon = i < current ? Check : i === current ? CircleDot : Circle;
          return (
            <li
              key={name}
              aria-current={i === current ? 'step' : undefined}
              className={cn(
                'flex items-center gap-1.5',
                i === current ? 'font-semibold text-fg' : 'text-fg-muted',
              )}
            >
              <Icon size={14} strokeWidth={1.6} aria-hidden="true" />
              {t(`review.steps.${name}`)}
              {i < current && <span className="sr-only">({t('review.steps.done')})</span>}
            </li>
          );
        })}
      </ol>
    </header>
  );
}
