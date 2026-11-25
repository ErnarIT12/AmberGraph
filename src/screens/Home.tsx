import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Language } from '@/i18n';
import { getAppInfo, type AppInfo } from '@/lib/tauri';
import { useAppStore } from '@/store/app';

export function Home() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    let active = true;
    void getAppInfo().then((value) => active && setInfo(value));
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-5xl font-semibold tracking-tight text-amber-brand">{t('app.title')}</h1>
      <p className="text-neutral-400">{t('app.tagline')}</p>
      <p>{t('home.welcome')}</p>
      <p className="font-mono text-sm text-neutral-500">{t('home.cards', { count: 3 })}</p>
      <label className="flex items-center gap-2 text-sm">
        {t('settings.language')}
        <select
          className="rounded bg-neutral-800 px-2 py-1"
          value={language}
          onChange={(e) => setLanguage(e.target.value as Language)}
        >
          {SUPPORTED_LANGUAGES.map((lng) => (
            <option key={lng} value={lng}>
              {t(`languages.${lng}`)}
            </option>
          ))}
        </select>
      </label>
      <p className="font-mono text-xs text-neutral-500">
        {info ? t('info.version', { version: info.version }) : t('info.browser')}
      </p>
    </main>
  );
}
