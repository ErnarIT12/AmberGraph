import type { ReactNode } from 'react';
import { Command } from 'cmdk';
import { Languages, NotebookPen, PanelLeft, SunMoon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Shortcut } from '@/components/ui/Kbd';
import { SUPPORTED_LANGUAGES } from '@/i18n';
import { modKeyLabel } from '@/lib/platform';
import { ROUTES, useAppStore } from '@/store/app';
import { useNotebooksStore } from '@/store/notebooks';
import { useThemeStore } from '@/store/theme';
import { NAV_ICONS } from './Sidebar';

const ITEM =
  'flex h-9 cursor-default select-none items-center gap-3 rounded-control px-3 text-body text-fg data-[selected=true]:bg-active';
const GROUP =
  '**:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:pt-3 **:[[cmdk-group-heading]]:text-footnote **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-fg-muted first:**:[[cmdk-group-heading]]:pt-1';

function Item({
  icon,
  keywords,
  onSelect,
  value,
  children,
  trailing,
}: {
  icon: ReactNode;
  keywords?: string[];
  onSelect: () => void;
  value: string;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <Command.Item value={value} keywords={keywords} onSelect={onSelect} className={ITEM}>
      <span className="flex size-4 items-center justify-center text-fg-muted">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {trailing}
    </Command.Item>
  );
}

/** Ctrl/Cmd+K: navigate, switch language, toggle theme and panels. */
export function CommandPalette() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.paletteOpen);
  const setOpen = useAppStore((s) => s.setPaletteOpen);
  const navigate = useAppStore((s) => s.navigate);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const resolved = useThemeStore((s) => s.resolved);
  const setMode = useThemeStore((s) => s.setMode);
  const mod = modKeyLabel();
  const icon = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={t('palette.title')} description={t('palette.description')}>
        <Command label={t('palette.title')} loop>
          <Command.Input
            autoFocus
            placeholder={t('palette.placeholder')}
            className="h-14 w-full border-b-[0.5px] border-border-subtle bg-transparent px-5 text-title3 font-normal text-fg outline-none placeholder:text-fg-faint"
          />
          <Command.List className="max-h-[340px] overflow-y-auto p-2">
            <Command.Empty className="px-3 py-6 text-center text-body text-fg-muted">
              {t('palette.empty')}
            </Command.Empty>
            <Command.Group heading={t('palette.group.navigate')} className={GROUP}>
              {ROUTES.map((route) => {
                const Icon = NAV_ICONS[route];
                const name = t(`nav.${route}`);
                return (
                  <Item
                    key={route}
                    value={`nav-${route}`}
                    keywords={[name, route]}
                    icon={<Icon {...icon} />}
                    onSelect={run(() => navigate(route))}
                    trailing={route === 'settings' ? <Shortcut keys={[mod, ',']} /> : undefined}
                  >
                    {t('palette.goTo', { screen: name })}
                  </Item>
                );
              })}
            </Command.Group>
            <Command.Group heading={t('palette.group.create')} className={GROUP}>
              <Item
                value="create-notebook"
                keywords={[t('notebooks.new'), 'notebook', 'блокнот', 'дәптер']}
                icon={<NotebookPen {...icon} />}
                onSelect={run(() => {
                  navigate('notebooks');
                  useNotebooksStore.getState().setCreating(true);
                })}
              >
                {t('notebooks.new')}
              </Item>
            </Command.Group>
            <Command.Group heading={t('palette.group.language')} className={GROUP}>
              {SUPPORTED_LANGUAGES.map((lng) => (
                <Item
                  key={lng}
                  value={`lang-${lng}`}
                  keywords={[t(`languages.${lng}`), lng, 'language', 'язык', 'тіл']}
                  icon={<Languages {...icon} />}
                  onSelect={run(() => setLanguage(lng))}
                >
                  {t(`languages.${lng}`)}
                </Item>
              ))}
            </Command.Group>
            <Command.Group heading={t('palette.group.view')} className={GROUP}>
              <Item
                value="view-theme"
                keywords={['theme', 'dark', 'light', 'тема', 'тақырып']}
                icon={<SunMoon {...icon} />}
                onSelect={run(() => setMode(resolved === 'dark' ? 'light' : 'dark'))}
              >
                {t('palette.theme.toggle')}
              </Item>
              <Item
                value="view-sidebar"
                keywords={[t('header.sidebar.toggle')]}
                icon={<PanelLeft {...icon} />}
                onSelect={run(toggleSidebar)}
                trailing={<Shortcut keys={[mod, '\\']} />}
              >
                {t('header.sidebar.toggle')}
              </Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
