import { useEffect, useRef, useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { ConnectQuestion } from '@/lib/session';
import { StepHeading } from './StepHeading';

/** One single-choice question from the graph. The answer shows right away and changes no rating. */
export function ConnectStep({
  question,
  title,
  titles,
  onContinue,
}: {
  question: ConnectQuestion;
  title: string;
  /** Concept titles by id. */
  titles: (id: string) => string;
  onContinue: () => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (picked) next.current?.focus();
  }, [picked]);
  const correct = picked === question.answer;
  return (
    <div className="flex flex-col gap-4">
      <StepHeading>{t(`review.connect.${question.kind}`, { title })}</StepHeading>
      <ul className="flex flex-col gap-2">
        {question.options.map((id) => {
          const isAnswer = picked !== null && id === question.answer;
          const isWrong = picked === id && id !== question.answer;
          const Icon = isAnswer ? CircleCheck : CircleX;
          return (
            <li key={id}>
              <button
                type="button"
                aria-disabled={picked !== null}
                onClick={() => picked === null && setPicked(id)}
                className={cn(
                  'focus-ring flex min-h-(--row-h) w-full items-center gap-3 rounded-control border-[0.5px] px-4 py-2 text-left text-body text-fg transition-colors duration-120 ease-out',
                  isAnswer
                    ? 'border-success bg-success/15'
                    : isWrong
                      ? 'border-danger bg-danger/10'
                      : 'border-border bg-btn shadow-button',
                  picked === null && 'hover:bg-btn-hover active:bg-btn-active',
                )}
              >
                <span className="min-w-0 flex-1 wrap-break-word">{titles(id)}</span>
                {(isAnswer || isWrong) && (
                  <span
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 text-callout',
                      isAnswer ? 'text-success' : 'text-danger',
                    )}
                  >
                    <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                    {isAnswer ? t('review.connect.right') : t('review.connect.notThis')}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {picked && (
        <p className="text-callout text-fg-muted">
          {correct
            ? t('review.connect.correct')
            : t('review.connect.wrong', { title: titles(question.answer) })}
        </p>
      )}
      {picked && (
        <div>
          <Button ref={next} variant="prominent" size="lg" onClick={onContinue}>
            {t('review.reveal.continue')}
          </Button>
        </div>
      )}
    </div>
  );
}
