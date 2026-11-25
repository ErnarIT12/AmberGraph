import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Kbd } from '@/components/ui/Kbd';
import { DEMO_REVIEW_TOTAL } from '@/lib/demoData';
import { cn } from '@/lib/cn';

export const RATINGS = ['again', 'hard', 'good', 'easy'] as const;
export type Rating = (typeof RATINGS)[number];

/** Review card mock (sample data, `?demo=1`): question, Show answer, then four ratings (keys 1-4). */
export function ReviewCard() {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(3);

  const rate = useCallback(() => {
    setRevealed(false);
    setDone((n) => Math.min(n + 1, DEMO_REVIEW_TOTAL));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!revealed && event.key === ' ') {
        event.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
        rate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revealed, rate]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={DEMO_REVIEW_TOTAL}
          aria-valuenow={done}
          aria-label={t('review.card.progress', { current: done, total: DEMO_REVIEW_TOTAL })}
          className="h-1 flex-1 overflow-hidden rounded-full bg-control"
        >
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${(done / DEMO_REVIEW_TOTAL) * 100}%` }}
          />
        </div>
        <span className="text-callout tabular-nums text-fg-muted">
          {t('review.card.progress', { current: done, total: DEMO_REVIEW_TOTAL })}
        </span>
      </div>

      <Card className="flex min-h-72 flex-col p-8">
        <Badge variant="neutral" className="self-start">
          {t('graph.node.lr')}
        </Badge>
        <h2 className="mt-4 text-title2 text-fg">{t('demo.review.question')}</h2>
        <div className="mt-auto pt-6">
          {revealed ? (
            <p className="text-body text-fg">{t('demo.review.answer')}</p>
          ) : (
            <Button variant="prominent" size="lg" onClick={() => setRevealed(true)}>
              {t('review.card.show')}
              <Kbd className="ml-1 bg-accent-fg/10 text-accent-fg">{t('review.card.space')}</Kbd>
            </Button>
          )}
        </div>
      </Card>

      <div role="group" aria-label={t('review.card.rate')} className={cn('grid grid-cols-4 gap-2')}>
        {RATINGS.map((rating, index) => (
          <Button
            key={rating}
            size="lg"
            disabled={!revealed}
            onClick={rate}
            className="justify-between px-4"
          >
            {t(`review.rate.${rating}`)}
            <Kbd>{index + 1}</Kbd>
          </Button>
        ))}
      </div>
    </div>
  );
}
