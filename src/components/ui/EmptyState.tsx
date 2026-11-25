import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** Centred empty state: icon tile, page heading, explanation, optional actions. */
export function EmptyState({ icon, title, description, children, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-card border-[0.5px] border-border-subtle bg-elevated text-fg-muted shadow-card">
        {icon}
      </div>
      <h1 className="text-title1 text-fg">{title}</h1>
      <p className="mt-2 max-w-[46ch] text-body text-fg-muted">{description}</p>
      {children}
    </div>
  );
}
