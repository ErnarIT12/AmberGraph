import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import type { Check } from '@/lib/api/session';
import { Feedback } from './Feedback';
import { Hints } from './RecallStep';
import type { Concept } from '@/lib/api/concepts';
import { CardHeading } from './CardHeading';

/** The check's result for a partial or incorrect answer: try again with the hint, or see the source. */
export function FeedbackStep({
  concept,
  answer,
  check,
  hints,
  canRetry,
  onRetry,
  onSource,
}: {
  concept: Concept;
  answer: string;
  check: Check;
  hints: string[];
  canRetry: boolean;
  onRetry: () => void;
  onSource: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <CardHeading concept={concept} />
      <figure className="rounded-control bg-control p-3">
        <figcaption className="text-footnote text-fg-muted">
          {t('review.feedback.yourAnswer')}
        </figcaption>
        <p className="mt-1 whitespace-pre-wrap wrap-break-word text-body text-fg">{answer}</p>
      </figure>
      <Feedback check={check} />
      {canRetry && <Hints hints={hints} />}
      <div className="flex items-center gap-2">
        {canRetry && (
          <Button variant="prominent" size="lg" onClick={onRetry}>
            {t('review.feedback.tryAgain')}
          </Button>
        )}
        <Button variant={canRetry ? 'plain' : 'prominent'} size="lg" onClick={onSource}>
          {t('review.feedback.showSource')}
        </Button>
      </div>
    </div>
  );
}
