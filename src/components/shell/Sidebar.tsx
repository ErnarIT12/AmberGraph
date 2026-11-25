import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/store/app';
import { SidebarContent } from './SidebarContent';

/** Collapsible per-section sidebar (Ctrl/Cmd+\). Width animates; content keeps its width. */
export function Sidebar() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.sidebarOpen);
  return (
    <aside
      aria-label={t('sidebar.label')}
      data-open={open}
      inert={!open}
      className={`shrink-0 overflow-hidden bg-sidebar transition-[width] duration-150 ease-out ${
        open ? 'w-(--sidebar-w) border-r border-border-subtle' : 'w-0'
      }`}
    >
      <div className="flex h-full w-(--sidebar-w) flex-col">
        <SidebarContent />
      </div>
    </aside>
  );
}
