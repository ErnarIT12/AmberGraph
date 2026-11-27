import { useEffect, useMemo } from 'react';
import { ChevronLeft, CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { Button } from '@/components/ui/Button';
import type { Anchor } from '@/lib/api/concepts';
import { formatShortDate } from '@/lib/date';
import { baseName } from '@/lib/path';
import { buildQueue, canRetry, nextDue, ratingReason, suggestRating } from '@/lib/session';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { useSessionStore } from '@/store/session';
import { useNow } from '@/screens/graph/useNow';
import { ConnectStep } from './ConnectStep';
import { FeedbackStep } from './FeedbackStep';
import { RecallStep } from './RecallStep';
import { RetainStep } from './RetainStep';
import { RevealStep } from './RevealStep';
import { SessionHeader } from './SessionHeader';
import { SessionStart } from './SessionStart';
import { SummaryStep } from './SummaryStep';

/** Nothing due: a centred, quiet "all caught up" state. */
function CaughtUp({ next }: { next: number | null }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex h-full flex-col items-center justify-center px-(--gutter) text-center">
      <CircleCheck size={40} strokeWidth={1.5} aria-hidden="true" className="text-fg-muted" />
      <h2 className="mt-5 text-title2 text-fg">{t('review.empty.title')}</h2>
      <p className="mt-1 text-body text-fg-muted">
        {next === null
          ? t('review.empty.next')
          : t('review.session.next', {
              date: formatShortDate(new Date(next * 1000), i18n.language),
            })}
      </p>
      <p className="mt-6 max-w-[56ch] text-callout text-fg-muted">{t('review.empty.loop')}</p>
    </div>
  );
}

/** The step the running session is on. */
function Step() {
  const s = useSessionStore();
  const concepts = useConceptsStore((c) => c.concepts);
  const documents = useLibraryStore((l) => l.documents);
  const concept = concepts.find((c) => c.id === s.items[s.index]?.id);
  if (!concept) return null;
  const titleOf = (id: string) => concepts.find((c) => c.id === id)?.title ?? id;
  const sourceName = (anchor: Anchor) =>
    documents.find((doc) => doc.id === anchor.note)?.title ?? baseName(anchor.path);
  const { step } = s;

  if (step.phase === 'feedback' && step.check) {
    return (
      <FeedbackStep
        title={concept.title}
        answer={s.answer}
        check={step.check}
        hints={step.hints}
        canRetry={canRetry(step)}
        onRetry={() => s.send('retry')}
        onSource={() => s.send('source')}
      />
    );
  }
  if (step.phase === 'reveal' || (step.phase === 'checking' && step.idk)) {
    return (
      <RevealStep
        concept={concept}
        step={step}
        answer={s.answer}
        sourceName={sourceName}
        onAnswer={s.setAnswer}
        onCheck={() => void s.submit()}
        onOpen={(anchor) =>
          void useLibraryStore.getState().openNote(anchor.note, {
            title: sourceName(anchor),
            start_utf16: anchor.start,
            end_utf16: anchor.end,
          })
        }
        onContinue={s.next}
        onSkip={s.skip}
      />
    );
  }
  if (step.phase === 'connect' && s.connect) {
    return (
      <ConnectStep
        question={s.connect}
        title={concept.title}
        titles={titleOf}
        onContinue={s.next}
      />
    );
  }
  if (step.phase === 'retain') {
    return (
      <RetainStep
        title={concept.title}
        suggested={suggestRating(step)}
        reason={ratingReason(step)}
        intervals={s.intervals}
        busy={s.rating}
        failedRating={s.failedRating}
        onRate={(rating) => void s.rate(rating)}
      />
    );
  }
  return (
    <RecallStep
      title={concept.title}
      step={step}
      answer={s.answer}
      onAnswer={s.setAnswer}
      onCheck={() => void s.submit()}
      onCompare={() => s.send('compare')}
      onIdk={() => s.send('idk')}
    />
  );
}

function Session() {
  const { t } = useTranslation();
  const { items, index, step, end, status, rating } = useSessionStore();
  const summary = useSessionStore((s) => s.summary);
  const concepts = useConceptsStore((c) => c.concepts);
  const titleOf = (id: string) => concepts.find((c) => c.id === id)?.title ?? id;
  const announced =
    step.check && (step.phase === 'feedback' || step.phase === 'reveal')
      ? `${t(`review.verdict.${step.check.verdict}`)}. ${step.check.feedback}`
      : '';

  return (
    <Page>
      <p role="status" aria-live="polite" className="sr-only">
        {announced}
      </p>
      {status === 'summary' && summary ? (
        <SummaryStep
          summary={summary}
          titles={titleOf}
          onContinue={() => void useSessionStore.getState().start()}
          onDone={() => useSessionStore.getState().close()}
        />
      ) : (
        <div className="flex flex-col gap-8">
          <SessionHeader
            index={index}
            total={items.length}
            phase={step.phase}
            endDisabled={rating}
            onEnd={end}
          />
          <div key={index}>
            <Step />
          </div>
        </div>
      )}
    </Page>
  );
}

/** Before the session starts, what is waiting; then the session itself. */
function Body() {
  const now = useNow() / 1000;
  const status = useSessionStore((s) => s.status);
  const loaded = useSessionStore((s) => s.loaded);
  const scope = useSessionStore((s) => s.scope);
  const concepts = useConceptsStore((s) => s.concepts);
  const memory = useConceptsStore((s) => s.memory);

  useEffect(() => {
    if (useSessionStore.getState().status === 'idle') void useSessionStore.getState().refresh();
  }, []);

  const queue = useMemo(
    () => buildQueue(scope ? concepts.filter((c) => scope.includes(c.id)) : concepts, memory, now),
    [concepts, memory, now, scope],
  );
  if (status !== 'idle') return <Session />;
  if (!loaded) return null;
  if (queue.items.length === 0) return <CaughtUp next={nextDue(memory, now)} />;
  return (
    <Page>
      <SessionStart queue={queue} />
    </Page>
  );
}

/** The learning session inside a notebook: "← Back to notebook" on top, the session below. */
export function ReviewSession() {
  const { t } = useTranslation();
  return (
    <section aria-label={t('review.title')} className="flex h-full min-w-0 flex-col">
      <div className="flex h-12 shrink-0 items-center border-b-[0.5px] border-border-subtle px-3">
        <Button
          variant="plain"
          icon={<ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />}
          onClick={() => useSessionStore.getState().close()}
        >
          {t('review.back')}
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <Body />
      </div>
    </section>
  );
}
