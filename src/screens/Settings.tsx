import { useTranslation } from 'react-i18next';
import { AboutSection } from './settings/AboutSection';
import { GeneralSection } from './settings/GeneralSection';
import { PrivacySection } from './settings/PrivacySection';
import { ProvidersSection } from './settings/ProvidersSection';

export function Settings() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-8 px-6 pb-12 pt-6">
      <h1 className="text-xl font-semibold tracking-tight text-fg">{t('nav.settings')}</h1>
      <GeneralSection />
      <ProvidersSection />
      <PrivacySection />
      <AboutSection />
    </div>
  );
}
