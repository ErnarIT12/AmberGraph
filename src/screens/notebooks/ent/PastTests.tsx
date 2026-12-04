import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Group, GroupRow } from '@/components/ui/Group';
import { entErrorKey, entListAttempts, type EntAttemptSummary } from '@/lib/api/ent';
import { cn } from '@/lib/cn';
import { formatShortDate } from '@/lib/date';
import { useEntResults } from '@/store/entResults';
import { focusNext } from './focusNext';
import { formatPercent } from './results';
import { useLoaded } from './useLoaded';

/** How many show before "Show all". */
const FIRST = 5;

function Row({ id, attempt }: { id: string; attempt: EntAttemptSummary }) {
  const { t, i18n } = useTranslation();
  const { passed, score, maximum } = attempt;
  const Verdict = passed ? Check : X;
  return (
    <GroupRow onClick={() => useEntResults.getState().open(id, attempt.attempt)}>
      <span className="min-w-0 flex-1">
        <span className="block text-body text-fg">
          {formatShortDate(new Date(attempt.finished), i18n.language)} ·{' '}
          {t(attempt.mode === 'subject_drill' ? 'ent.start.drill' : 'ent.start.practice')}
        </span>
        <span className="flex flex-wrap gap-x-3 text-footnote text-fg-muted empty:hidden">
          {passed !== null && (
            <span
              className={cn(
                'inline-flex items-center gap-1',
                passed ? 'text-success' : 'text-danger',
              )}
            >
              <Verdict size={12} strokeWidth={2} aria-hidden="true" />
              {t(passed ? 'ent.history.passed' : 'ent.history.notPassed')}
            </span>
          )}
          {attempt.limit_ms === null && <span>{t('ent.start.timerOff')}</span>}
          {attempt.pauses.count > 0 && <span>{t('ent.history.paused')}</span>}
          {attempt.unverified && <span>{t('ent.history.unverified')}</span>}
        </span>
      </span>
      <span className="shrink-0 text-callout tabular-nums text-fg-muted">
        {t('ent.start.of', { have: score, total: maximum })} ·{' '}
        {formatPercent(score, maximum, i18n.language)}
      </span>
    </GroupRow>
  );
}

/** The finished tests of a notebook, newest first; a row opens its results. */
export function PastTests({ id }: { id: string }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const history = useLoaded(id, () => entListAttempts(id));
  const attempts = history.data ?? [];
  if (history.error !== undefined)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-callout text-danger">
          {t('ent.history.failed', { reason: t(entErrorKey(history.error)) })}
        </p>
        <Button
          size="sm"
          onClick={() => {
            // This button goes while the tests are read again.
            document.getElementById('ent-title')?.focus();
            history.reload();
          }}
        >
          {t('notebooks.studio.retry')}
        </Button>
      </div>
    );
  if (attempts.length === 0) return null;
  return (
    <section
      aria-labelledby="ent-history"
      className="mt-3 flex shrink-0 flex-col items-start gap-2"
    >
      <h3 id="ent-history" className="text-headline text-fg">
        {t('ent.history.title')}
      </h3>
      <Group className="w-full">
        {(all ? attempts : attempts.slice(0, FIRST)).map((attempt) => (
          <Row key={attempt.attempt} id={id} attempt={attempt} />
        ))}
      </Group>
      {!all && attempts.length > FIRST && (
        <Button
          size="sm"
          variant="plain"
          onClick={() => {
            // The button goes: focus moves on to the first row it brought.
            setAll(true);
            focusNext(`#ent-history ~ ul li:nth-child(${FIRST + 1}) button`);
          }}
        >
          {t('ent.history.all', { total: attempts.length })}
        </Button>
      )}
    </section>
  );
}
