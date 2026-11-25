import { Cloud, HardDrive, type LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconTile, RowValue, SettingRow, SettingsSection } from './parts';

interface Provider {
  id: 'local' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'yandex' | 'gigachat';
  /** Brand names are not translated. Local gets its name from the locale files. */
  name?: string;
  icon: ComponentType<LucideProps>;
}

const PROVIDERS: readonly Provider[] = [
  { id: 'local', icon: HardDrive },
  { id: 'openai', name: 'OpenAI', icon: Cloud },
  { id: 'anthropic', name: 'Anthropic', icon: Cloud },
  { id: 'gemini', name: 'Google Gemini', icon: Cloud },
  { id: 'openrouter', name: 'OpenRouter', icon: Cloud },
  { id: 'yandex', name: 'YandexGPT', icon: Cloud },
  { id: 'gigachat', name: 'GigaChat', icon: Cloud },
];

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function ProvidersSection() {
  const { t } = useTranslation();
  return (
    <SettingsSection
      id="providers"
      title={t('settings.providers.title')}
      footer={
        <>
          <span className="block">{t('settings.providers.intro')}</span>
          <span className="mt-1 block">{t('settings.providers.keychain')}</span>
        </>
      }
    >
      {PROVIDERS.map(({ id, name, icon: Icon }) => {
        const label = name ?? t('settings.providers.local.name');
        return (
          <SettingRow
            key={id}
            label={label}
            hint={t(`settings.providers.${id}.desc`)}
            icon={
              <IconTile>
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
              </IconTile>
            }
          >
            <RowValue>{t('settings.providers.status.none')}</RowValue>
            <Button size="sm" disabled aria-label={`${t('settings.providers.connect')} ${label}`}>
              {t('settings.providers.connect')}
            </Button>
          </SettingRow>
        );
      })}
      <SettingRow label={t('settings.providers.cost')}>
        <RowValue>{usd.format(0)}</RowValue>
      </SettingRow>
    </SettingsSection>
  );
}
