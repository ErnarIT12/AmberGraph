import { Command, PanelLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { Shortcut } from '@/components/ui/Kbd';
import { cn } from '@/lib/cn';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore } from '@/store/app';
import { useChromeStore } from '@/store/chrome';

const ICON = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

/**
 * Title bar floating over the content. Transparent at rest; once content scrolls beneath it,
 * it blurs and shows a hairline. Its title appears only when the page's large title is gone.
 * Screens add their own buttons through `ToolbarActions` into the slot.
 */
export function Toolbar({ slotRef }: { slotRef: (node: HTMLDivElement | null) => void }) {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const section = useAppStore((s) => s.settingsSection);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const scrolled = useChromeStore((s) => s.scrolled);
  const titleVisible = useChromeStore((s) => s.titleVisible);
  const mod = modKeyLabel();

  const title = route === 'settings' ? t(`settings.sections.${section}`) : t(`nav.${route}`);
  // The title lines up with the page content: the gutter, or the detail pane in Settings.
  const left =
    route === 'settings'
      ? 'calc(var(--settings-list-w) + var(--gutter))'
      : sidebarOpen
        ? 'var(--gutter)'
        : '64px';

  return (
    <header
      data-scrolled={scrolled}
      className={cn(
        'absolute inset-x-0 top-0 z-10 h-(--toolbar-h) border-b-[0.5px] transition-[background-color,border-color,backdrop-filter] duration-200 ease-out',
        scrolled
          ? 'border-border-subtle bg-[color-mix(in_srgb,var(--pane-bg)_72%,transparent)] backdrop-blur-xl'
          : 'border-transparent',
      )}
    >
      {!sidebarOpen && (
        <IconButton
          variant="glass"
          label={t('header.sidebar.toggle')}
          shortcut={[mod, '\\']}
          icon={<PanelLeft {...ICON} />}
          onClick={toggleSidebar}
          className="absolute left-4 top-2"
        />
      )}
      <p
        data-testid="toolbar-title"
        aria-hidden={titleVisible}
        style={{ left }}
        className={cn(
          'absolute inset-y-0 flex max-w-[40%] items-center truncate text-headline text-fg transition-[opacity,visibility] duration-120 ease-out',
          titleVisible && 'invisible opacity-0',
        )}
      >
        {title}
      </p>
      <div className="pointer-events-none absolute inset-x-4 top-2 flex items-center justify-end gap-2">
        <div ref={slotRef} className="pointer-events-auto flex min-w-0 items-center gap-2" />
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={t('header.palette.open')}
          className="focus-ring glass-chip pointer-events-auto flex h-8 shrink-0 items-center gap-2 rounded-full pl-3 pr-2 text-callout text-fg-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-fg"
        >
          <Command {...ICON} size={14} />
          <span className="hidden sm:inline">{t('header.palette.label')}</span>
          <Shortcut keys={[mod, 'K']} />
        </button>
      </div>
    </header>
  );
}
