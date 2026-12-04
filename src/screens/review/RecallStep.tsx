import { useEffect, useRef } from 'react';
import { Info, Lightbulb } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Kbd } from '@/components/ui/Kbd';
import { MAX_ATTEMPTS, type StepState } from '@/lib/session';
import { cn } from '@/lib/cn';
import { modKeyLabel } from '@/lib/platform';
import { MAX_ANSWER } from '@/store/session';
import type { Concept } from '@/lib/api/concepts';
import { InlineMarkdown } from '../notebooks/Markdown';
import { CardHeading } from './CardHeading';

export const FIELD =
  'focus-ring w-full resize-y rounded-control border-[0.5px] border-border bg-btn p-3 text-body text-fg shadow-button placeholder:text-fg-faint disabled:opacity-45';

/** Hints already given, kept above the text area. */
export function Hints({ hints }: { hints: string[] }) {
  const { t } = useTranslation();
  if (hints.length === 0) return null;
  return (
    <section aria-label={t('review.recall.hints')} className="flex flex-col gap-1">
      {hints.map((hint, index) => (
        <p key={index} className="flex items-start gap-2 text-callout text-fg">
          <Lightbulb
            size={16}
            strokeWidth={1.6}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-accent-icon"
          />
          <span className="min-w-0 break-words">
            <InlineMarkdown text={hint} />
          </span>
        </p>
      ))}
    </section>
  );
}

interface RecallStepProps {
  concept: Concept;
  step: StepState;
  answer: string;
  onAnswer: (answer: string) => void;
  onCheck: () => void;
  onCompare: () => void;
  onIdk: () => void;
}

/** Recall: the concept's title or the task, and a text area. With no model the check is a self-check. */
export function RecallStep({
  concept,
  step,
  answer,
  onAnswer,
  onCheck,
  onCompare,
  onIdk,
}: RecallStepProps) {
  const { t } = useTranslation();
  const checking = step.phase === 'checking';
  const task = concept.task !== undefined;
  const ready = answer.trim().length > 0 && !checking;
  const field = useRef<HTMLTextAreaElement>(null);
  // The check failed: the disabled field lost focus, so hand it back.
  useEffect(() => {
    if (step.notice) field.current?.focus();
  }, [step.notice]);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <CardHeading concept={concept} />
        <p className={cn('text-body text-fg-muted', task ? 'mt-3' : 'mt-1')}>
          {t(task ? 'review.recall.taskPrompt' : 'review.recall.prompt')}
        </p>
      </div>
      {step.attempt > 0 && (
        <p className="text-footnote text-fg-muted">
          {t('review.recall.attempt', {
            current: Math.min(step.attempt + 1, MAX_ATTEMPTS),
            max: MAX_ATTEMPTS,
          })}
        </p>
      )}
      <Hints hints={step.hints} />
      {step.notice && (
        <p className="flex items-center gap-2 text-callout text-fg-muted">
          <Info size={16} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
          {t('review.recall.notice')}
        </p>
      )}
      <textarea
        ref={field}
        rows={6}
        maxLength={MAX_ANSWER}
        value={answer}
        disabled={checking}
        aria-label={t(task ? 'review.recall.taskLabel' : 'review.recall.label')}
        placeholder={t(task ? 'review.recall.taskPlaceholder' : 'review.recall.placeholder')}
        onChange={(event) => onAnswer(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !step.selfCheck) {
            event.preventDefault();
            if (ready) onCheck();
          }
        }}
        className={FIELD}
      />
      <div className="flex items-center gap-2">
        {step.selfCheck ? (
          <Button variant="prominent" size="lg" disabled={!ready} onClick={onCompare}>
            {t('review.recall.compare')}
          </Button>
        ) : (
          <Button variant="prominent" size="lg" disabled={!ready} onClick={onCheck}>
            {checking ? t('review.recall.checking') : t('review.recall.check')}
            <Kbd className="ml-1 bg-accent-fg/10 text-accent-fg!">{modKeyLabel()}↵</Kbd>
          </Button>
        )}
        <Button variant="plain" size="lg" disabled={checking} onClick={onIdk}>
          {t('review.recall.idk')}
        </Button>
      </div>
      <p className="-mt-2 text-footnote text-fg-muted">{t('review.recall.idkNote')}</p>
    </div>
  );
}
