import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'neutral' | 'accent' | 'success' | 'outline';

const variants: Record<BadgeVariant, string> = {
  neutral: 'bg-active text-fg-muted',
  accent: 'bg-accent-soft text-accent-text',
  success: 'bg-success/15 text-success',
  outline: 'border border-border text-fg-muted',
};

export interface BadgeProps extends ComponentProps<'span'> {
  variant?: BadgeVariant;
}

export function Badge({ variant = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-control px-1.5 text-2xs font-medium',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
