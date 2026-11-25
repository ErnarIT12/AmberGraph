import type { ComponentType } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Info,
  Shield,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { memoryLevel, type MemoryLevel } from '@/lib/memory';
import { DEMO_NODES } from '@/screens/graph/demoGraph';
import { useAppStore, type Route } from '@/store/app';
import { SidebarEmpty, SidebarGroup, SidebarRow, SidebarTitle } from './SidebarParts';

const ICON = { size: 14, strokeWidth: 1.75, 'aria-hidden': true } as const;

export const SETTINGS_SECTIONS = [
  { id: 'general', icon: SlidersHorizontal },
  { id: 'providers', icon: Sparkles },
  { id: 'privacy', icon: Shield },
  { id: 'about', icon: Info },
] as const;

function HomeSidebar() {
  const { t } = useTranslation();
  const navigate = useAppStore((s) => s.navigate);
  return (
    <>
      <SidebarGroup label={t('sidebar.home.recent')}>
        <SidebarEmpty icon={<Clock {...ICON} />}>{t('sidebar.home.recentEmpty')}</SidebarEmpty>
      </SidebarGroup>
      <SidebarGroup label={t('sidebar.home.notebooks')}>
        <SidebarEmpty icon={<BookOpen {...ICON} />}>
          {t('sidebar.home.notebooksEmpty')}
        </SidebarEmpty>
        <SidebarRow
          className="mt-1"
          icon={<ArrowRight {...ICON} />}
          onClick={() => navigate('library')}
        >
          {t('sidebar.home.openLibrary')}
        </SidebarRow>
      </SidebarGroup>
    </>
  );
}

function LibrarySidebar() {
  const { t } = useTranslation();
  return (
    <SidebarGroup label={t('sidebar.library.notebooks')}>
      <SidebarEmpty icon={<FileText {...ICON} />}>{t('sidebar.library.empty')}</SidebarEmpty>
    </SidebarGroup>
  );
}

function ReviewSidebar() {
  const { t } = useTranslation();
  return (
    <SidebarGroup label={t('sidebar.review.queue')}>
      <SidebarEmpty icon={<Clock {...ICON} />}>{t('sidebar.review.empty')}</SidebarEmpty>
    </SidebarGroup>
  );
}

const DOT: Record<MemoryLevel, string> = {
  strong: 'bg-mem-strong',
  good: 'bg-mem-good',
  fading: 'bg-mem-fading',
  weak: 'bg-mem-weak',
  new: 'bg-mem-new',
};

function GraphSidebar() {
  const { t } = useTranslation();
  return (
    <SidebarGroup label={t('sidebar.graph.concepts')}>
      <ul>
        {DEMO_NODES.map((node) => (
          <li key={node.id}>
            <SidebarRow
              icon={<span className={`size-2 rounded-full ${DOT[memoryLevel(node.retention)]}`} />}
            >
              {t(`graph.node.${node.id}`)}
            </SidebarRow>
          </li>
        ))}
      </ul>
    </SidebarGroup>
  );
}

function SettingsSidebar() {
  const { t } = useTranslation();
  const jump = (id: string) =>
    document.getElementById(`settings-${id}`)?.scrollIntoView({ block: 'start' });
  return (
    <SidebarGroup label={t('sidebar.settings.sections')}>
      {SETTINGS_SECTIONS.map(({ id, icon: Icon }) => (
        <SidebarRow key={id} icon={<Icon {...ICON} />} onClick={() => jump(id)}>
          {t(`settings.${id}.title`)}
        </SidebarRow>
      ))}
    </SidebarGroup>
  );
}

const CONTENT: Record<Route, ComponentType> = {
  home: HomeSidebar,
  library: LibrarySidebar,
  review: ReviewSidebar,
  graph: GraphSidebar,
  settings: SettingsSidebar,
};

export function SidebarContent() {
  const { t } = useTranslation();
  const route = useAppStore((s) => s.route);
  const Content = CONTENT[route];
  return (
    <>
      <SidebarTitle>{t(`nav.${route}`)}</SidebarTitle>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Content />
      </div>
    </>
  );
}
