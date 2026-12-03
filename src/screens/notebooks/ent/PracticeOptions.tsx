import { useTranslation } from 'react-i18next';
import { Group, GroupRow } from '@/components/ui/Group';
import { Select } from '@/components/ui/Select';
import type { EntPreview, EntSubjectInfo } from '@/lib/api/ent';
import { SettingRow } from './SettingRow';
import { PRACTICE_COUNTS, practiceTypes, type Settings } from './setup';
import { TopicPicker } from './TopicPicker';
import { VerifyRow } from './VerifyRow';

/** Task types, how many items and on which topics. Practice has no timer. */
export function PracticeOptions({
  settings,
  change,
  info,
  preview,
}: {
  settings: Settings;
  change: (patch: Partial<Settings>) => void;
  info: EntSubjectInfo;
  preview: EntPreview | null;
}) {
  const { t } = useTranslation();
  const available = info.types.map((type) => type.kind);
  const chosen = practiceTypes(settings, available);
  return (
    <Group className="shrink-0">
      <GroupRow>
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-body text-fg">{t('ent.start.types')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {available.map((kind) => (
              <label key={kind} className="flex items-center gap-2 text-callout text-fg">
                <input
                  type="checkbox"
                  className="focus-ring size-4"
                  checked={chosen.includes(kind)}
                  onChange={(event) =>
                    change({
                      types: available.filter((other) =>
                        other === kind ? event.target.checked : chosen.includes(other),
                      ),
                    })
                  }
                />
                {t(`ent.type.${kind}`)}
              </label>
            ))}
          </div>
        </fieldset>
      </GroupRow>
      <SettingRow label={t('ent.start.count')} hint={t('ent.start.countHint')}>
        {(ids) => (
          <Select
            {...ids}
            className="w-20 shrink-0"
            value={settings.count}
            onChange={(event) => change({ count: Number(event.target.value) })}
          >
            {PRACTICE_COUNTS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </Select>
        )}
      </SettingRow>
      <GroupRow>
        <TopicPicker
          topics={info.topics}
          selected={settings.topics}
          onChange={(topics) => change({ topics })}
        />
      </GroupRow>
      <VerifyRow verify={settings.verify} onChange={(verify) => change({ verify })} />
      <SettingRow
        label={t('ent.start.ready')}
        // The count above is of items, and a context block is one item with several tasks.
        hint={
          preview && preview.tasks > preview.items
            ? t('ent.start.readyHint', { tasks: preview.tasks })
            : undefined
        }
      >
        {(ids) => (
          <output {...ids} className="shrink-0 text-body tabular-nums text-fg-muted">
            {preview ? t('ent.start.of', { have: preview.items, total: settings.count }) : '…'}
          </output>
        )}
      </SettingRow>
    </Group>
  );
}
