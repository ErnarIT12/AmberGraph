import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant = 'neutral' | 'accent' | 'success';

const variants: Record<BadgeVariant, string> = {
  neutral: 'bg-control text-fg-muted',
  accent: 'bg-accent-soft text-accent-text',
  success: 'bg-success/15 text-success',
};

export interface BadgeProps extends ComponentProps<'span'> {
  variant?: BadgeVariant;
}

/** Capsule label for counts and statuses. */
export function Badge({ variant = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-footnote font-medium',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
