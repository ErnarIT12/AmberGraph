import { useState } from 'react';
import { KeyRound, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AddModelSheet } from './AddModelSheet';
import { SettingsPane } from './parts';
import { SettingsTile } from './SettingsTile';

export function AiModelsPane() {
  const { t } = useTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <SettingsPane title={t('settings.sections.ai')}>
      <div>
        <Card className="flex flex-col items-center px-6 py-10 text-center">
          <SettingsTile icon={Sparkles} tone="accent" size={40} />
          <h2 className="mt-4 text-title3 text-fg">{t('settings.ai.empty.title')}</h2>
          <p className="mt-1 max-w-[44ch] text-body text-fg-muted">{t('settings.ai.empty.body')}</p>
          <Button variant="prominent" className="mt-5" onClick={() => setSheetOpen(true)}>
            {t('settings.ai.add')}
          </Button>
        </Card>
        <p className="mt-3 flex items-center gap-2 text-footnote text-fg-muted">
          <KeyRound size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0" />
          {t('settings.ai.keychain')}
        </p>
      </div>
      <AddModelSheet open={sheetOpen} onOpenChange={setSheetOpen} />
    </SettingsPane>
  );
}
