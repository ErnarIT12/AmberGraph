import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Single-line text field in the macOS bordered style. */
export function TextField({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'focus-ring h-7.5 w-full min-w-0 rounded-control border-[0.5px] border-border bg-btn px-2.5 text-body text-fg shadow-button placeholder:text-fg-faint disabled:opacity-45',
        className,
      )}
      {...props}
    />
  );
}
