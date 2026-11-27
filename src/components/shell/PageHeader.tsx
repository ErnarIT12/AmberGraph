import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  /** Secondary line under the title. */
  subtitle?: string;
  children?: ReactNode;
}

/** The page's single large title. */
export function PageHeader({ title, subtitle, children }: PageHeaderProps) {
  return (
    <div className="mb-8">
      <h1 className="text-largetitle text-fg">{title}</h1>
      {subtitle && <p className="mt-1 text-body text-fg-muted">{subtitle}</p>}
      {children}
    </div>
  );
}
