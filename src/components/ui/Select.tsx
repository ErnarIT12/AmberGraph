import type { ComponentProps } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';

/** macOS pop-up button on a native select, so keyboard and screen readers work for free. */
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <select
        className="focus-ring h-7.5 w-full cursor-default appearance-none rounded-control border-[0.5px] border-border bg-btn pl-3 pr-8 text-body font-medium text-fg shadow-button transition-colors duration-120 ease-out hover:bg-btn-hover"
        {...props}
      >
        {children}
      </select>
      <ChevronsUpDown
        size={14}
        strokeWidth={1.6}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-muted"
      />
    </span>
  );
}
