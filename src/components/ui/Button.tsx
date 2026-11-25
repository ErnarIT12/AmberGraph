import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** prominent = accent capsule, bordered = group surface + hairline, plain = accent text. */
export type ButtonVariant = 'prominent' | 'bordered' | 'plain' | 'danger';
export type ButtonSize = 'sm' | 'md';

const variants: Record<ButtonVariant, string> = {
  prominent: 'bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-strong',
  bordered:
    'border-[0.5px] border-border bg-elevated text-fg shadow-card hover:bg-hover active:bg-active',
  plain: 'text-accent-text hover:bg-hover active:bg-active',
  danger:
    'border-[0.5px] border-border bg-elevated text-danger shadow-card hover:bg-hover active:bg-active',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-6 gap-1.5 px-3 text-callout',
  md: 'h-8 gap-2 px-4 text-body',
};

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Optional leading icon (16px lucide icon). */
  icon?: ReactNode;
}

export function Button({
  variant = 'bordered',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'focus-ring inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-medium transition-colors duration-150 ease-out disabled:opacity-45',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
