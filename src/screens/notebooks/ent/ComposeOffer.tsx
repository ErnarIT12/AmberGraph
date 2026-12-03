import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  entErrorKey,
  entEstimate,
  type EntLang,
  type EntMedium,
  type EntRequest,
  type EntSubject,
} from '@/lib/api/ent';
import { useAppStore } from '@/store/app';
import { useEntJobs } from '@/store/entJobs';
import { focusNext, focusStartActions } from './focusNext';
import type { Settings } from './setup';
import { useLoaded } from './useLoaded';

/** What composing costs and what leaves the device, shown before anything is generated. */
export function ComposeOffer({
  id,
  subject,
  mode,
  request,
  lang,
  medium,
  verify,
  onDone,
}: {
  id: string;
  subject: EntSubject;
  mode: Settings['mode'];
  request: EntRequest;
  lang: EntLang;
  medium: EntMedium;
  verify: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const estimate = useLoaded(JSON.stringify([id, request, verify, medium]), () =>
    entEstimate(id, request, verify, medium),
  );
  const cost = estimate.fresh ? estimate.data : null;
  return (
    <Card className="flex shrink-0 flex-col gap-2 p-4">
      <h3 data-ent-offer tabIndex={-1} className="text-headline text-fg outline-none">
        {t('ent.compose.title')}
      </h3>
      {!estimate.fresh && (
        <p role="status" className="text-callout text-fg-muted">
          {t('ent.compose.estimating')}
        </p>
      )}
      {estimate.error !== undefined && (
        <>
          <p role="alert" className="text-callout text-danger">
            {t(entErrorKey(estimate.error))}
          </p>
          {estimate.error === 'no_model' && (
            <Button
              className="self-start"
              onClick={() => useAppStore.getState().openSettings('ai')}
            >
              {t('ent.compose.settings')}
            </Button>
          )}
        </>
      )}
      {cost && (
        <div className="flex flex-col gap-1 text-callout text-fg">
          <p>{t('ent.compose.size', { count: cost.tasks })}</p>
          <p>{t('ent.compose.calls', { min: cost.min_calls, max: cost.max_calls })}</p>
          <p>{t('ent.compose.model', { provider: cost.provider_name, model: cost.model })}</p>
          <p className="font-medium">
            {cost.leaves_device
              ? t('ent.compose.cloud', { provider: cost.provider_name })
              : t('ent.compose.local')}
          </p>
          {!cost.leaves_device && <p className="text-fg-muted">{t('ent.compose.slow')}</p>}
          {lang === 'kk' && <p className="text-fg-muted">{t('ent.compose.kazakh')}</p>}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        <Button
          variant="prominent"
          disabled={!cost}
          onClick={() => {
            if (!cost) return;
            const { provider, model } = cost;
            const args = { notebookId: id, request, lang, medium, verify, provider, model };
            void useEntJobs.getState().start(args, { subject, mode });
            onDone();
            focusNext('[data-ent-action="cancel"]', '#ent-title');
          }}
        >
          {t('ent.compose.generate')}
        </Button>
        <Button
          onClick={() => {
            onDone();
            focusStartActions();
          }}
        >
          {t('ent.compose.notNow')}
        </Button>
      </div>
    </Card>
  );
}
