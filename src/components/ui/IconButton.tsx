import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Shortcut } from './Kbd';
import { Tooltip } from './Tooltip';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  icon: ReactNode;
  /** plain = rounded square on hover; glass = round glass item (toolbar, canvas overlays). */
  variant?: 'plain' | 'glass';
  /** Shortcut keys shown next to the label in the tooltip. */
  shortcut?: readonly string[];
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function IconButton({
  label,
  icon,
  variant = 'plain',
  shortcut,
  side = 'bottom',
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <Tooltip
      side={side}
      content={
        <>
          <span>{label}</span>
          {shortcut && <Shortcut keys={shortcut} />}
        </>
      }
    >
      <button
        type={type}
        aria-label={label}
        className={cn(
          'focus-ring inline-flex shrink-0 items-center justify-center text-fg-muted transition-colors duration-120 ease-out hover:text-fg disabled:opacity-45',
          variant === 'glass'
            ? 'glass-chip size-8 rounded-full hover:bg-hover active:bg-active'
            : 'size-7 rounded-control hover:bg-hover active:bg-active',
          className,
        )}
        {...props}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
