import { Check, X } from 'lucide-react';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Group } from '@/components/ui/Group';
import type { EntAttemptDetail, EntScore } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { formatShortDate } from '@/lib/date';
import { useEntStore } from '@/store/ent';
import { formatPercent, sortTopics, timeUp, timeUsed } from './results';

type Points = EntScore & { key: string; label: string };

/** Points per task type or topic, each with a bar of its share. */
function PointsList({ title, rows }: { title: string; rows: Points[] }) {
  const { t } = useTranslation();
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-headline text-fg">{title}</h3>
      <Group>
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex min-h-11 items-center gap-3 border-border-subtle px-4 py-1.5 not-first:border-t-[0.5px]"
          >
            <span className="min-w-0 flex-1 break-words text-body text-fg">{row.label}</span>
            <span
              aria-hidden="true"
              className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-control @min-[480px]:w-28"
            >
              <span
                className="block h-full bg-accent"
                style={{ width: `${(row.score / Math.max(1, row.maximum)) * 100}%` }}
              />
            </span>
            <span className="min-w-16 shrink-0 text-right text-callout tabular-nums text-fg-muted">
              {t('ent.start.of', { have: row.score, total: row.maximum })}
            </span>
          </li>
        ))}
      </Group>
    </section>
  );
}

/** The score, what it means, how long it took, and the points by type and topic. */
export function ResultsSummary({
  id,
  data: { attempt, results },
  heading,
}: {
  id: string;
  data: EntAttemptDetail;
  heading: Ref<HTMLHeadingElement>;
}) {
  const { t, i18n } = useTranslation();
  // Only the test that just ended knows of answers it could not save.
  const unsaved = useEntStore((s) => s.exams[id]?.end?.unsaved ?? 0);
  const { score, maximum, threshold, passed } = results;
  const duration = (ms: number) =>
    ms < 60_000
      ? t('ent.results.underMinute')
      : t('ent.results.minutes', { count: Math.floor(ms / 60_000) });
  const facts = [
    formatShortDate(new Date(attempt.finished), i18n.language),
    t(attempt.mode === 'subject_drill' ? 'ent.start.drill' : 'ent.start.practice'),
    t('ent.results.time', { duration: duration(timeUsed(attempt)) }),
    attempt.pauses.count > 0 &&
      t('ent.results.pauses', {
        count: attempt.pauses.count,
        duration: duration(attempt.pauses.total_ms),
      }),
    attempt.limit_ms === null && t('ent.start.timerOff'),
  ].filter(Boolean);
  const { weak, solid } = sortTopics(results.topics);
  const named = (topics: typeof weak) =>
    topics.map((topic) => ({ ...topic, key: topic.topic, label: topic.title ?? topic.topic }));
  const Verdict = passed ? Check : X;
  const neutral = attempt.mode === 'subject_drill' ? 'ent.results.short' : 'ent.results.practice';

  return (
    <>
      <div className="flex flex-col gap-1">
        {timeUp(attempt) && <p className="text-headline text-fg">{t('ent.end.timeUp')}</p>}
        <h3
          ref={heading}
          tabIndex={-1}
          className="text-largetitle tabular-nums text-fg outline-none"
        >
          {t('ent.end.score', { score, count: maximum })} ·{' '}
          {formatPercent(score, maximum, i18n.language)}
        </h3>
        {passed === null ? (
          <p className="text-body text-fg-muted">{t(neutral, { count: threshold })}</p>
        ) : (
          <p
            className={cn(
              'flex items-center gap-1.5 text-headline',
              passed ? 'text-success' : 'text-danger',
            )}
          >
            <Verdict size={16} strokeWidth={2} aria-hidden="true" className="shrink-0" />
            {t(passed ? 'ent.results.passed' : 'ent.results.failed', { count: threshold })}
          </p>
        )}
        <p className="text-callout text-fg-muted">{facts.join(' · ')}</p>
        {results.unverified && (
          <p className="text-callout text-fg-muted">{t('ent.results.unverified')}</p>
        )}
        {unsaved > 0 && (
          <p className="text-callout text-danger">{t('ent.end.unsaved', { count: unsaved })}</p>
        )}
      </div>
      <PointsList
        title={t('ent.results.types')}
        rows={results.types.map((type) => ({
          ...type,
          key: type.kind,
          label: t(`ent.type.${type.kind}`),
        }))}
      />
      <PointsList title={t('ent.results.repeat')} rows={named(weak)} />
      <PointsList title={t('ent.results.solid')} rows={named(solid)} />
    </>
  );
}
