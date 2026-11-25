import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '@/components/brand/LogoMark';
import { Badge } from '@/components/ui/Badge';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/app';
import { SidebarNav } from './SidebarContent';

/** Privacy pill and provider: what leaves the device, always in view. */
function SidebarStatus() {
  const { t } = useTranslation();
  const navigate = useAppStore((s) => s.navigate);
  return (
    <div className="flex flex-col items-start gap-1 px-4 pb-4 pt-3 text-footnote text-fg-muted">
      <Tooltip content={t('sidebar.status.localHint')} side="top" align="start">
        <span tabIndex={0} className="focus-ring rounded-full">
          <Badge variant="success">
            <ShieldCheck size={12} strokeWidth={1.8} aria-hidden="true" />
            {t('sidebar.status.local')}
          </Badge>
        </span>
      </Tooltip>
      <Tooltip content={t('sidebar.status.providerHint')} side="top" align="start">
        <button
          type="button"
          onClick={() => navigate('settings')}
          className="focus-ring rounded-control hover:text-fg"
        >
          {t('sidebar.status.provider')}
        </button>
      </Tooltip>
    </div>
  );
}

/**
 * Floating inset glass sidebar (Ctrl/Cmd+\\ collapses it). The wrapper animates width and
 * opacity with the spring curve; the glass panel keeps its width while it slides.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.sidebarOpen);
  return (
    <aside
      aria-label={t('sidebar.label')}
      data-open={open}
      inert={!open}
      className={cn(
        'shrink-0 transition-[width,margin,opacity,translate,visibility] duration-320 ease-spring',
        open
          ? 'visible w-(--sidebar-w) opacity-100'
          : 'invisible -mr-(--shell-gap) w-0 -translate-x-3 opacity-0',
      )}
    >
      <div className="glass flex h-full w-(--sidebar-w) flex-col rounded-panel">
        <div className="h-7 shrink-0" aria-hidden="true" />
        <div className="flex items-center gap-2 px-4 pb-4 pt-1">
          <LogoMark size={20} decorative />
          <span className="text-title3 leading-none text-fg">{t('app.title')}</span>
        </div>
        <SidebarNav />
        <SidebarStatus />
      </div>
    </aside>
  );
}
