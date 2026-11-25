import { useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { cn } from '@/lib/cn';
import { PROVIDERS, type Provider } from './providers';

/** Sheet listing every provider. Setup is not built yet, so choosing one says "Coming soon". */
export function AddModelSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Provider['id'] | null>(null);
  const providerName = (provider: Provider) => provider.name ?? t('settings.ai.local.name');

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelected(null);
        onOpenChange(next);
      }}
    >
      <DialogContent
        size="sm"
        showTitle
        title={t('settings.ai.add')}
        description={t('settings.ai.sheet.description')}
      >
        <p className="px-6 pb-3 pt-1 text-callout text-fg-muted">
          {t('settings.ai.sheet.description')}
        </p>
        <div
          role="radiogroup"
          aria-label={t('settings.ai.sheet.providers')}
          className="flex max-h-[360px] flex-col gap-0.5 overflow-y-auto px-3 pb-3"
        >
          {PROVIDERS.map((provider) => {
            const checked = provider.id === selected;
            return (
              <button
                key={provider.id}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setSelected(provider.id)}
                className={cn(
                  'focus-ring flex min-h-12 items-center gap-3 rounded-control px-3 py-1.5 text-left transition-colors duration-120 ease-out',
                  checked ? 'bg-active' : 'hover:bg-hover',
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-control bg-control text-callout font-semibold text-fg-muted"
                >
                  {provider.monogram}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body text-fg">{providerName(provider)}</span>
                  <span className="block text-callout text-fg-muted">
                    {t(`settings.ai.${provider.id}.desc`)}
                  </span>
                </span>
                {checked && (
                  <Check
                    size={16}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="shrink-0 text-accent-icon"
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex min-h-14 items-center gap-4 border-t-[0.5px] border-border-subtle px-6 py-3">
          <p role="status" className="min-w-0 flex-1 text-callout text-fg-muted">
            {selected && (
              <>
                <span className="font-medium text-fg">{t('common.comingSoon')}</span>
                {' · '}
                {t('settings.ai.sheet.soon')}
              </>
            )}
          </p>
          <DialogClose asChild>
            <Button>{t('common.close')}</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
