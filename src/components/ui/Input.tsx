import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const field =
  'focus-ring w-full rounded-control border-[0.5px] border-border bg-elevated text-fg shadow-card transition-colors duration-150 ease-out placeholder:text-fg-faint disabled:opacity-45';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(field, 'h-7 px-2.5 text-body', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(field, 'min-h-20 resize-y px-2.5 py-2 text-body leading-normal', className)}
      {...props}
    />
  );
}
