import { useEffect } from 'react';
import { Cloud, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Group, GroupHeader, GroupRow, RowText } from '@/components/ui/Group';
import { isTauri } from '@/lib/tauri';
import { useAiStore } from '@/store/ai';
import { SettingRow, SettingsPane } from './parts';

const POINTS = ['files', 'cloud', 'keys'] as const;

export function PrivacyPane() {
  const { t } = useTranslation();
  const selection = useAiStore((s) => s.selection);
  const provider = useAiStore((s) => s.providers.find((p) => p.id === s.selection?.provider));

  useEffect(() => {
    if (isTauri() && !useAiStore.getState().loaded) void useAiStore.getState().load();
  }, []);

  const cloud = provider?.kind === 'api_key';
  const summary = cloud
    ? {
        title: t('settings.privacy.sends.title', { name: provider.name }),
        body: t('settings.privacy.sends.body', { name: provider.name }),
      }
    : selection && provider
      ? {
          title: t('settings.privacy.local.title'),
          body: t('settings.privacy.local.deviceBody', { name: provider.name }),
        }
      : {
          title: t('settings.privacy.local.title'),
          body: t('settings.privacy.local.body'),
        };
  const Icon = cloud ? Cloud : ShieldCheck;

  return (
    <SettingsPane title={t('settings.sections.privacy')}>
      <Group>
        <GroupRow>
          <span
            aria-hidden="true"
            className={`flex size-8 shrink-0 items-center justify-center rounded-control ${cloud ? 'bg-accent-soft text-accent-text' : 'bg-success/15 text-success'}`}
          >
            <Icon size={18} strokeWidth={1.8} />
          </span>
          <RowText label={summary.title} hint={summary.body} />
        </GroupRow>
      </Group>
      <section aria-labelledby="privacy-leaves">
        <GroupHeader id="privacy-leaves">{t('settings.privacy.leaves')}</GroupHeader>
        <Group>
          {POINTS.map((key) => (
            <SettingRow
              key={key}
              label={t(`settings.privacy.${key}.title`)}
              hint={t(`settings.privacy.${key}.body`)}
            />
          ))}
        </Group>
      </section>
    </SettingsPane>
  );
}
