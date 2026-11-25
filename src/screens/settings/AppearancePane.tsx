import { useTranslation } from 'react-i18next';
import { Group, GroupFooter, GroupRow } from '@/components/ui/Group';
import { useThemeStore } from '@/store/theme';
import { AppearancePicker } from './AppearancePicker';
import { RowValue, SettingRow, SettingsPane } from './parts';

export function AppearancePane() {
  const { t } = useTranslation();
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);
  return (
    <SettingsPane title={t('settings.sections.appearance')}>
      <div>
        <Group>
          <GroupRow>
            <div className="py-1.5">
              <AppearancePicker label={t('settings.theme.label')} value={mode} onChange={setMode} />
            </div>
          </GroupRow>
          <SettingRow label={t('settings.accent.label')}>
            <span aria-hidden="true" className="size-3.5 rounded-full bg-accent shadow-button" />
            <RowValue>{t('settings.accent.value')}</RowValue>
          </SettingRow>
        </Group>
        <GroupFooter>{t('settings.theme.hint')}</GroupFooter>
      </div>
    </SettingsPane>
  );
}
