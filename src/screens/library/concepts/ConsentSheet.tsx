import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { conceptErrorKey, type ExtractionPlan } from '@/lib/api/concepts';
import { useAppStore } from '@/store/app';
import { useConceptsStore } from '@/store/concepts';

/** Above this many parts a run is announced as long. */
const LONG_RUN_PARTS = 20;

function PlanText({ plan, title }: { plan: ExtractionPlan; title: string }) {
  const { t } = useTranslation();
  const { provider, model } = plan;
  if (!provider || !model) {
    return <p className="text-body text-fg">{t('concepts.consent.noModel')}</p>;
  }
  return (
    <>
      <p className="text-body text-fg">
        {provider.local
          ? t('concepts.consent.local', { provider: provider.name, model })
          : t('concepts.consent.cloud', {
              title,
              provider: provider.name,
              model,
              words: t('concepts.consent.words', { count: plan.words }),
              parts: t('concepts.consent.inParts', { count: plan.parts }),
            })}
      </p>
      {plan.parts > LONG_RUN_PARTS && (
        <p className="text-callout text-fg-muted">{t('concepts.consent.long')}</p>
      )}
      <p className="text-footnote text-fg-muted">{t('concepts.consent.footnote')}</p>
    </>
  );
}

/**
 * The consent sheet: says which provider and model receive the text, and how much of it, before
 * anything is sent. Without a default model it points to Settings instead.
 */
export function ConsentSheet({ title }: { title: string }) {
  const { t } = useTranslation();
  const { status, plan, error } = useConceptsStore((s) => s.extraction);
  const { closePlan, start } = useConceptsStore.getState();
  if (status !== 'planning' || (!plan && !error)) return null;

  const ready = plan?.provider && plan.model;
  const openModels = () => {
    closePlan();
    useAppStore.getState().openSettings('ai');
  };

  return (
    <Dialog open onOpenChange={(open) => !open && closePlan()}>
      <DialogContent size="sm" showTitle title={t('concepts.find')}>
        <div className="flex flex-col gap-3 px-6 pb-4 pt-2">
          {error ? (
            <p role="alert" className="text-body text-danger">
              {t(conceptErrorKey(error))}
            </p>
          ) : (
            plan && <PlanText plan={plan} title={title} />
          )}
        </div>
        <div className="flex min-h-14 items-center justify-end gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
          <DialogClose asChild>
            <Button>{t('common.cancel')}</Button>
          </DialogClose>
          {ready && (
            <Button variant="prominent" onClick={() => void start()}>
              {t('concepts.find')}
            </Button>
          )}
          {plan && !ready && (
            <Button variant="prominent" onClick={openModels}>
              {t('concepts.consent.openModels')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
