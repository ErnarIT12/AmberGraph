import { Cloud, HardDrive, KeyRound } from 'lucide-react';
import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SettingsCard, SettingsSection } from './parts';

const POINTS: ReadonlyArray<{
  key: 'device' | 'cloud' | 'keys';
  icon: ComponentType<LucideProps>;
}> = [
  { key: 'device', icon: HardDrive },
  { key: 'cloud', icon: Cloud },
  { key: 'keys', icon: KeyRound },
];

export function PrivacySection() {
  const { t } = useTranslation();
  return (
    <SettingsSection id="privacy" title={t('settings.privacy.title')}>
      <SettingsCard>
        {POINTS.map(({ key, icon: Icon }) => (
          <div key={key} className="flex items-start gap-3 px-4 py-3">
            <Icon
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-fg-muted"
            />
            <div>
              <h3 className="text-sm font-medium text-fg">{t(`settings.privacy.${key}.title`)}</h3>
              <p className="mt-0.5 text-sm text-fg-muted">{t(`settings.privacy.${key}.body`)}</p>
            </div>
          </div>
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}
