import type { ComponentType } from 'react';
import { Info, Palette, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { useAppStore, type SettingsSection } from '@/store/app';
import { AboutPane } from './settings/AboutPane';
import { AiModelsPane } from './settings/AiModelsPane';
import { AppearancePane } from './settings/AppearancePane';
import { GeneralPane } from './settings/GeneralPane';
import { PrivacyPane } from './settings/PrivacyPane';
import { SettingsTile, type TileTone } from './settings/SettingsTile';

const CATEGORIES: ReadonlyArray<{
  id: SettingsSection;
  icon: ComponentType<LucideProps>;
  tone: TileTone;
}> = [
  { id: 'general', icon: SlidersHorizontal, tone: 'neutral' },
  { id: 'appearance', icon: Palette, tone: 'ink' },
  { id: 'ai', icon: Sparkles, tone: 'accent' },
  { id: 'privacy', icon: ShieldCheck, tone: 'success' },
  { id: 'about', icon: Info, tone: 'neutral' },
];

const PANES: Record<SettingsSection, ComponentType> = {
  general: GeneralPane,
  appearance: AppearancePane,
  ai: AiModelsPane,
  privacy: PrivacyPane,
  about: AboutPane,
};

/** Two panes like System Settings: a category list on the left, grouped forms on the right. */
export function Settings() {
  const { t } = useTranslation();
  const section = useAppStore((s) => s.settingsSection);
  const open = useAppStore((s) => s.openSettings);
  const Pane = PANES[section];
  return (
    <div className="flex h-full">
      <nav
        aria-label={t('settings.nav')}
        className="w-(--settings-list-w) shrink-0 overflow-y-auto border-r-[0.5px] border-border-subtle bg-panel px-3 pt-(--toolbar-h)"
      >
        <ul className="flex flex-col gap-0.5 pt-2">
          {CATEGORIES.map(({ id, icon, tone }) => {
            const active = id === section;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => open(id)}
                  className={cn(
                    'focus-ring flex h-9 w-full items-center gap-2.5 rounded-control px-2 text-left text-body text-fg transition-colors duration-120 ease-out',
                    active ? 'bg-active font-medium' : 'hover:bg-hover active:bg-active',
                  )}
                >
                  <SettingsTile icon={icon} tone={tone} />
                  <span className="min-w-0 flex-1 truncate">{t(`settings.sections.${id}`)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div key={section} className="min-w-0 flex-1">
        <Pane />
      </div>
    </div>
  );
}
