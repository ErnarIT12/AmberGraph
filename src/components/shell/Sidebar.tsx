import { useEffect, type ComponentType } from 'react';
import {
  BookOpen,
  CalendarDays,
  Layers,
  Network,
  NotebookPen,
  PanelLeft,
  Settings,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { isDemo } from '@/lib/demo';
import { modKeyLabel } from '@/lib/platform';
import { useAppStore, type Route } from '@/store/app';
import { useSessionStore } from '@/store/session';

export const NAV_ICONS: Record<Route, ComponentType<LucideProps>> = {
  notebooks: NotebookPen,
  today: CalendarDays,
  library: BookOpen,
  review: Layers,
  graph: Network,
  settings: Settings,
};

const MAIN_ROUTES: readonly Route[] = ['notebooks', 'today', 'library', 'review', 'graph'];

/** A 30px sidebar row. The selected row gets a quiet fill and an accent-tinted icon. */
function SidebarItem({ route, badge = 0 }: { route: Route; badge?: number }) {
  const { t } = useTranslation();
  const active = useAppStore((s) => s.route === route);
  const navigate = useAppStore((s) => s.navigate);
  const Icon = NAV_ICONS[route];
  const label = t(`nav.${route}`);
  return (
    <li>
      <button
        type="button"
        aria-label={badge > 0 ? `${label}: ${t('today.cards', { count: badge })}` : undefined}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate(route)}
        className={cn(
          'focus-ring flex h-7.5 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-body text-fg transition-colors duration-120 ease-out',
          active ? 'bg-active font-medium' : 'hover:bg-hover active:bg-active',
        )}
      >
        <Icon
          size={17}
          strokeWidth={1.6}
          aria-hidden="true"
          className={cn('shrink-0', active ? 'text-accent-icon' : 'text-fg-muted')}
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {badge > 0 && (
          <span
            aria-hidden="true"
            className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent-soft px-1.5 text-footnote font-semibold tabular-nums text-accent-text"
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * Floating inset glass sidebar (Ctrl/Cmd+\\ collapses it). The wrapper animates width and
 * opacity with the spring curve; the glass panel keeps its width while it slides.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.sidebarOpen);
  const dueCount = useAppStore((s) => s.dueCount);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  // The Review badge counts real concepts, so they load with the app.
  useEffect(() => {
    if (!isDemo()) void useSessionStore.getState().refresh();
  }, []);
  return (
    <aside
      aria-label={t('sidebar.label')}
      data-open={open}
      inert={!open}
      className={cn(
        'shrink-0 transition-[width,margin,opacity,translate,visibility] duration-280 ease-spring',
        open
          ? 'visible w-(--sidebar-w) opacity-100'
          : 'invisible -mr-(--shell-gap) w-0 -translate-x-3 opacity-0',
      )}
    >
      <div className="glass flex h-full w-(--sidebar-w) flex-col rounded-panel">
        {/* Toolbar-height row; the left stays empty for the macOS traffic lights. */}
        <div className="flex h-(--toolbar-h) shrink-0 items-center justify-end pl-4.5 pr-2">
          <IconButton
            label={t('header.sidebar.toggle')}
            shortcut={[modKeyLabel(), '\\']}
            icon={<PanelLeft size={16} strokeWidth={1.6} aria-hidden="true" />}
            onClick={toggleSidebar}
          />
        </div>
        <nav
          aria-label={t('sidebar.nav')}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2"
        >
          <ul className="flex flex-col gap-0.5">
            {MAIN_ROUTES.map((route) => (
              <SidebarItem key={route} route={route} badge={route === 'review' ? dueCount : 0} />
            ))}
          </ul>
          <ul className="mt-auto">
            <SidebarItem route="settings" />
          </ul>
        </nav>
      </div>
    </aside>
  );
}
