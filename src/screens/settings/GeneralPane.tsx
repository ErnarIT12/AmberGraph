import { useTranslation } from 'react-i18next';
import { Group } from '@/components/ui/Group';
import { Select } from '@/components/ui/Select';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/SegmentedControl';
import { SUPPORTED_LANGUAGES, type Language } from '@/i18n';
import { START_ROUTES, useAppStore, type StartRoute } from '@/store/app';
import { LibraryFolderRow } from './LibraryFolderRow';
import { SettingRow, SettingsPane } from './parts';

export function GeneralPane() {
  const { t } = useTranslation();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const startRoute = useAppStore((s) => s.startRoute);
  const setStartRoute = useAppStore((s) => s.setStartRoute);

  const languageOptions: SegmentedOption<Language>[] = SUPPORTED_LANGUAGES.map((value) => ({
    value,
    label: t(`languages.${value}`),
  }));

  return (
    <SettingsPane title={t('settings.sections.general')}>
      <Group>
        <SettingRow label={t('settings.language.label')} hint={t('settings.language.hint')}>
          <SegmentedControl
            label={t('settings.language.label')}
            value={language}
            onChange={setLanguage}
            options={languageOptions}
          />
        </SettingRow>
        <SettingRow label={t('settings.start.label')} hint={t('settings.start.hint')}>
          <Select
            aria-label={t('settings.start.label')}
            value={startRoute}
            onChange={(event) => setStartRoute(event.target.value as StartRoute)}
          >
            {START_ROUTES.map((route) => (
              <option key={route} value={route}>
                {t(`nav.${route}`)}
              </option>
            ))}
          </Select>
        </SettingRow>
        <LibraryFolderRow />
      </Group>
    </SettingsPane>
  );
}
