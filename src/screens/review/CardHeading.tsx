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
    const label = t('review.entTask');
    return (
      <div className="flex min-w-0 flex-col gap-2 break-words">
        {/* Every step shares this label, so a step with its own heading puts it under the task. */}
        {heading === undefined ? (
          <StepHeading focus={focus}>{label}</StepHeading>
        ) : (
          <p className="text-title2 text-fg">{label}</p>
        )}
        <Markdown text={concept.task} />
        {heading !== undefined && (
          <StepHeading focus={focus} type="text-headline">
            <InlineMarkdown text={heading} />
          </StepHeading>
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
