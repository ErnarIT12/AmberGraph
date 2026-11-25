import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Top strip of a sidebar, as tall as the header bar. */
export function SidebarTitle({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-(--header-h) shrink-0 items-center border-b border-border-subtle px-4">
      <h2 className="text-md font-semibold tracking-tight text-fg">{children}</h2>
    </div>
  );
}

export function SidebarGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="px-2 pt-4 first:pt-3">
      <h3 className="meta-label px-2 pb-1.5">{label}</h3>
      {children}
    </section>
  );
}

const ROW =
  'flex h-7 w-full items-center gap-2 rounded-control px-2 text-left text-sm transition-colors duration-150 ease-out';

function RowBody({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <>
      {icon && <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </>
  );
}

/** A 28px sidebar row: a button when `onClick` is given, otherwise static. */
export function SidebarRow({
  icon,
  className,
  children,
  onClick,
}: {
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  if (!onClick) {
    return (
      <div className={cn(ROW, 'text-fg-muted', className)}>
        <RowBody icon={icon}>{children}</RowBody>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        ROW,
        'focus-ring text-fg-muted hover:bg-hover hover:text-fg active:bg-active',
        className,
      )}
    >
      <RowBody icon={icon}>{children}</RowBody>
    </button>
  );
}

/** Quiet placeholder line for a list that has nothing in it yet. */
export function SidebarEmpty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 px-2 py-1 text-sm text-fg-faint">
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">{icon}</span>
      <span>{children}</span>
    </p>
  );
}
