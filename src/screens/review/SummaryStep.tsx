import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Group, GroupHeader, GroupRow } from '@/components/ui/Group';
import { formatShortDate } from '@/lib/date';
import type { Summary } from '@/lib/session';
import { InlineMarkdown } from '../notebooks/Markdown';
import { StepHeading } from './StepHeading';

/** What the session did; only the lines that are not zero. */
export function SummaryStep({
  summary,
  titles,
  onContinue,
  onDone,
}: {
  summary: Summary;
  titles: (id: string) => string;
  onContinue: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lines = [
    t('review.summary.reviewed', { count: summary.reviewed }),
    summary.learned > 0 && t('review.summary.learned', { count: summary.learned }),
    summary.tomorrow > 0 && t('review.summary.tomorrow', { count: summary.tomorrow }),
  ].filter(Boolean);
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  const waiting = summary.queue.items.length > 0;
  return (
    <div className="flex flex-col gap-6">
      <StepHeading>{t('review.summary.title')}</StepHeading>
      <ul className="flex flex-col gap-1 text-body text-fg">
        {lines.map((line) => (
          <li key={String(line)}>{line}</li>
        ))}
      </ul>
      {summary.weakest.length > 0 && (
        <section aria-labelledby="summary-weakest">
          <GroupHeader id="summary-weakest">{t('review.summary.weakest')}</GroupHeader>
          <Group>
            {summary.weakest.map(({ id, rating }) => (
              <GroupRow key={id}>
                <span className="min-w-0 flex-1 truncate text-body text-fg">
                  <InlineMarkdown text={titles(id)} />
                </span>
                <span className="text-callout text-fg-muted">{t(`review.rate.${rating}`)}</span>
              </GroupRow>
            ))}
          </Group>
        </section>
      )}
      {summary.unlocked.length > 0 && (
        <p className="text-body text-fg">
          <InlineMarkdown
            text={t('review.summary.unlocked', { list: list.format(summary.unlocked.map(titles)) })}
          />
        </p>
      )}
      {!waiting && (
        <p className="text-body text-fg-muted">
          {summary.next === null
            ? t('review.summary.caughtUp')
            : t('review.summary.caughtUpNext', {
                date: formatShortDate(new Date(summary.next * 1000), i18n.language),
              })}
        </p>
      )}
      <div className="flex items-center gap-2">
        {waiting && (
          <Button variant="prominent" size="lg" onClick={onContinue}>
            {t('review.summary.another')}
          </Button>
        )}
        <Button variant={waiting ? 'plain' : 'prominent'} size="lg" onClick={onDone}>
          {t('review.summary.done')}
        </Button>
      </div>
    </div>
  );
}
