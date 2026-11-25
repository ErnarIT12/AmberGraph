import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Group, GroupHeader, GroupRow } from '@/components/ui/Group';
import { MemoryDot } from '@/components/ui/MemoryDot';
import { DEMO_FADING, DEMO_SOURCES } from '@/lib/demoData';
import { memoryLevel } from '@/lib/memory';
import { useAppStore } from '@/store/app';

/** Populated Today (sample data, `?demo=1`): due card, learning in progress, fading memories. */
export function TodayDemo() {
  const { t } = useTranslation();
  const navigate = useAppStore((s) => s.navigate);
  const dueCount = useAppStore((s) => s.dueCount);
  const continuing = DEMO_SOURCES.filter((s) => s.learned > 0 && s.learned < s.concepts).slice(
    0,
    3,
  );

  return (
    <div className="flex flex-col gap-8">
      <Card className="flex items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-headline text-fg">{t('today.due.title')}</h2>
          <p className="mt-1 text-title2 tabular-nums text-fg">
            {t('today.cards', { count: dueCount })}
          </p>
          <p className="text-callout text-fg-muted">{t('today.due.meta', { minutes: 8 })}</p>
        </div>
        <Button variant="prominent" size="lg" onClick={() => navigate('review')}>
          {t('today.due.start')}
        </Button>
      </Card>

      <section aria-labelledby="today-continue">
        <GroupHeader id="today-continue">{t('today.continue.title')}</GroupHeader>
        <Group>
          {continuing.map((source) => (
            <GroupRow key={source.id}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-control text-fg-muted">
                <FileText size={16} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body text-fg">
                  {t(`demo.source.${source.id}`)}
                </span>
                <span className="block text-callout text-fg-muted">
                  {t('today.continue.progress', { done: source.learned, total: source.concepts })}
                </span>
              </span>
              <span
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={source.concepts}
                aria-valuenow={source.learned}
                aria-label={t(`demo.source.${source.id}`)}
                className="h-1 w-20 shrink-0 overflow-hidden rounded-full bg-control"
              >
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${(source.learned / source.concepts) * 100}%` }}
                />
              </span>
            </GroupRow>
          ))}
        </Group>
      </section>

      <section aria-labelledby="today-fading">
        <GroupHeader id="today-fading">{t('today.fading.title')}</GroupHeader>
        <Group>
          {DEMO_FADING.map(({ id, retention }) => (
            <GroupRow key={id}>
              <MemoryDot level={memoryLevel(retention)} />
              <span className="min-w-0 flex-1 truncate text-body text-fg">
                {t(`graph.node.${id}`)}
              </span>
              <span className="text-callout tabular-nums text-fg-muted">
                {Math.round(retention * 100)}%
              </span>
            </GroupRow>
          ))}
        </Group>
      </section>
    </div>
  );
}
