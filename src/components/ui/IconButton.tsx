import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Shortcut } from './Kbd';
import { Tooltip } from './Tooltip';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  icon: ReactNode;
  size?: 'sm' | 'md';
  /** Shortcut keys shown next to the label in the tooltip. */
  shortcut?: readonly string[];
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function IconButton({
  label,
  icon,
  size = 'sm',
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
          'focus-ring inline-flex shrink-0 items-center justify-center rounded-control text-fg-muted transition-colors duration-150 ease-out hover:bg-hover hover:text-fg active:bg-active disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:bg-active aria-pressed:text-fg',
          size === 'sm' ? 'size-7' : 'size-8',
          className,
        )}
        {...props}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
