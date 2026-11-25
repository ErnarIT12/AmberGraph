import { useEffect, useState } from 'react';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Group, GroupFooter, GroupHeader } from '@/components/ui/Group';
import { isTauri } from '@/lib/tauri';
import { useAiStore } from '@/store/ai';
import { AddKeySheet } from './AddKeySheet';
import { DefaultModelRow } from './DefaultModelRow';
import { SettingsPane } from './parts';
import { SECTIONS } from './providers';
import { ProviderRow } from './ProviderRow';
import { TryIt } from './TryIt';

export function AiModelsPane() {
  const { t } = useTranslation();
  const desktop = isTauri();
  const providers = useAiStore((s) => s.providers);
  const checks = useAiStore((s) => s.checks);
  const loadError = useAiStore((s) => s.loadError);
  const keychain = useAiStore((s) => s.keychain);
  const checkProvider = useAiStore((s) => s.checkProvider);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (desktop) void useAiStore.getState().load();
  }, [desktop]);

  const sheetProvider = providers.find((p) => p.id === adding);
  const sheetDisplay = SECTIONS.flatMap((s) => s.providers).find((p) => p.id === adding);

  return (
    <SettingsPane title={t('settings.sections.ai')}>
      {!desktop && <p className="text-callout text-fg-muted">{t('settings.ai.desktopOnly')}</p>}
      {loadError && (
        <p role="alert" className="text-callout text-danger">
          {t(`settings.ai.error.${loadError}`)}
        </p>
      )}
      {keychain === 'unavailable' && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-card bg-accent-soft px-4 py-3 text-callout text-accent-text"
        >
          <TriangleAlert
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          {t('settings.ai.keychainUnavailable')}
        </p>
      )}
      <section aria-labelledby="ai-default">
        <GroupHeader id="ai-default">{t('settings.ai.default.title')}</GroupHeader>
        <Group>
          <DefaultModelRow />
        </Group>
      </section>
      <section aria-labelledby="ai-try">
        <GroupHeader id="ai-try">{t('settings.ai.tryIt.title')}</GroupHeader>
        <TryIt />
      </section>
      {SECTIONS.map((section) => (
        <section key={section.key} aria-labelledby={`ai-${section.key}`}>
          <GroupHeader id={`ai-${section.key}`}>
            {t(`settings.ai.sections.${section.key}`)}
          </GroupHeader>
          <Group>
            {section.providers.map((display) => (
              <ProviderRow
                key={display.id}
                display={display}
                info={providers.find((p) => p.id === display.id)}
                local={section.key === 'device'}
                check={checks[display.id]}
                onAddKey={() => setAdding(display.id)}
                onCheck={(baseUrl) => void checkProvider(display.id, baseUrl)}
              />
            ))}
          </Group>
          {section.key === 'device' && (
            <GroupFooter>{t('settings.ai.sections.deviceFooter')}</GroupFooter>
          )}
        </section>
      ))}
      <p className="flex items-start gap-2 text-footnote text-fg-muted">
        <KeyRound size={14} strokeWidth={1.6} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>{t('settings.ai.keychain')}</span>
      </p>
      {sheetProvider && (
        <AddKeySheet
          key={sheetProvider.id}
          provider={sheetProvider}
          name={sheetDisplay?.name ?? sheetProvider.id}
          hint={sheetDisplay?.hint ? t(`settings.ai.hint.${sheetProvider.id}`) : undefined}
          onClose={() => setAdding(null)}
        />
      )}
    </SettingsPane>
  );
}
