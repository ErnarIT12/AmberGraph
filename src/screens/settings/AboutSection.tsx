import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Wordmark } from '@/components/brand/Wordmark';
import { Card } from '@/components/ui/Card';
import { safeInvoke, type AppInfo } from '@/lib/tauri';
import { version as packageVersion } from '../../../package.json';
import { SettingsSection } from './parts';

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
    <SettingsSection id="about" title={t('settings.about.title')}>
      <Card className="flex flex-col gap-3 p-4">
        <Wordmark size={28} />
        <p className="text-sm text-fg-muted">{t('app.tagline')}</p>
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-fg" data-testid="app-version">
            {t('info.version', { version })}
            {!native && <span className="ml-2 text-fg-faint">· {t('info.browser')}</span>}
          </p>
          <p className="text-fg-muted">{t('settings.about.license', { name: 'AGPL-3.0' })}</p>
        </div>
        <p className="text-xs text-fg-faint">{t('settings.about.copyright')}</p>
      </Card>
    </SettingsSection>
  );
}
