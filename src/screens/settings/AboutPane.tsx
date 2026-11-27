import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { Card } from '@/components/ui/Card';
import { Group, GroupFooter } from '@/components/ui/Group';
import { safeInvoke, type AppInfo } from '@/lib/tauri';
import { version as packageVersion } from '../../../package.json';
import { RowValue, SettingRow, SettingsPane } from './parts';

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

export function AboutPane() {
  const { t } = useTranslation();
  const { version, native } = useAppVersion();
  return (
    <SettingsPane title={t('settings.sections.about')}>
      <Card className="flex items-center gap-5 p-6">
        <Logo variant="icon" size={96} />
        <div>
          <p className="text-title2 text-fg">{t('app.title')}</p>
          <p className="text-body text-fg-muted">{t('app.tagline')}</p>
        </div>
      </Card>
      <div>
        <Group>
          <SettingRow
            label={t('settings.about.version')}
            hint={native ? undefined : t('info.browser')}
          >
            <RowValue>
              <span data-testid="app-version">{version}</span>
            </RowValue>
          </SettingRow>
          <SettingRow label={t('settings.about.license')}>
            <RowValue>AGPL-3.0</RowValue>
          </SettingRow>
        </Group>
        <GroupFooter>{t('settings.about.copyright')}</GroupFooter>
      </div>
    </SettingsPane>
  );
}
