import { Cloud, HardDrive, KeyRound, ShieldCheck } from 'lucide-react';
import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { IconTile, SettingRow, SettingsSection } from './parts';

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
      {POINTS.map(({ key, icon: Icon }) => (
        <SettingRow
          key={key}
          label={t(`settings.privacy.${key}.title`)}
          hint={t(`settings.privacy.${key}.body`)}
          icon={
            <IconTile>
              <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
            </IconTile>
          }
        >
          {key === 'device' && (
            <Badge variant="success">
              <ShieldCheck size={12} strokeWidth={1.8} aria-hidden="true" />
              {t('sidebar.status.local')}
            </Badge>
          )}
        </SettingRow>
      ))}
    </SettingsSection>
  );
}
