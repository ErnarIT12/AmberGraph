import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Kbd } from '@/components/ui/Kbd';
import type { Anchor, Concept } from '@/lib/api/concepts';
import { cn } from '@/lib/cn';
import { canSay, type StepState } from '@/lib/session';
import { modKeyLabel } from '@/lib/platform';
import { MAX_ANSWER } from '@/store/session';
import { Feedback } from './Feedback';
import { FIELD } from './RecallStep';
import { Markdown } from '../notebooks/Markdown';
import { CardHeading } from './CardHeading';

/** Passages and definitions keep their line breaks and indentation as written. */
const AS_WRITTEN = 'min-w-0 break-words [&_li]:whitespace-pre-wrap [&_p]:whitespace-pre-wrap';

interface RevealStepProps {
  concept: Concept;
  step: StepState;
  answer: string;
  sourceName: (anchor: Anchor) => string;
  onAnswer: (answer: string) => void;
  onCheck: () => void;
  onOpen: (anchor: Anchor) => void;
  onContinue: () => void;
  onSkip: () => void;
}

/** The reference: the user's passages and definition, beside the user's answer if there is one. */
export function RevealStep({
  concept,
  step,
  answer,
  sourceName,
  onAnswer,
  onCheck,
  onOpen,
  onContinue,
  onSkip,
}: RevealStepProps) {
  const { t } = useTranslation();
  const saying = canSay(step);
  const checking = step.phase === 'checking';
  const shown = answer.trim() && !step.idk ? answer : '';
  const anchors = concept.sources.slice(0, 2);
  return (
    <div className="flex flex-col gap-4">
      <CardHeading
        concept={concept}
        heading={concept.task === undefined ? t('review.reveal.title') : undefined}
      />
      {step.check && !step.idk && <Feedback check={step.check} />}
      {/* Columns that may shrink: a wide table or formula scrolls on its own. */}
      <div className={cn('grid grid-cols-1 gap-4', shown && 'md:grid-cols-2')}>
        {shown && (
          <Card className="min-w-0 p-4">
            <h3 className="text-headline text-fg">{t('review.feedback.yourAnswer')}</h3>
            <p className="mt-2 whitespace-pre-wrap wrap-break-word text-body text-fg">{shown}</p>
          </Card>
        )}
        <div className="flex min-w-0 flex-col gap-4">
          {anchors.map((anchor) => {
            const name = sourceName(anchor);
            return (
              <Card key={`${anchor.note}:${anchor.start}`} className="p-4">
                <div className="flex items-start gap-2">
                  <h3 className="min-w-0 flex-1 wrap-break-word text-headline text-fg">{name}</h3>
                  <Button
                    size="sm"
                    aria-label={t('review.reveal.openIn', { name })}
                    onClick={() => onOpen(anchor)}
                  >
                    {t('review.reveal.open')}
                  </Button>
                </div>
                <blockquote className={cn('mt-2 [&>div]:text-reading', AS_WRITTEN)}>
                  <Markdown reading text={anchor.quote} />
                </blockquote>
              </Card>
            );
          })}
          {concept.definition.trim() && (
            <section>
              <h3 className="text-headline text-fg">
                {t(concept.task === undefined ? 'review.reveal.definition' : 'review.answerKey')}
              </h3>
              <div className={cn('mt-1 [&>div]:text-body', AS_WRITTEN)}>
                <Markdown text={concept.definition} />
              </div>
            </section>
          )}
        </div>
      </div>
      {(saying || checking) && (
        <section className="flex flex-col gap-3">
          <h3 className="text-title3 text-fg">{t('review.reveal.sayIt')}</h3>
          <textarea
            rows={4}
            maxLength={MAX_ANSWER}
            value={answer}
            disabled={checking}
            aria-label={t(
              concept.task === undefined ? 'review.recall.label' : 'review.recall.taskLabel',
            )}
            onChange={(event) => onAnswer(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                if (answer.trim() && !checking) onCheck();
              }
            }}
            className={FIELD}
          />
          <div className="flex items-center gap-2">
            <Button
              variant="prominent"
              size="lg"
              disabled={!answer.trim() || checking}
              onClick={onCheck}
            >
              {checking ? t('review.recall.checking') : t('review.reveal.check')}
              <Kbd className="ml-1 bg-accent-fg/10 text-accent-fg!">{modKeyLabel()}↵</Kbd>
            </Button>
            <Button variant="plain" size="lg" disabled={checking} onClick={onSkip}>
              {t('review.reveal.skip')}
            </Button>
          </div>
        </section>
      )}
      {step.idk && step.check && <Feedback check={step.check} />}
      {step.idk && step.notice && (
        <p className="flex items-center gap-2 text-callout text-fg-muted">
          <Info size={16} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
          {t('review.recall.notice')}
        </p>
      )}
      {!saying && !checking && (
        <div>
          <Button variant="prominent" size="lg" onClick={onContinue}>
            {t('review.reveal.continue')}
          </Button>
        </div>
      )}
    </div>
  );
}
