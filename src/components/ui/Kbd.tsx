import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** A keyboard key cap. Mono is allowed here: shortcuts never contain Kazakh letters. */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-control border border-border bg-app px-1 font-mono text-xs leading-none text-fg-muted',
        className,
      )}
      {...props}
    />
  );
}

/** A row of key caps, e.g. ["Ctrl", "K"]. */
export function Shortcut({ keys, className }: { keys: readonly string[]; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  );
}
