import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { Queue } from '@/lib/session';
import { isTauri } from '@/lib/tauri';
import { modelOf, useSessionStore } from '@/store/session';
import { useAiStore } from '@/store/ai';
import { useAppStore } from '@/store/app';

/** What is waiting and where the answers get checked, with the button that starts the session. */
export function SessionStart({ queue }: { queue: Queue }) {
  const { t } = useTranslation();
  const aiLoaded = useAiStore((s) => s.loaded);
  const providers = useAiStore((s) => s.providers);
  const selection = useAiStore((s) => s.selection);
  const model = modelOf(providers, selection);
  const running = useSessionStore((s) => s.status === 'running');
  const starting = useSessionStore((s) => s.starting);

  useEffect(() => {
    if (isTauri() && !aiLoaded) void useAiStore.getState().load();
  }, [aiLoaded]);

  const counts = [
    queue.due > 0 && t('today.session.due', { n: queue.due }),
    queue.fresh > 0 && t('today.session.fresh', { n: queue.fresh }),
  ]
    .filter(Boolean)
    .join(' · ');
  const note = model
    ? model.local
      ? t('today.session.local')
      : t('today.session.cloud', { provider: model.provider, model: model.model })
    : t('today.session.none');

  const start = async () => {
    if (running || (await useSessionStore.getState().start()))
      useAppStore.getState().navigate('review');
  };

  return (
    <Card className="flex items-center gap-4 p-5">
      <div className="min-w-0 flex-1">
        <h2 className="text-title2 tabular-nums text-fg">{counts}</h2>
        <p className="mt-1 text-callout text-fg-muted">{note}</p>
      </div>
      <Button variant="prominent" size="lg" disabled={starting} onClick={() => void start()}>
        {running ? t('today.session.resume') : t('today.session.start')}
      </Button>
    </Card>
  );
}
