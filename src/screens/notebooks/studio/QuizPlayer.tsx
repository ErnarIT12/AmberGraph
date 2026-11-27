import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { notebookErrorKey } from '@/lib/api/notebooks';
import { checkQuizAnswer, type QuizQuestion, type StudioItem } from '@/lib/api/studio';
import { cn } from '@/lib/cn';
import { useStudioStore } from '@/store/studio';
import { InlineMarkdown } from '../Markdown';
import { Cites } from './Cites';
import {
  advance,
  currentQuestion,
  isFinished,
  newRun,
  record,
  retryWrong,
  score,
  wrong,
  type QuizRun,
  type Result,
} from './quiz';

type QuizItem = Extract<StudioItem, { kind: 'quiz' }>;

interface QuestionProps {
  item: QuizItem;
  index: number;
  last: boolean;
  onResult: (result: Result) => void;
  onNext: () => void;
}

const isChoice = (q: QuizQuestion): q is QuizQuestion & { options: string[] } =>
  q.kind === 'mcq' && (q.options?.length ?? 0) > 0;

/** One question: answer it, see the verdict with the explanation and its sources. */
function Question({ item, index, last, onResult, onNext }: QuestionProps) {
  const { t } = useTranslation();
  const question = item.data.questions[index];
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const done = result !== null;

  useEffect(() => {
    prompt.current?.focus();
  }, []);
  useEffect(() => {
    if (done) next.current?.focus();
  }, [done]);

  if (!question) return null;
  const choice = isChoice(question);
  const ready = choice ? picked !== null : text.trim() !== '';

  const finish = (outcome: Result) => {
    setResult(outcome);
    onResult(outcome);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || done || busy) return;
    if (choice) {
      finish({ correct: picked === question.answer_index, picked: picked ?? undefined });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { notebookId } = useStudioStore.getState();
      const verdict = notebookId && (await checkQuizAnswer(notebookId, item.id, index, text));
      if (verdict) finish({ correct: verdict.correct, feedback: verdict.feedback });
    } catch (failure) {
      setError(notebookErrorKey(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <h3 ref={prompt} tabIndex={-1} className="text-title2 text-fg outline-none">
        <span className="sr-only">{t('notebooks.item.quiz.question')}: </span>
        <InlineMarkdown text={question.prompt} />
      </h3>
      {choice ? (
        <fieldset className="flex flex-col gap-2" disabled={done}>
          <legend className="sr-only">{t('notebooks.item.quiz.options')}</legend>
          {question.options.map((option, i) => {
            const right = done && i === question.answer_index;
            const miss = done && i === picked && !right;
            return (
              <label
                key={i}
                className={cn(
                  'focus-ring-within flex cursor-pointer items-center gap-3 rounded-card border-[0.5px] px-4 py-3 text-body text-fg transition-colors duration-120 ease-out',
                  done ? 'cursor-default' : 'hover:bg-hover',
                  right
                    ? 'border-success bg-success/10'
                    : miss
                      ? 'border-danger bg-danger/10'
                      : 'border-border bg-btn',
                  !done && picked === i && 'border-accent bg-accent-soft',
                )}
              >
                <input
                  type="radio"
                  name="quiz-option"
                  className="size-4 shrink-0 accent-accent"
                  checked={picked === i}
                  onChange={() => setPicked(i)}
                />
                <span className="min-w-0 flex-1">
                  <InlineMarkdown text={option} />
                </span>
                {right && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-callout text-success">
                    <Check size={14} strokeWidth={2} aria-hidden="true" />
                    {t('notebooks.item.quiz.rightAnswer')}
                  </span>
                )}
                {miss && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-callout text-danger">
                    <X size={14} strokeWidth={2} aria-hidden="true" />
                    {t('notebooks.item.quiz.yourAnswer')}
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>
      ) : (
        <textarea
          rows={4}
          value={text}
          disabled={done || busy}
          aria-label={t('notebooks.item.quiz.answer')}
          placeholder={t('notebooks.item.quiz.answerPlaceholder')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          className="focus-ring w-full resize-y rounded-card border-[0.5px] border-border bg-btn px-3 py-2 text-body text-fg shadow-button placeholder:text-fg-faint disabled:opacity-70"
        />
      )}
      {error && (
        <p role="alert" className="text-callout text-danger">
          {t(error)}
        </p>
      )}
      <div role="status" className="flex flex-col gap-2">
        {result && (
          <>
            <p
              className={cn(
                'inline-flex items-center gap-1.5 text-headline',
                result.correct ? 'text-success' : 'text-danger',
              )}
            >
              {result.correct ? (
                <Check size={16} strokeWidth={2} aria-hidden="true" />
              ) : (
                <X size={16} strokeWidth={2} aria-hidden="true" />
              )}
              {t(result.correct ? 'notebooks.item.quiz.correct' : 'notebooks.item.quiz.incorrect')}
            </p>
            {result.feedback && <p className="text-body text-fg">{result.feedback}</p>}
            {!choice && question.answer && (
              <p className="text-body text-fg">
                <span className="text-fg-muted">{t('notebooks.item.quiz.expected')} </span>
                <InlineMarkdown text={question.answer} />
              </p>
            )}
            {question.explanation && (
              <p className="font-serif text-reading text-fg">
                <InlineMarkdown text={question.explanation} />
              </p>
            )}
            <Cites cites={question.cites} sources={item.sources} />
          </>
        )}
      </div>
      <div className="flex items-center gap-2">
        {done ? (
          <Button ref={next} variant="prominent" onClick={onNext}>
            {t(last ? 'notebooks.item.quiz.finish' : 'notebooks.item.quiz.next')}
          </Button>
        ) : (
          <Button type="submit" variant="prominent" disabled={!ready || busy}>
            {t(busy ? 'notebooks.item.quiz.checking' : 'notebooks.item.quiz.check')}
          </Button>
        )}
      </div>
    </form>
  );
}

function Results({
  run,
  onRetry,
  onRestart,
}: {
  run: QuizRun;
  onRetry: () => void;
  onRestart: () => void;
}) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const missed = wrong(run).length;
  return (
    <div className="flex flex-col gap-4">
      <h3 ref={heading} tabIndex={-1} className="text-title2 text-fg outline-none">
        {t('notebooks.item.quiz.score', { score: score(run), total: run.total })}
      </h3>
      <p className="text-body text-fg-muted">
        {t(missed > 0 ? 'notebooks.item.quiz.missed' : 'notebooks.item.quiz.perfect', {
          count: missed,
        })}
      </p>
      <div className="flex items-center gap-2">
        {missed > 0 && (
          <Button variant="prominent" onClick={onRetry}>
            {t('notebooks.item.quiz.retry')}
          </Button>
        )}
        <Button onClick={onRestart}>{t('notebooks.item.quiz.restart')}</Button>
      </div>
    </div>
  );
}

/** Plays a quiz one question at a time, then shows the score and offers a retry of the misses. */
export function QuizPlayer({ item }: { item: QuizItem }) {
  const { t } = useTranslation();
  const total = item.data.questions.length;
  const [run, setRun] = useState(() => newRun(total));
  const [pass, setPass] = useState(0);
  const question = currentQuestion(run);
  const finished = isFinished(run);

  const restart = (next: QuizRun) => {
    setRun(next);
    setPass((p) => p + 1);
  };

  const onNext = () => {
    const next = advance(run);
    setRun(next);
    if (isFinished(next)) {
      void useStudioStore.getState().saveProgress({ score: score(next), total });
    }
  };

  return (
    <div className="mx-auto flex max-w-[68ch] flex-col gap-5 px-6 py-6">
      {!finished && (
        <div className="flex flex-col gap-2">
          <p className="text-callout tabular-nums text-fg-muted">
            {t('notebooks.item.quiz.progress', { current: run.pos + 1, total: run.order.length })}
          </p>
          <div
            role="progressbar"
            aria-label={t('notebooks.item.quiz.question')}
            aria-valuemin={0}
            aria-valuemax={run.order.length}
            aria-valuenow={run.pos}
            className="h-1 overflow-hidden rounded-full bg-control"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-280 ease-spring"
              style={{ width: `${(run.pos / Math.max(1, run.order.length)) * 100}%` }}
            />
          </div>
          {run.pos === 0 && pass === 0 && item.progress && (
            <p className="text-footnote text-fg-muted">
              {t('notebooks.item.quiz.last', {
                score: item.progress.score,
                total: item.progress.total,
              })}
            </p>
          )}
        </div>
      )}
      {finished || question === null ? (
        <Results
          run={run}
          onRetry={() => restart(retryWrong(run))}
          onRestart={() => restart(newRun(total))}
        />
      ) : (
        <Question
          key={`${pass}-${run.pos}`}
          item={item}
          index={question}
          last={run.pos === run.order.length - 1}
          onResult={(result) => setRun((r) => record(r, question, result))}
          onNext={onNext}
        />
      )}
    </div>
  );
}
