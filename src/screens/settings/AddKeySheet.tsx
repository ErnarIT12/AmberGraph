import { useState, type FormEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/TextField';
import { openKeyPage, type AiErrorCode, type ProviderInfo } from '@/lib/api/ai';
import { isTauri } from '@/lib/tauri';
import { useAiStore } from '@/store/ai';

/** Copies text without failing when the clipboard is unavailable. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sheet to store, replace or remove a provider's API key. The key lives only in this
 * component's input until it is sent to the keychain; a failed test keeps the stored key.
 */
export function AddKeySheet({
  provider,
  name,
  hint,
  onClose,
}: {
  provider: ProviderInfo;
  name: string;
  /** A short note about this provider, such as a free tier. */
  hint?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const saveKey = useAiStore((s) => s.saveKey);
  const removeKey = useAiStore((s) => s.removeKey);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<AiErrorCode | null>(null);
  const [copied, setCopied] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const desktop = isTauri();

  const run = async (kind: 'save' | 'remove', action: () => Promise<AiErrorCode | null>) => {
    setBusy(kind);
    setError(null);
    const failure = await action();
    setBusy(null);
    if (failure) setError(failure);
    else onClose();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (key.trim()) void run('save', () => saveKey(provider.id, key));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        size="sm"
        showTitle
        title={t('settings.ai.sheet.title', { name })}
        description={t('settings.ai.sheet.description', { name })}
      >
        <form onSubmit={submit} autoComplete="off">
          <div className="flex flex-col gap-3 px-6 pb-4 pt-1">
            <p className="text-callout text-fg-muted">
              {t('settings.ai.sheet.description', { name })}
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="text-callout font-medium text-fg">
                {t('settings.ai.sheet.keyLabel')}
              </span>
              <TextField
                type="password"
                value={key}
                disabled={busy !== null}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                aria-invalid={error !== null}
                onChange={(event) => setKey(event.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1.5">
              {hint && <p className="text-callout text-fg-muted">{hint}</p>}
              <div className="flex items-center gap-3">
                {desktop && !openFailed ? (
                  <Button
                    variant="plain"
                    className="-ml-3.5 shrink-0"
                    icon={<ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />}
                    onClick={() =>
                      void openKeyPage(provider.key_url).catch(() => setOpenFailed(true))
                    }
                  >
                    {t('settings.ai.sheet.getKey')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    className="shrink-0"
                    aria-label={t('settings.ai.sheet.copyLink')}
                    onClick={() => void copy(provider.key_url).then(setCopied)}
                  >
                    {t(copied ? 'settings.ai.sheet.copied' : 'settings.ai.sheet.copy')}
                  </Button>
                )}
                <span className="min-w-0 flex-1 select-all break-all text-callout text-fg-muted">
                  {provider.key_url}
                </span>
              </div>
            </div>
            <p role="alert" className={error ? 'text-callout text-danger' : 'sr-only'}>
              {error && t(`settings.ai.error.${error}`)}
            </p>
            <p className="text-footnote text-fg-muted">{t('settings.ai.sheet.sends', { name })}</p>
          </div>
          <div className="flex min-h-14 items-center gap-2 border-t-[0.5px] border-border-subtle px-6 py-3">
            {provider.has_key && (
              <Button
                variant="danger"
                disabled={busy !== null}
                onClick={() => void run('remove', () => removeKey(provider.id))}
              >
                {t('settings.ai.sheet.remove')}
              </Button>
            )}
            <span className="flex-1" />
            <DialogClose asChild>
              <Button disabled={busy !== null}>{t('common.cancel')}</Button>
            </DialogClose>
            <Button type="submit" variant="prominent" disabled={!key.trim() || busy !== null}>
              {t(busy === 'save' ? 'settings.ai.sheet.testing' : 'settings.ai.sheet.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
