import { Cloud, HardDrive, KeyRound, type LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SettingsSection } from './parts';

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

function ProviderCard({ provider }: { provider: Provider }) {
  const { t } = useTranslation();
  const Icon = provider.icon;
  const name = provider.name ?? t('settings.providers.local.name');
  return (
    <Card className="flex w-full flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-control border border-border bg-app text-fg-muted">
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">{name}</h3>
          <p className="mt-0.5 text-xs text-fg-muted">
            {t(`settings.providers.${provider.id}.desc`)}
          </p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <Badge variant="outline">{t('settings.providers.status.none')}</Badge>
        <Button size="sm" disabled aria-label={`${t('settings.providers.connect')}: ${name}`}>
          {t('settings.providers.connect')}
        </Button>
      </div>
    </Card>
  );
}

export function ProvidersSection() {
  const { t } = useTranslation();
  return (
    <SettingsSection id="providers" title={t('settings.providers.title')}>
      <p className="mb-3 px-1 text-sm text-fg-muted">{t('settings.providers.intro')}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
        {PROVIDERS.map((provider) => (
          <li key={provider.id} className="flex">
            <ProviderCard provider={provider} />
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-start gap-2 px-1 text-xs text-fg-muted">
        <KeyRound
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="mt-px shrink-0 text-fg-faint"
        />
        {t('settings.providers.keychain')}
      </p>
    </SettingsSection>
  );
}
