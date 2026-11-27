import type { ComponentProps, ReactNode } from 'react';
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';

/** A floating panel of the notebook: rounded, solid, with a hairline edge, on the app background. */
export function Panel({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'min-h-0 min-w-0 overflow-hidden rounded-panel border-[0.5px] border-border-subtle bg-panel shadow-pane',
        className,
      )}
      {...props}
    />
  );
}

const ICON = { size: 16, strokeWidth: 1.6, 'aria-hidden': true } as const;

/** Collapse button in a panel's header. `className` can hide it where the panel cannot collapse. */
export function CollapseButton({
  side,
  label,
  onClick,
  className,
}: {
  side: 'left' | 'right';
  label: string;
  onClick: () => void;
  className?: string;
}) {
  const Icon = side === 'left' ? PanelLeftClose : PanelRightClose;
  return (
    <IconButton
      label={label}
      aria-expanded="true"
      icon={<Icon {...ICON} />}
      onClick={onClick}
      className={className}
    />
  );
}

/** What a collapsed panel leaves behind: a slim rail with the button that brings it back. */
export function Rail({
  side,
  label,
  onExpand,
  children,
}: {
  side: 'left' | 'right';
  label: string;
  onExpand: () => void;
  /** The panel's name, set upright and rotated. */
  children: ReactNode;
}) {
  const Icon = side === 'left' ? PanelLeftOpen : PanelRightOpen;
  return (
    <div className="flex h-full flex-col items-center gap-3 py-3">
      <IconButton
        label={label}
        aria-expanded="false"
        icon={<Icon {...ICON} />}
        onClick={onExpand}
      />
      <span
        aria-hidden="true"
        className="text-footnote font-medium text-fg-muted [writing-mode:vertical-rl]"
      >
        {children}
      </span>
    </div>
  );
}
