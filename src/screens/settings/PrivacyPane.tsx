import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Group, GroupHeader, GroupRow, RowText } from '@/components/ui/Group';
import { SettingRow, SettingsPane } from './parts';

const POINTS = ['files', 'cloud', 'keys'] as const;

export function PrivacyPane() {
  const { t } = useTranslation();
  return (
    <SettingsPane title={t('settings.sections.privacy')}>
      <Group>
        <GroupRow>
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-control bg-success/15 text-success"
          >
            <ShieldCheck size={18} strokeWidth={1.8} />
          </span>
          <RowText
            label={t('settings.privacy.local.title')}
            hint={t('settings.privacy.local.body')}
          />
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
