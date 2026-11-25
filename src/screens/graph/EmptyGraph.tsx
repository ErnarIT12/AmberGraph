import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAppStore } from '@/store/app';

const CARD =
  'flex h-full items-center justify-center bg-panel p-(--gutter) pt-[calc(var(--toolbar-h)+2rem)]';

/** The concepts could not be read and there is nothing earlier to show. */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={CARD}>
      <Card className="flex max-w-md flex-col items-center gap-2 p-6 text-center">
        <h2 className="text-title2 text-fg">{t('graph.error.concepts')}</h2>
        <Button variant="prominent" size="lg" className="mt-4" onClick={onRetry}>
          {t('graph.error.retry')}
        </Button>
      </Card>
    </div>
  );
}

/** No concepts yet: one card that points to where they come from. */
export function EmptyGraph() {
  const { t } = useTranslation();
  return (
    <div className={CARD}>
      <Card className="flex max-w-md flex-col items-center gap-2 p-6 text-center">
        <h2 className="text-title2 text-fg">{t('graph.empty.title')}</h2>
        <p className="text-body text-fg-muted">{t('graph.empty.body')}</p>
        <Button
          variant="prominent"
          size="lg"
          className="mt-4"
          onClick={() => useAppStore.getState().navigate('library')}
        >
          {t('graph.empty.open')}
        </Button>
      </Card>
    </div>
  );
}
