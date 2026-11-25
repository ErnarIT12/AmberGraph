import { BookOpen, Brain, Home, Network, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/store/app';
import { SidebarEmpty, SidebarItem, SidebarSection } from './SidebarParts';

/** Navigation: Learn, Materials and, pinned to the bottom, Settings. */
export function SidebarNav() {
  const { t } = useTranslation();
  const dueCount = useAppStore((s) => s.dueCount);
  return (
    <nav
      aria-label={t('sidebar.nav')}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2"
    >
      <SidebarSection label={t('sidebar.section.learn')}>
        <SidebarItem route="home" icon={Home} />
        <SidebarItem route="review" icon={Brain} badge={dueCount} />
        <SidebarItem route="graph" icon={Network} />
      </SidebarSection>
      <SidebarSection label={t('sidebar.section.materials')}>
        <SidebarItem route="library" icon={BookOpen} />
        <SidebarEmpty>{t('sidebar.notebooksEmpty')}</SidebarEmpty>
      </SidebarSection>
      <ul className="mt-auto pt-2">
        <SidebarItem route="settings" icon={Settings} />
      </ul>
    </nav>
  );
}
