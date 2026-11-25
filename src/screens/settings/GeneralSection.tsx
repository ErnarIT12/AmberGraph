import { useTranslation } from 'react-i18next';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/SegmentedControl';
import { SUPPORTED_LANGUAGES, type Language } from '@/i18n';
import { useAppStore } from '@/store/app';
import { THEME_MODES, useThemeStore, type ThemeMode } from '@/store/theme';
import { SettingRow, SettingsCard, SettingsSection } from './parts';

export function GeneralSection() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);

  const languageOptions: SegmentedOption<Language>[] = SUPPORTED_LANGUAGES.map((value) => ({
    value,
    label: t(`languages.${value}`),
  }));
  const themeOptions: SegmentedOption<ThemeMode>[] = THEME_MODES.map((value) => ({
    value,
    label: t(`theme.${value}`),
  }));

  return (
    <SettingsSection id="general" title={t('settings.general.title')}>
      <SettingsCard>
        <SettingRow label={t('settings.language.label')} hint={t('settings.language.hint')}>
          <SegmentedControl
            label={t('settings.language.label')}
            value={language}
            onChange={setLanguage}
            options={languageOptions}
          />
        </SettingRow>
        <SettingRow label={t('settings.theme.label')} hint={t('settings.theme.hint')}>
          <SegmentedControl
            label={t('settings.theme.label')}
            value={mode}
            onChange={setMode}
            options={themeOptions}
          />
        </SettingRow>
      </SettingsCard>
    </SettingsSection>
  );
}
