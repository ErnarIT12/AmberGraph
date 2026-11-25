import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** A subtle key cap. Uses the UI font: shortcuts never contain Kazakh letters, but ⌘ needs it. */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-[5px] bg-control px-1 font-sans text-footnote font-medium leading-none text-fg-muted',
        className,
      )}
      {...props}
    />
  );
}

/** A row of key caps, e.g. ["Ctrl", "K"]. */
export function Shortcut({ keys, className }: { keys: readonly string[]; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)}>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  );
}
