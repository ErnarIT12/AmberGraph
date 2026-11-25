import { PanelLeft, PanelRight, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { Shortcut } from '@/components/ui/Kbd';
import { cn } from '@/lib/cn';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore } from '@/store/app';

const ICON = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

/**
 * Unified title bar floating over the content. Transparent at rest; once the content scrolls
 * beneath it, it blurs it and shows a hairline.
 */
export function Toolbar({ scrolled }: { scrolled: boolean }) {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const rightPanelOpen = useAppStore((s) => s.rightPanelOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const toggleRightPanel = useAppStore((s) => s.toggleRightPanel);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const mod = modKeyLabel();

  return (
    <header
      data-scrolled={scrolled}
      className={cn(
        'absolute inset-x-0 top-0 z-10 flex h-(--toolbar-h) items-center gap-1 px-3 transition-[background-color,border-color,backdrop-filter] duration-200 ease-out',
        scrolled
          ? 'border-b-[0.5px] border-border-subtle bg-[color-mix(in_srgb,var(--pane-bg)_72%,transparent)] backdrop-blur-xl'
          : 'border-b-[0.5px] border-transparent',
      )}
    >
      <IconButton
        label={t('header.sidebar.toggle')}
        shortcut={[mod, '\\']}
        icon={<PanelLeft {...ICON} />}
        aria-pressed={sidebarOpen}
        onClick={toggleSidebar}
      />
      <p className="ml-1.5 min-w-0 truncate text-title3 text-fg">{t(`nav.${route}`)}</p>
      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={t('header.palette.open')}
          className="focus-ring flex h-7 items-center gap-2 rounded-full border-[0.5px] border-border bg-elevated pl-2.5 pr-1.5 text-body text-fg-muted shadow-card transition-colors duration-150 ease-out hover:bg-hover"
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
