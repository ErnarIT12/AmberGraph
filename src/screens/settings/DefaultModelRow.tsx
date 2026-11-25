import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui/Select';
import type { AiErrorCode } from '@/lib/api/ai';
import { isConnected, useAiStore } from '@/store/ai';
import { SettingRow } from './parts';

/** Provider ids never contain a colon, model ids may. */
const encode = (provider: string, model: string) => `${provider}:${model}`;
const decode = (value: string): [string, string] => {
  const at = value.indexOf(':');
  return [value.slice(0, at), value.slice(at + 1)];
};

/** Pop-up of every model from connected providers, recommended ones first. */
export function DefaultModelRow() {
  const { t } = useTranslation();
  const providers = useAiStore((s) => s.providers);
  const models = useAiStore((s) => s.models);
  const selection = useAiStore((s) => s.selection);
  const chooseDefault = useAiStore((s) => s.chooseDefault);
  const [error, setError] = useState<AiErrorCode | null>(null);

  const groups = providers
    .filter(isConnected)
    .map((p) => ({ provider: p, models: models[p.id] ?? [] }))
    .filter((g) => g.models.length > 0);
  const current = selection ? encode(selection.provider, selection.model) : '';
  const listed = groups.some((g) => g.models.some((m) => encode(g.provider.id, m.id) === current));

  return (
    <SettingRow
      label={t('settings.ai.default.label')}
      hint={
        error
          ? t(`settings.ai.error.${error}`)
          : t(groups.length === 0 ? 'settings.ai.default.empty' : 'settings.ai.default.hint')
      }
    >
      <Select
        aria-label={t('settings.ai.default.label')}
        className="max-w-64"
        disabled={groups.length === 0}
        value={current}
        onChange={(event) => {
          const [provider, model] = decode(event.target.value);
          void chooseDefault(provider, model).then(setError);
        }}
      >
        {!listed && (
          <option value={current} disabled={!selection}>
            {selection ? selection.model : t('settings.ai.default.choose')}
          </option>
        )}
        {groups.map((g) => (
          <optgroup key={g.provider.id} label={g.provider.name}>
            {g.models.map((m) => (
              <option key={m.id} value={encode(g.provider.id, m.id)}>
                {m.name}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </SettingRow>
  );
}
