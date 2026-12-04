import { useTranslation } from 'react-i18next';
import type { Concept } from '@/lib/api/concepts';
import { InlineMarkdown, Markdown } from '../notebooks/Markdown';
import { StepHeading } from './StepHeading';

export function CardHeading({
  concept,
  heading,
  focus,
}: {
  concept: Concept;
  heading?: string;
  focus?: boolean;
}) {
  const { t } = useTranslation();
  if (concept.task !== undefined) {
    return (
      <div className="flex min-w-0 flex-col gap-2 break-words">
        <StepHeading focus={focus}>{t('review.entTask')}</StepHeading>
        <Markdown text={concept.task} />
        {heading && (
          <p className="text-headline text-fg">
            <InlineMarkdown text={heading} />
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="break-words">
      <StepHeading focus={focus}>
        <InlineMarkdown text={heading ?? concept.title} />
      </StepHeading>
      {heading && (
        <p className="mt-1 text-body text-fg-muted">
          <InlineMarkdown text={concept.title} />
        </p>
      )}
    </div>
  );
}
