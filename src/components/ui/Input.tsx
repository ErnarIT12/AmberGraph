import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const field =
  'focus-ring w-full rounded-control border border-border bg-elevated text-fg transition-colors duration-150 ease-out placeholder:text-fg-faint hover:border-border-strong focus-visible:border-border-strong disabled:cursor-not-allowed disabled:opacity-50';

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'> {
  size?: 'md' | 'lg';
}

export function Input({ size = 'md', className, ...props }: InputProps) {
  return (
    <input
      className={cn(field, size === 'md' ? 'h-8 px-2.5 text-sm' : 'h-12 px-4 text-lg', className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(field, 'min-h-20 resize-y px-2.5 py-2 text-sm leading-normal', className)}
      {...props}
    />
  );
}
