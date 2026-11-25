import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Capsule glass button for a screen's toolbar action. */
export function ToolbarButton({
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { icon?: ReactNode }) {
  return (
    <button
      type={type}
      className={cn(
        'focus-ring glass-chip inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-callout font-medium text-fg transition-colors duration-120 ease-out hover:bg-hover active:bg-active',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
