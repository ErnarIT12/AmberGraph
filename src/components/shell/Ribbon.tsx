import type { ComponentType } from 'react';
import { BookOpen, Brain, Home, Network, Settings, type LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LogoMark } from '@/components/brand/LogoMark';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';

type Icon = ComponentType<LucideProps>;

const TOP_ITEMS: ReadonlyArray<{ route: Route; icon: Icon }> = [
  { route: 'home', icon: Home },
  { route: 'library', icon: BookOpen },
  { route: 'review', icon: Brain },
  { route: 'graph', icon: Network },
];

interface RibbonItemProps {
  route: Route;
  icon: Icon;
  badge?: number;
}

function RibbonItem({ route, icon: IconComponent, badge = 0 }: RibbonItemProps) {
  const { t } = useTranslation();
  const active = useAppStore((s) => s.route === route);
  const navigate = useAppStore((s) => s.navigate);
  const label = t(`nav.${route}`);
  const hint = badge > 0 ? t('home.cards', { count: badge }) : null;

  return (
    <Tooltip
      side="right"
      content={
        <span className="flex flex-col">
          <span>{label}</span>
          {hint && <span className="text-fg-muted">{hint}</span>}
        </span>
      }
    >
      <button
        type="button"
        aria-label={hint ? `${label}: ${hint}` : label}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate(route)}
        className={cn(
          'focus-ring relative flex size-9 items-center justify-center rounded-control transition-colors duration-150 ease-out',
          active
            ? 'bg-accent-soft text-accent-text'
            : 'text-fg-muted hover:bg-hover hover:text-fg active:bg-active',
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute -left-1.5 top-2 bottom-2 w-0.5 rounded-r-full bg-accent"
          />
        )}
        <IconComponent size={16} strokeWidth={1.75} aria-hidden="true" />
        {badge > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-2xs font-semibold leading-none text-accent-fg"
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
    </Tooltip>
  );
}

export function Ribbon() {
  const { t } = useTranslation();
  const dueCount = useAppStore((s) => s.dueCount);

  return (
    <nav
      aria-label={t('ribbon.label')}
      className="flex w-(--ribbon-w) shrink-0 flex-col items-center border-r border-border-subtle bg-sidebar py-2"
    >
      <div className="flex h-9 items-center justify-center">
        <LogoMark size={26} />
      </div>
      <div className="mt-3 flex flex-col items-center gap-1">
        {TOP_ITEMS.map(({ route, icon }) => (
          <RibbonItem
            key={route}
            route={route}
            icon={icon}
            badge={route === 'review' ? dueCount : 0}
          />
        ))}
      </div>
      <div className="mt-auto flex flex-col items-center gap-1">
        <RibbonItem route="settings" icon={Settings} />
      </div>
    </nav>
  );
}
