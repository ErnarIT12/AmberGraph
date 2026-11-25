import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * macOS push button. prominent = accent fill, bordered = surface + hairline,
 * plain = accent text, danger = bordered with destructive text.
 */
export type ButtonVariant = 'prominent' | 'bordered' | 'plain' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BORDERED =
  'border-[0.5px] border-border bg-btn shadow-button hover:bg-btn-hover active:bg-btn-active disabled:shadow-none';

const variants: Record<ButtonVariant, string> = {
  prominent:
    'bg-accent text-accent-fg shadow-prominent hover:bg-accent-hover active:bg-accent-strong focus-visible:outline-offset-2 disabled:shadow-none',
  bordered: `${BORDERED} text-fg`,
  plain: 'text-accent-text hover:bg-hover active:bg-active',
  danger: `${BORDERED} text-danger`,
};

/** Heights 24 / 30 / 36. */
const sizes: Record<ButtonSize, string> = {
  sm: 'h-6 gap-1 px-2.5 text-callout',
  md: 'h-7.5 gap-1.5 px-3.5 text-body',
  lg: 'h-9 gap-2 px-5 text-body',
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
        'focus-ring inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-control font-medium transition-colors duration-120 ease-out disabled:opacity-45',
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
