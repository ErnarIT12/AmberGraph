import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { isTauri } from '@/lib/tauri';
import { useAiStore } from '@/store/ai';
import { useAppStore } from '@/store/app';
import { modelOf } from '@/store/session';

/** Says where the passages of a question go: a provider, this device, or nowhere yet. */
export function ModelNote() {
  const { t } = useTranslation();
  const loaded = useAiStore((s) => s.loaded);
  const providers = useAiStore((s) => s.providers);
  const selection = useAiStore((s) => s.selection);
  const model = modelOf(providers, selection);

  useEffect(() => {
    if (isTauri() && !loaded) void useAiStore.getState().load();
  }, [loaded]);

  if (isTauri() && !loaded) return <p className="min-h-4" />;
  if (!model) {
    return (
      <button
        type="button"
        onClick={() => useAppStore.getState().openSettings('ai')}
        className="focus-ring -mx-1 rounded-thumb px-1 text-left text-footnote text-accent-text hover:underline"
      >
        {t('notebooks.model.none')}
      </button>
    );
  }
  return (
    <p className="text-footnote text-fg-muted">
      {model.local
        ? t('notebooks.model.local')
        : t('notebooks.model.cloud', { provider: model.provider, model: model.model })}
    </p>
  );
}
