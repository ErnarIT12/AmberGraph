import { useTranslation } from 'react-i18next';
import { Group } from '@/components/ui/Group';
import type { EntPreview } from '@/lib/api/ent';
import { SettingRow, Switch } from './SettingRow';
import type { Settings } from './setup';
import { VerifyRow } from './VerifyRow';

/** How much of the blueprint the bank has, the timer and the second check. */
export function DrillOptions({
  settings,
  change,
  preview,
  total,
}: {
  settings: Settings;
  change: (patch: Partial<Settings>) => void;
  preview: EntPreview | null;
  /** Tasks of the full blueprint. */
  total: number | undefined;
}) {
  const { t } = useTranslation();
  const minutes = Math.round((preview?.limit_ms ?? 0) / 60_000);
  return (
    <Group className="shrink-0">
      <SettingRow label={t('ent.start.tasks')} hint={t('ent.start.tasksHint')}>
        {(ids) => (
          <output {...ids} className="shrink-0 text-body tabular-nums text-fg-muted">
            {preview && total !== undefined
              ? t('ent.start.of', { have: preview.tasks, total })
              : '…'}
          </output>
        )}
      </SettingRow>
      <SettingRow
        label={t('ent.start.timer')}
        hint={
          !settings.timed
            ? t('ent.start.timerOff')
            : minutes > 0
              ? t('ent.start.timerOn', { count: minutes })
              : t('ent.start.timerPace')
        }
      >
        {(ids) => (
          <Switch {...ids} checked={settings.timed} onChange={(timed) => change({ timed })} />
        )}
      </SettingRow>
      <VerifyRow verify={settings.verify} onChange={(verify) => change({ verify })} />
    </Group>
  );
}
