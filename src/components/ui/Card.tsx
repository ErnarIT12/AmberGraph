import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Group surface: white (light) or raised grey (dark) with a hairline edge. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-card border-[0.5px] border-border-subtle bg-elevated shadow-card',
        className,
      )}
      {...props}
    />
  );
}
