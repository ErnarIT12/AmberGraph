import { useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { GroupRow } from '@/components/ui/Group';
import { TextField } from '@/components/ui/TextField';
import type { ProviderInfo } from '@/lib/api/ai';
import { isConnected, type Check as CheckState } from '@/store/ai';
import type { ProviderDisplay } from './providers';

interface Props {
  display: ProviderDisplay;
  /** Undefined outside the desktop app. */
  info: ProviderInfo | undefined;
  /** A server on this device: shows an address field and Check instead of a key. */
  local: boolean;
  check: CheckState | undefined;
  onAddKey: () => void;
  onCheck: (baseUrl: string) => void;
}

/** One provider: monogram tile, name, status and the action that fits its kind. */
export function ProviderRow({ display, info, local, check, onAddKey, onCheck }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const connected = info ? isConnected(info) : false;
  const checking = check?.status === 'checking';

  const status =
    check?.status === 'error' ? (
      <span role="alert" className="text-danger">
        {t(`settings.ai.error.${check.error}`)}
      </span>
    ) : connected && check?.status === 'ok' ? (
      <span className="inline-flex items-center gap-1">
        <Check size={14} strokeWidth={2} aria-hidden="true" className="text-success" />
        {t('settings.ai.status.connected', { count: check.models })}
      </span>
    ) : connected || checking ? (
      t('settings.ai.status.checking')
    ) : (
      t('settings.ai.status.notConnected')
    );

  // An address field and its button need room: wide rows keep tile, text and control on one line,
  // narrow ones move the control under the text. A key button always fits beside it.
  const control = local
    ? 'col-start-2 flex min-w-0 items-center gap-2 @min-[36rem]:col-auto'
    : 'flex min-w-0 items-center gap-2';
  const columns = local
    ? 'grid-cols-[auto_minmax(0,1fr)] @min-[36rem]:grid-cols-[auto_minmax(0,1fr)_auto]'
    : 'grid-cols-[auto_minmax(0,1fr)_auto]';
  return (
    <GroupRow>
      <div className="@container w-full">
        <div className={`grid w-full items-center gap-x-3 gap-y-2 ${columns}`}>
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-control bg-control text-callout font-semibold text-fg-muted"
          >
            {display.monogram}
          </span>
          <div className="min-w-0">
            <p className="text-body text-fg">{display.name}</p>
            <p className="text-callout text-fg-muted">{status}</p>
            {display.hint && !connected && (
              <p className="text-callout text-fg-muted">{t(`settings.ai.hint.${display.id}`)}</p>
            )}
          </div>
          {local ? (
            <div className={control}>
              <TextField
                aria-label={t('settings.ai.address', { name: display.name })}
                className="max-w-xs flex-1 @min-[36rem]:w-52 @min-[36rem]:flex-none"
                value={draft ?? info?.base_url ?? ''}
                disabled={!info}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setDraft(event.target.value)}
              />
              <Button
                disabled={!info || checking}
                onClick={() => {
                  onCheck(draft ?? info?.base_url ?? '');
                  setDraft(null);
                }}
              >
                {t('settings.ai.check')}
              </Button>
            </div>
          ) : (
            <div className={control}>
              <Button
                className="w-40"
                disabled={!info}
                aria-label={`${connected ? t('settings.ai.changeKey') : t('settings.ai.addKey')} ${display.name}`}
                onClick={onAddKey}
              >
                {connected ? t('settings.ai.changeKey') : t('settings.ai.addKey')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </GroupRow>
  );
}
