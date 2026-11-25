import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Bordered surface with the 1px top highlight from the design system. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('rounded-card border border-border bg-elevated shadow-card', className)}
      {...props}
    />
  );
}
