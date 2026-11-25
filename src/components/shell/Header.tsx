import { ChevronRight, PanelLeft, PanelRight, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { Shortcut } from '@/components/ui/Kbd';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore } from '@/store/app';

const ICON = { size: 16, strokeWidth: 1.75, 'aria-hidden': true } as const;

export function Header() {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const rightPanelOpen = useAppStore((s) => s.rightPanelOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const toggleRightPanel = useAppStore((s) => s.toggleRightPanel);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const mod = modKeyLabel();

  return (
    <header className="flex h-(--header-h) shrink-0 items-center gap-1 border-b border-border-subtle bg-panel px-2">
      <IconButton
        label={t('header.sidebar.toggle')}
        shortcut={[mod, '\\']}
        icon={<PanelLeft {...ICON} />}
        aria-pressed={sidebarOpen}
        onClick={toggleSidebar}
      />
      <nav aria-label={t('header.breadcrumb')} className="ml-1 min-w-0">
        <ol className="flex items-center gap-1 text-sm">
          <li className="text-fg-faint">{t('app.title')}</li>
          <li aria-hidden="true" className="text-fg-faint">
            <ChevronRight size={14} strokeWidth={1.75} />
          </li>
          <li aria-current="page" className="truncate font-medium text-fg">
            {t(`nav.${route}`)}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={t('header.palette.open')}
          className="focus-ring flex h-7 items-center gap-2 rounded-control border border-border bg-elevated pl-2 pr-1 text-sm text-fg-muted transition-colors duration-150 ease-out hover:border-border-strong hover:text-fg"
        >
          <Search {...ICON} size={14} />
          <span className="hidden sm:inline">{t('header.palette.label')}</span>
          <Shortcut keys={[mod, 'K']} />
        </button>
        <IconButton
          label={t('header.rightPanel.toggle')}
          icon={<PanelRight {...ICON} />}
          aria-pressed={rightPanelOpen}
          onClick={toggleRightPanel}
        />
      </div>
    </header>
  );
}
