import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';
import { RATINGS, type Intervals, type Rating } from '@/lib/api/session';
import { formatInterval, type RatingReason } from '@/lib/session';
import { useNow } from '../graph/useNow';
import { StepHeading } from './StepHeading';

/** Four ratings with when each brings the concept back. Keys 1 to 4 rate; the suggestion is prominent. */
export function RetainStep({
  title,
  suggested,
  reason,
  intervals,
  busy,
  failedRating,
  onRate,
}: {
  title: string;
  suggested: Rating | null;
  reason: RatingReason;
  intervals: Intervals | null;
  busy: boolean;
  failedRating: Rating | null;
  onRate: (rating: Rating) => void;
}) {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      // Typing in a field, or anything inside a dialog (the command palette), never rates.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      const rating = RATINGS[Number(event.key) - 1];
      if (rating && !event.repeat) onRate(rating);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onRate]);
  const now = useNow() / 1000;
  const emphasised = failedRating ?? suggested ?? 'good';
  // Focus starts on the suggested rating; the keys 1 to 4 work from anywhere.
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <StepHeading focus={false}>{t('review.retain.title')}</StepHeading>
        <p className="mt-1 text-body text-fg-muted">{title}</p>
      </div>
      <div>
        {suggested && (
          <p className="text-callout text-fg">
            {t('review.retain.suggested', { rating: t(`review.rate.${suggested}`) })}
          </p>
        )}
        <p className="text-callout text-fg-muted">{t(`review.retain.reason.${reason}`)}</p>
      </div>
      <div role="group" aria-label={t('review.retain.title')} className="grid grid-cols-4 gap-2">
        {RATINGS.map((rating, index) => (
          <Button
            key={rating}
            ref={rating === (suggested ?? 'good') ? start : undefined}
            size="lg"
            variant={rating === emphasised ? 'prominent' : 'bordered'}
            disabled={busy || (failedRating !== null && rating !== failedRating)}
            onClick={() => onRate(rating)}
            className="h-auto flex-col gap-0.5 px-2 py-2"
          >
            <span className="flex items-center gap-2">
              {t(`review.rate.${rating}`)}
              <Kbd className={rating === emphasised ? 'bg-accent-fg/10 text-accent-fg!' : ''}>
                {index + 1}
              </Kbd>
            </span>
            {intervals && (
              <span className="text-footnote font-normal">
                {formatInterval(intervals[rating], now, i18n.language)}
              </span>
            )}
          </Button>
        ))}
      </div>
      {failedRating && (
        <p role="alert" className="text-callout text-danger">
          {t('review.retain.error', { rating: t(`review.rate.${failedRating}`) })}
        </p>
      )}
    </div>
  );
}
