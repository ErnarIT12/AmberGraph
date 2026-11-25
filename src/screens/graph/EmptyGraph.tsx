import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAppStore } from '@/store/app';

/** No concepts yet: one card that points to where they come from. */
export function EmptyGraph() {
  const { t } = useTranslation();
  return (
    <div className="flex h-full items-center justify-center bg-panel p-(--gutter) pt-[calc(var(--toolbar-h)+2rem)]">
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
