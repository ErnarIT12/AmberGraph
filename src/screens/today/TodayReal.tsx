import { useEffect, useMemo } from 'react';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { Group, GroupHeader, GroupRow } from '@/components/ui/Group';
import { MemoryDot } from '@/components/ui/MemoryDot';
import { formatShortDate } from '@/lib/date';
import { memoryLevel } from '@/lib/memory';
import { buildQueue, fading, nextDue } from '@/lib/session';
import { useConceptsStore } from '@/store/concepts';
import { useSessionStore } from '@/store/session';
import { useNow } from '../graph/useNow';
import { SessionStart } from '../review/SessionStart';
import { TodayEmpty } from './TodayEmpty';

/** Today on the user's concepts: the session to start and what is fading. */
export function TodayReal() {
  const { t, i18n } = useTranslation();
  const loaded = useSessionStore((s) => s.loaded);
  const concepts = useConceptsStore((s) => s.concepts);
  const memory = useConceptsStore((s) => s.memory);
  const now = useNow();

  useEffect(() => {
    void useSessionStore.getState().refresh();
  }, []);

  const queue = useMemo(() => buildQueue(concepts, memory, now / 1000), [concepts, memory, now]);
  const weakening = useMemo(() => fading(concepts, memory), [concepts, memory]);

  if (!loaded) return null;
  if (concepts.length === 0) return <TodayEmpty />;
  const next = nextDue(memory, now / 1000);

  return (
    <div className="flex flex-col gap-8">
      {queue.items.length > 0 ? (
        <SessionStart queue={queue} />
      ) : (
        <Card className="flex items-center gap-4 p-5">
          <CircleCheck size={28} strokeWidth={1.5} aria-hidden="true" className="text-fg-muted" />
          <div>
            <h2 className="text-title2 text-fg">{t('today.session.caughtUp')}</h2>
            <p className="mt-1 text-callout text-fg-muted">
              {next === null
                ? t('review.empty.next')
                : t('today.session.next', {
                    date: formatShortDate(new Date(next * 1000), i18n.language),
                  })}
            </p>
          </div>
        </Card>
      )}
      {weakening.length > 0 && (
        <section aria-labelledby="today-fading">
          <GroupHeader id="today-fading">{t('today.fading.title')}</GroupHeader>
          <Group>
            {weakening.map(({ id, title }) => {
              const retention = memory[id].retrievability;
              return (
                <GroupRow key={id}>
                  <MemoryDot level={memoryLevel(retention)} />
                  <span className="min-w-0 flex-1 truncate text-body text-fg">{title}</span>
                  <span className="text-callout tabular-nums text-fg-muted">
                    {t('graph.list.retained', { percent: Math.round((retention ?? 0) * 100) })}
                  </span>
                </GroupRow>
              );
            })}
          </Group>
        </section>
      )}
    </div>
  );
}
