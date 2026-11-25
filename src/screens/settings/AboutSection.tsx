import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '@/components/brand/LogoMark';
import { safeInvoke, type AppInfo } from '@/lib/tauri';
import { version as packageVersion } from '../../../package.json';
import { RowValue, SettingRow, SettingsSection } from './parts';

/** Version from the Tauri `app_info` command, falling back to package.json in a browser. */
function useAppVersion(): { version: string; native: boolean } {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    let active = true;
    void safeInvoke<AppInfo>('app_info').then((value) => {
      if (active) setInfo(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return { version: info?.version ?? packageVersion, native: info !== null };
}

export function AboutSection() {
  const { t } = useTranslation();
  const { version, native } = useAppVersion();
  return (
    <SettingsSection
      id="about"
      title={t('settings.about.title')}
      footer={t('settings.about.copyright')}
    >
      <SettingRow
        label={t('app.title')}
        hint={t('app.tagline')}
        icon={<LogoMark size={28} decorative />}
      />
      <SettingRow label={t('settings.about.version')} hint={native ? undefined : t('info.browser')}>
        <RowValue>
          <span data-testid="app-version">{version}</span>
        </RowValue>
      </SettingRow>
      <SettingRow label={t('settings.about.license')}>
        <RowValue>AGPL-3.0</RowValue>
      </SettingRow>
    </SettingsSection>
  );
}
