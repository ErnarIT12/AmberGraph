import { Plug, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '@/components/ui/Tooltip';
import { SUPPORTED_LANGUAGES } from '@/i18n';
import { useAppStore } from '@/store/app';

const ICON = { size: 12, strokeWidth: 1.75, 'aria-hidden': true } as const;
const SEGMENT =
  'focus-ring flex h-full items-center gap-1.5 px-2 text-xs text-fg-muted transition-colors duration-150 ease-out';
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Always shows which model is connected, what leaves the device and the session cost. */
export function StatusBar() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const navigate = useAppStore((s) => s.navigate);
  const cycleLanguage = useAppStore((s) => s.cycleLanguage);
  const nextLanguage = SUPPORTED_LANGUAGES[(SUPPORTED_LANGUAGES.indexOf(language) + 1) % 3];

  return (
    <footer
      aria-label={t('statusbar.label')}
      className="flex h-(--statusbar-h) shrink-0 items-center justify-between border-t border-border-subtle bg-sidebar pl-1 pr-1"
    >
      <div className="flex h-full items-center">
        <Tooltip content={t('statusbar.provider.hint')} side="top" align="start">
          <button
            type="button"
            onClick={() => navigate('settings')}
            className={`${SEGMENT} rounded-control hover:bg-hover hover:text-fg`}
          >
            <Plug {...ICON} />
            {t('statusbar.provider.none')}
          </button>
        </Tooltip>
        <Tooltip content={t('statusbar.flow.hint')} side="top">
          <span tabIndex={0} className={`${SEGMENT} cursor-default rounded-control text-success`}>
            <ShieldCheck {...ICON} />
            {t('statusbar.flow.local')}
          </span>
        </Tooltip>
      </div>
      <div className="flex h-full items-center">
        <Tooltip content={t('statusbar.cost.label')} side="top">
          <span tabIndex={0} className={`${SEGMENT} cursor-default rounded-control tabular-nums`}>
            {usd.format(0)}
          </span>
        </Tooltip>
        <Tooltip
          content={t('statusbar.language.hint', { name: t(`languages.${nextLanguage}`) })}
          side="top"
          align="end"
        >
          <button
            type="button"
            aria-label={t('statusbar.language.label', {
              code: t(`languages.code.${language}`),
              name: t(`languages.${language}`),
            })}
            onClick={cycleLanguage}
            className={`${SEGMENT} rounded-control font-medium hover:bg-hover hover:text-fg`}
          >
            {t(`languages.code.${language}`)}
          </button>
        </Tooltip>
      </div>
    </footer>
  );
}
