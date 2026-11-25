import type { ComponentType, ReactNode } from 'react';
import type { LucideProps } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/cn';
import { useAppStore, type Route } from '@/store/app';

export function SidebarSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="pt-3 first:pt-0">
      <h3 className="section-label px-2 pb-1">{label}</h3>
      <ul className="flex flex-col gap-px">{children}</ul>
    </section>
  );
}

const ROW = 'flex h-7 w-full items-center gap-2.5 rounded-control px-2 text-left text-body';

/** A 28px sidebar row for a screen. The selected row is a quiet grey fill, not an accent block. */
export function SidebarItem({
  route,
  icon: Icon,
  badge = 0,
}: {
  route: Route;
  icon: ComponentType<LucideProps>;
  badge?: number;
}) {
  const { t } = useTranslation();
  const active = useAppStore((s) => s.route === route);
  const navigate = useAppStore((s) => s.navigate);
  const label = t(`nav.${route}`);
  return (
    <li>
      <button
        type="button"
        aria-label={badge > 0 ? `${label}: ${t('home.cards', { count: badge })}` : undefined}
        aria-current={active ? 'page' : undefined}
        onClick={() => navigate(route)}
        className={cn(
          ROW,
          'focus-ring transition-colors duration-150 ease-out',
          active ? 'bg-active font-medium text-fg' : 'text-fg hover:bg-hover active:bg-active',
        )}
      >
        <Icon
          size={16}
          strokeWidth={1.6}
          aria-hidden="true"
          className="shrink-0 text-accent-icon"
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {badge > 0 && (
          <span
            aria-hidden="true"
            className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1.5 text-footnote font-semibold leading-none text-accent-fg tabular-nums"
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
    </li>
  );
}

/** Quiet placeholder row for a list that has nothing in it yet. */
export function SidebarEmpty({ children }: { children: ReactNode }) {
  return (
    <li className={cn(ROW, 'cursor-default text-fg-muted')}>
      <span className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </li>
  );
}
