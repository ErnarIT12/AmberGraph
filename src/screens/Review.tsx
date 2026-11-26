import { useEffect, useMemo } from 'react';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Page } from '@/components/shell/Page';
import { PageHeader } from '@/components/shell/PageHeader';
import type { Anchor } from '@/lib/api/concepts';
import { formatShortDate } from '@/lib/date';
import { isDemo } from '@/lib/demo';
import { baseName } from '@/lib/path';
import { buildQueue, canRetry, nextDue, ratingReason, suggestRating } from '@/lib/session';
import { useAppStore } from '@/store/app';
import { useConceptsStore } from '@/store/concepts';
import { useLibraryStore } from '@/store/library';
import { useSessionStore } from '@/store/session';
import { useNow } from './graph/useNow';
import { ConnectStep } from './review/ConnectStep';
import { FeedbackStep } from './review/FeedbackStep';
import { RecallStep } from './review/RecallStep';
import { RetainStep } from './review/RetainStep';
import { ReviewCard } from './review/ReviewCard';
import { RevealStep } from './review/RevealStep';
import { SessionHeader } from './review/SessionHeader';
import { SessionStart } from './review/SessionStart';
import { SummaryStep } from './review/SummaryStep';

/** Nothing due: a centred, quiet "all caught up" state. */
function CaughtUp({ next }: { next: number | null }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex h-full flex-col items-center justify-center px-(--gutter) pb-(--toolbar-h) pt-(--toolbar-h) text-center">
      <CircleCheck size={40} strokeWidth={1.5} aria-hidden="true" className="text-fg-muted" />
      <h1 className="mt-5 text-title2 text-fg">{t('review.empty.title')}</h1>
      <p className="mt-1 text-body text-fg-muted">
        {next === null
          ? t('review.empty.next')
          : t('today.session.next', {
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
      <h1 className="sr-only">{t('nav.review')}</h1>
      <p role="status" aria-live="polite" className="sr-only">
        {announced}
      </p>
      {status === 'summary' && summary ? (
        <SummaryStep
          summary={summary}
          titles={titleOf}
          onContinue={() => void useSessionStore.getState().start()}
          onDone={() => useAppStore.getState().navigate('today')}
        />
      ) : (
        <div className="flex flex-col gap-8 pt-2">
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

/** Review: the learning session; before it starts, what is waiting. */
function RealReview() {
  const { t } = useTranslation();
  const now = useNow() / 1000;
  const status = useSessionStore((s) => s.status);
  const loaded = useSessionStore((s) => s.loaded);
  const concepts = useConceptsStore((s) => s.concepts);
  const memory = useConceptsStore((s) => s.memory);

  useEffect(() => {
    if (useSessionStore.getState().status === 'idle') void useSessionStore.getState().refresh();
  }, []);

  const queue = useMemo(() => buildQueue(concepts, memory, now), [concepts, memory, now]);
  if (status !== 'idle') return <Session />;
  if (!loaded) return null;
  if (queue.items.length === 0) return <CaughtUp next={nextDue(memory, now)} />;
  return (
    <Page>
      <PageHeader title={t('nav.review')} />
      <SessionStart queue={queue} />
    </Page>
  );
}

export function Review() {
  const { t } = useTranslation();
  const dueCount = useAppStore((s) => s.dueCount);
  if (!isDemo()) return <RealReview />;
  return (
    <Page width="content">
      <PageHeader title={t('nav.review')} subtitle={t('today.cards', { count: dueCount })} />
      <ReviewCard />
    </Page>
  );
}
